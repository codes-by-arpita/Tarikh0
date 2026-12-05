"""Benchmark & calibration tests for Phase 2 Bailey-Welch Wave MILP & 3-way baselines."""

from __future__ import annotations

from datetime import date
from pathlib import Path

from app.schemas import CaseInput, ReoptimizeRequest, SolveWavesRequest
from app.solver.baselines import (
    evaluate_milp_metrics,
    evaluate_per_court_greedy,
    evaluate_static_1030,
)
from app.solver.wave_milp import (
    DEFAULT_TIER_WEIGHTS,
    _load_cases_from_csv,
    reoptimize_waves,
    solve_waves,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
GENERATED_CSV = REPO_ROOT / "fixtures" / "odisha_300_cases.csv"
FIXTURE_CSV = REPO_ROOT / "fixtures" / "odisha_complex_300_cases.csv"


def _case(**overrides) -> dict:
    base = {
        "cnr": "ODKH01-000100-2026",
        "court_id": "CT-01",
        "case_type": "CR_TRIAL",
        "stage": "EVIDENCE",
        "advocate_id": "ADV-01",
        "urgency_tier": 3,
        "est_minutes": 20,
        "needs_jail_vc": False,
        "readiness_status": "READY",
        "notified_locked": False,
        "status": "SCHEDULED",
    }
    base.update(overrides)
    return base


class TestSolverBenchmarksAndBaselines:
    def test_calibrated_default_tier_weights_match_playbook(self) -> None:
        assert DEFAULT_TIER_WEIGHTS == {1: 750.0, 2: 105.0, 3: 14.0, 4: 1.0}

    def test_three_way_baselines_prove_static_and_greedy_fail_while_milp_clears_clashes(
        self,
    ) -> None:
        cases = _load_cases_from_csv(GENERATED_CSV)
        assert len(cases) == 300
        ready = [c for c in cases if c.readiness_status == "READY"]

        static_metrics = evaluate_static_1030(ready, vc_booth_cap=3)
        greedy_metrics = evaluate_per_court_greedy(ready, vc_booth_cap=3, wave_buffer=1.10)

        req = SolveWavesRequest(
            schedule_date=date(2026, 12, 4),
            tier_weights=dict(DEFAULT_TIER_WEIGHTS),
            vc_booth_cap=3,
            cases=cases,
        )
        res = solve_waves(req)
        milp_metrics = evaluate_milp_metrics(res.waves, ready, vc_booth_cap=3)

        assert res.solve_time_ms <= 1500.0
        assert res.status in (0, 1)
        assert res.mip_gap >= 0.0
        assert res.clashes_after == 0
        assert res.blocks_after == 0

        # Mathematical 3-way proof: Static & Greedy both create advocate clashes; MILP eliminates them.
        assert static_metrics["clashes"] > 0
        assert greedy_metrics["clashes"] > 0
        assert milp_metrics["clashes"] == 0
        assert milp_metrics["avg_wait_min"] < static_metrics["avg_wait_min"]

        assert res.baselines is not None
        assert {"static", "greedy", "milp"} <= set(res.baselines.keys())
        assert res.baselines["greedy"]["clashes"] > 0
        assert res.baselines["milp"]["clashes"] == 0

    def test_complex_fixture_csv_loads_and_solves_under_1500ms_with_zero_clashes(self) -> None:
        cases = _load_cases_from_csv(FIXTURE_CSV)
        assert len(cases) == 300
        ready = [c for c in cases if c.readiness_status == "READY"]
        assert len(ready) == 218

        res = solve_waves(
            SolveWavesRequest(
                schedule_date=date(2026, 12, 4),
                tier_weights=dict(DEFAULT_TIER_WEIGHTS),
                vc_booth_cap=3,
                cases=cases,
            )
        )
        assert res.solve_time_ms <= 1500.0
        assert res.clashes_after == 0
        assert res.blocks_after == 0
        assert res.baselines is not None
        assert res.baselines["greedy"]["clashes"] > 0

    def test_tier1_morning_boost_prioritizes_waves_0_and_1(self) -> None:
        # Tight court capacity forces choosing morning slots between Tier 1 and Tier 3.
        cases = [
            CaseInput(
                **_case(
                    cnr=f"T3-{i}",
                    court_id="CT-01",
                    advocate_id=f"ADV-T3-{i}",
                    urgency_tier=3,
                    est_minutes=30,
                )
            )
            for i in range(4)
        ] + [
            CaseInput(
                **_case(
                    cnr=f"T1-{i}",
                    court_id="CT-01",
                    advocate_id=f"ADV-T1-{i}",
                    urgency_tier=1,
                    case_type="BAIL.APP",
                    stage="BAIL",
                    est_minutes=30,
                )
            )
            for i in range(4)
        ]
        res = solve_waves(
            SolveWavesRequest(
                schedule_date=date(2026, 12, 4),
                tier_weights=dict(DEFAULT_TIER_WEIGHTS),
                vc_booth_cap=3,
                cases=cases,
            )
        )
        morning_cnrs = {
            c["cnr"] for w in res.waves[:2] for c in w["cases"]
        }
        assert {"T1-0", "T1-1", "T1-2", "T1-3"} <= morning_cnrs

    def test_reoptimize_honors_locked_cnrs_emits_change_log_and_pulled_standby(self) -> None:
        schedule = [
            {
                "wave_index": 2,
                "cases": [
                    _case(cnr="W2-MAIN", court_id="CT-01", advocate_id="ADV-1", est_minutes=15),
                ],
            },
            {
                "wave_index": 4,
                "cases": [
                    _case(
                        cnr="RURAL-LOCKED-BY-LIST",
                        court_id="CT-01",
                        advocate_id="ADV-9",
                        urgency_tier=1,
                        est_minutes=15,
                        notified_locked=False,
                    )
                ],
            },
            {
                "wave_index": 5,
                "cases": [
                    _case(
                        cnr="STBY-READY",
                        court_id="CT-01",
                        advocate_id="ADV-3",
                        urgency_tier=1,
                        est_minutes=15,
                        readiness_status="UNREADY",
                        status="STANDBY",
                    )
                ],
            },
        ]
        res = reoptimize_waves(
            ReoptimizeRequest(
                disruption_type="EARLY_FINISH",
                court_id="CT-01",
                delta_min=-20,
                current_wave_index=2,
                standby_cnrs=["STBY-READY"],
                locked_cnrs=["RURAL-LOCKED-BY-LIST"],
                current_schedule=schedule,
            )
        )
        assert res.solve_time_ms <= 600.0
        assert res.clashes_after == 0
        assert res.pulled_standby_cnr == "STBY-READY"
        assert len(res.change_log) >= 1
        assert any(
            entry["cnr"] == "STBY-READY" and entry["to_wave"] == 2
            for entry in res.change_log
        )
        locked_waves = [
            w["wave_index"]
            for w in res.waves
            for c in w["cases"]
            if c["cnr"] == "RURAL-LOCKED-BY-LIST"
        ]
        assert locked_waves == [] or locked_waves[0] >= 4

    def test_reoptimize_sidecar_does_not_drop_scheduled_case_in_standby_pool(self) -> None:
        from app.schemas import SidecarReoptimizeRequest, SidecarWaveSlotDto
        from app.solver.wave_milp import reoptimize_sidecar

        slot = SidecarWaveSlotDto(
            slotId="s1",
            cnr="ODKH01-000101-2026",
            courtId="COURT_01",
            waveIndex=1,
            waveLabel="11:30",
            advocateId="ADV_01",
            urgencyTier=1,
            estMins=15,
            needsJailVc=False,
            notifiedLocked=False,
            status="SCHEDULED",
            adjournmentsUsed=0,
            judgePrivateAdjournmentPrompt=None,
        )
        res = reoptimize_sidecar(
            SidecarReoptimizeRequest(
                docketId="dkt-1",
                disruptionType="OVERRUN",
                courtId="COURT_01",
                deltaMin=20,
                currentWaves=[slot],
                standbyPoolCnrs=["ODKH01-000101-2026"],
                vcBoothCap=3,
            )
        )
        assert any(w.cnr == "ODKH01-000101-2026" for w in res.waves)
        assert "ODKH01-000101-2026" not in res.overflowCases

    def test_reoptimize_stays_feasible_when_heard_case_in_current_wave(self) -> None:
        from app.schemas import CaseInput, ReoptimizeRequest
        from app.solver.wave_milp import reoptimize_waves

        schedule = [
            {
                "wave_index": 2,
                "cases": [
                    CaseInput(
                        cnr="HEARD-1",
                        court_id="CT-01",
                        case_type="CR_TRIAL",
                        stage="Hearing",
                        advocate_id="ADV-1",
                        urgency_tier=1,
                        est_minutes=20,
                        needs_jail_vc=False,
                        readiness_status="READY",
                        status="HEARD",
                    ).model_dump(),
                    CaseInput(
                        cnr="SCHED-2",
                        court_id="CT-01",
                        case_type="CR_TRIAL",
                        stage="Hearing",
                        advocate_id="ADV-2",
                        urgency_tier=2,
                        est_minutes=15,
                        needs_jail_vc=False,
                        readiness_status="READY",
                        status="SCHEDULED",
                    ).model_dump(),
                ],
            }
        ]
        res = reoptimize_waves(
            ReoptimizeRequest(
                disruption_type="HRMS_RESCHEDULE",
                court_id="CT-01",
                delta_min=0,
                current_wave_index=2,
                standby_cnrs=[],
                current_schedule=schedule,
            )
        )
        assert res.status == 0
        wave2_cnrs = [c["cnr"] for w in res.waves if w["wave_index"] == 2 for c in w["cases"]]
        assert "HEARD-1" in wave2_cnrs
        assert "SCHED-2" not in wave2_cnrs

    def test_no_starvation_long_mature_case_beats_three_short_appearances(self) -> None:
        from app.schemas import CaseInput, SolveWavesRequest
        from app.solver.wave_milp import solve_waves

        # Fill 36 min of Wave 0 in CT-01 with a Tier-1 case, leaving exactly 30 min in Wave 0 (66 - 36 = 30).
        filler = CaseInput(
            cnr="T1-FILLER",
            court_id="CT-01",
            case_type="CR_BAIL",
            stage="BAIL",
            advocate_id="ADV-FILL",
            urgency_tier=1,
            est_minutes=36,
            needs_jail_vc=False,
            readiness_status="READY",
            status="SCHEDULED",
        )
        mature_arg = CaseInput(
            cnr="T3-MATURE-2019",
            court_id="CT-01",
            case_type="C.S.",
            stage="ARGUMENTS",
            advocate_id="ADV-M1",
            filing_year=2019,
            adjournments_used=2,
            urgency_tier=3,
            est_minutes=30,
            needs_jail_vc=False,
            readiness_status="READY",
            status="SCHEDULED",
        )
        short_apps = [
            CaseInput(
                cnr=f"T3-SHORT-{idx}",
                court_id="CT-01",
                case_type="C.S.",
                stage="APPEARANCE",
                advocate_id=f"ADV-S{idx}",
                filing_year=2026,
                adjournments_used=0,
                urgency_tier=3,
                est_minutes=10,
                needs_jail_vc=False,
                readiness_status="READY",
                status="SCHEDULED",
            )
            for idx in range(1, 4)
        ]
        res = solve_waves(
            SolveWavesRequest(
                schedule_date="2026-12-05",
                tier_weights={str(k): v for k, v in DEFAULT_TIER_WEIGHTS.items()},
                vc_booth_cap=3,
                cases=[filler, mature_arg, *short_apps],
            )
        )
        wave0_cnrs = {c["cnr"] for c in res.waves[0]["cases"]}
        assert "T3-MATURE-2019" in wave0_cnrs
        for w in res.waves:
            assert w["total_minutes"] <= 66

    def test_strict_tier_integrity_tier1_bail_beats_maxed_tier2(self) -> None:
        from app.schemas import CaseInput, SolveWavesRequest
        from app.solver.wave_milp import solve_waves

        # Fill 51 min of Wave 0 with a 51-min Tier-1 case? No, fill 31 min leaving 35 min in Wave 0
        # so either Tier-1 Bail (15m) or Tier-2 max-age/adjournments (35m) fits, or both don't fit together (15+35=50 > 35).
        blocker = CaseInput(
            cnr="T1-BLOCKER",
            court_id="CT-01",
            case_type="CR_BAIL",
            stage="BAIL",
            advocate_id="ADV-BLK",
            urgency_tier=1,
            est_minutes=31,
            needs_jail_vc=False,
            readiness_status="READY",
            status="SCHEDULED",
        )
        tier1_bail = CaseInput(
            cnr="T1-BAIL",
            court_id="CT-01",
            case_type="CR_BAIL",
            stage="BAIL",
            advocate_id="ADV-T1",
            filing_year=2026,
            adjournments_used=0,
            urgency_tier=1,
            est_minutes=15,
            needs_jail_vc=True,
            readiness_status="READY",
            status="SCHEDULED",
        )
        tier2_max = CaseInput(
            cnr="T2-MAX",
            court_id="CT-01",
            case_type="125-CRPC",
            stage="ARGUMENTS",
            advocate_id="ADV-T2",
            filing_year=2015,
            adjournments_used=5,
            urgency_tier=2,
            est_minutes=35,
            needs_jail_vc=False,
            readiness_status="READY",
            status="SCHEDULED",
        )
        res = solve_waves(
            SolveWavesRequest(
                schedule_date="2026-12-05",
                tier_weights={str(k): v for k, v in DEFAULT_TIER_WEIGHTS.items()},
                vc_booth_cap=3,
                cases=[blocker, tier1_bail, tier2_max],
            )
        )
        wave0_cnrs = {c["cnr"] for c in res.waves[0]["cases"]}
        assert "T1-BAIL" in wave0_cnrs
        assert "T2-MAX" not in wave0_cnrs

    def test_prosecutor_exclusion_and_dual_advocate_clash_prevention(self) -> None:
        from app.schemas import CaseInput, SolveWavesRequest
        from app.solver.wave_milp import solve_waves

        # 4 simultaneous criminal cases across Courts 1-4 with respondent_adv = "APP"
        crim_cases = [
            CaseInput(
                cnr=f"CRIM-{i}",
                court_id=f"CT-0{i}",
                case_type="CR_TRIAL",
                stage="APPEARANCE",
                advocate_id=f"ADV-P{i}",
                advocate_ids=[f"ADV-P{i}", "APP"],
                urgency_tier=1,
                est_minutes=15,
                needs_jail_vc=False,
                readiness_status="READY",
                status="SCHEDULED",
            )
            for i in range(1, 5)
        ]
        # 2 civil cases in different courts sharing private respondent advocate "ADV-SHARED"
        shared_resp_1 = CaseInput(
            cnr="CIV-1",
            court_id="CT-05",
            case_type="C.S.",
            stage="EVIDENCE",
            advocate_id="ADV-C1",
            advocate_ids=["ADV-C1", "ADV-SHARED"],
            urgency_tier=2,
            est_minutes=20,
            needs_jail_vc=False,
            readiness_status="READY",
            status="SCHEDULED",
        )
        shared_resp_2 = CaseInput(
            cnr="CIV-2",
            court_id="CT-06",
            case_type="C.S.",
            stage="EVIDENCE",
            advocate_id="ADV-C2",
            advocate_ids=["ADV-C2", "ADV-SHARED"],
            urgency_tier=2,
            est_minutes=20,
            needs_jail_vc=False,
            readiness_status="READY",
            status="SCHEDULED",
        )
        res = solve_waves(
            SolveWavesRequest(
                schedule_date="2026-12-05",
                tier_weights={str(k): v for k, v in DEFAULT_TIER_WEIGHTS.items()},
                vc_booth_cap=3,
                cases=[*crim_cases, shared_resp_1, shared_resp_2],
            )
        )
        assert res.clashes_after == 0
        wave0_cnrs = {c["cnr"] for c in res.waves[0]["cases"]}
        assert {"CRIM-1", "CRIM-2", "CRIM-3", "CRIM-4"}.issubset(wave0_cnrs)
        # CIV-1 and CIV-2 must NOT be in the same wave because ADV-SHARED is respondent_adv in both.
        civ1_wave = next(w["wave_index"] for w in res.waves if any(c["cnr"] == "CIV-1" for c in w["cases"]))
        civ2_wave = next(w["wave_index"] for w in res.waves if any(c["cnr"] == "CIV-2" for c in w["cases"]))
        assert civ1_wave != civ2_wave
        # Explainability schedule_reason is populated
        assert all(c.get("schedule_reason") for w in res.waves for c in w["cases"])

    def test_greedy_fallback_handles_pins_and_custom_wave_cap(self) -> None:
        from app.schemas import CaseInput
        from app.solver.wave_milp import _greedy_fallback

        pinned_case = CaseInput(
            cnr="PIN-1",
            court_id="CT-01",
            case_type="CR_BAIL",
            stage="BAIL",
            advocate_id="ADV-1",
            urgency_tier=1,
            est_minutes=15,
            needs_jail_vc=False,
            readiness_status="READY",
            status="HEARD",
        )
        normal_case = CaseInput(
            cnr="NORM-1",
            court_id="CT-01",
            case_type="C.S.",
            stage="EVIDENCE",
            advocate_id="ADV-2",
            urgency_tier=2,
            est_minutes=30,
            needs_jail_vc=False,
            readiness_status="READY",
            status="SCHEDULED",
        )
        buckets = _greedy_fallback(
            cases=[pinned_case, normal_case],
            tier_weights={1: 10.0, 2: 5.0, 3: 2.0, 4: 1.0},
            vc_booth_cap=3,
            wave_indices=[0, 1],
            court_wave_caps={},
            min_wave_by_cnr={},
            pinned_cnr_wave={"PIN-1": 1},
            default_wave_cap=45,
        )
        assert [c["cnr"] for c in buckets[1]] == ["PIN-1"]
        assert [c["cnr"] for c in buckets[0]] == ["NORM-1"]
        assert buckets[0][0]["schedule_reason"]

    def test_notified_wave_out_of_bounds_clamped_and_scheduled(self) -> None:
        from app.schemas import CaseInput, SolveWavesRequest
        from app.solver.wave_milp import solve_waves

        c = CaseInput(
            cnr="LOCKED-OOB",
            court_id="CT-01",
            case_type="C.S.",
            stage="EVIDENCE",
            advocate_id="ADV-1",
            urgency_tier=2,
            est_minutes=20,
            needs_jail_vc=False,
            readiness_status="READY",
            notified_locked=True,
            notified_wave=99,
            status="SCHEDULED",
        )
        res = solve_waves(
            SolveWavesRequest(
                schedule_date="2026-12-05",
                tier_weights={str(k): v for k, v in DEFAULT_TIER_WEIGHTS.items()},
                vc_booth_cap=3,
                cases=[c],
            )
        )
        assert any(item["cnr"] == "LOCKED-OOB" for item in res.waves[5]["cases"])

    def test_early_finish_respects_dual_advocate_clash_and_prosecutor_exclusion(self) -> None:
        from app.schemas import CaseInput, ReoptimizeRequest
        from app.solver.wave_milp import reoptimize_waves

        schedule = [
            {
                "wave_index": 1,
                "cases": [
                    CaseInput(
                        cnr="BUSY-CT2",
                        court_id="CT-02",
                        case_type="C.S.",
                        stage="EVIDENCE",
                        advocate_id="ADV-OTHER",
                        advocate_ids=["ADV-OTHER", "ADV-RESP-BUSY"],
                        urgency_tier=2,
                        est_minutes=20,
                        needs_jail_vc=False,
                        readiness_status="READY",
                        status="SCHEDULED",
                    ).model_dump(),
                    CaseInput(
                        cnr="CRIM-CT3",
                        court_id="CT-03",
                        case_type="CR_TRIAL",
                        stage="APPEARANCE",
                        advocate_id="APP",
                        advocate_ids=[],
                        urgency_tier=2,
                        est_minutes=10,
                        needs_jail_vc=False,
                        readiness_status="READY",
                        status="SCHEDULED",
                    ).model_dump(),
                ],
            },
            {
                "wave_index": 2,
                "cases": [
                    CaseInput(
                        cnr="STBY-DUAL-CLASH",
                        court_id="CT-01",
                        case_type="C.S.",
                        stage="EVIDENCE",
                        advocate_id="ADV-FREE",
                        advocate_ids=["ADV-FREE", "ADV-RESP-BUSY"],
                        urgency_tier=1,
                        est_minutes=15,
                        needs_jail_vc=False,
                        readiness_status="UNREADY",
                        status="STANDBY",
                    ).model_dump(),
                    CaseInput(
                        cnr="STBY-APP-OK",
                        court_id="CT-01",
                        case_type="CR_TRIAL",
                        stage="APPEARANCE",
                        advocate_id="APP",
                        advocate_ids=[],
                        urgency_tier=2,
                        est_minutes=10,
                        needs_jail_vc=False,
                        readiness_status="UNREADY",
                        status="STANDBY",
                    ).model_dump(),
                ],
            },
        ]
        res = reoptimize_waves(
            ReoptimizeRequest(
                disruption_type="EARLY_FINISH",
                court_id="CT-01",
                delta_min=-20,
                current_wave_index=1,
                standby_cnrs=["STBY-DUAL-CLASH", "STBY-APP-OK"],
                current_schedule=schedule,
            )
        )
        assert res.pulled_standby_cnr == "STBY-APP-OK"
        assert res.clashes_after == 0

    def test_tier1_6m_appearance_beats_tier2_40m_maxed_in_afternoon_wave_5(self) -> None:
        from app.schemas import CaseInput, ReoptimizeRequest
        from app.solver.wave_milp import reoptimize_waves

        # At current_wave_index=5 (16:00 afternoon wave, no morning boost),
        # 26m is already HEARD, leaving 40m (66 - 26 = 40).
        # Either the 6m Tier-1 APPEARANCE (2026) OR the 40m Tier-2 ARGUMENTS (2016, 5 adj) fits, not both.
        schedule = [
            {
                "wave_index": 5,
                "cases": [
                    CaseInput(
                        cnr="W5-HEARD",
                        court_id="CT-01",
                        case_type="C.S.",
                        stage="EVIDENCE",
                        advocate_id="ADV-H",
                        urgency_tier=2,
                        est_minutes=26,
                        needs_jail_vc=False,
                        readiness_status="READY",
                        status="HEARD",
                    ).model_dump(),
                    CaseInput(
                        cnr="T1-APP-6M",
                        court_id="CT-01",
                        case_type="CR_BAIL",
                        stage="APPEARANCE",
                        advocate_id="ADV-1",
                        filing_year=2026,
                        adjournments_used=0,
                        urgency_tier=1,
                        est_minutes=6,
                        needs_jail_vc=False,
                        readiness_status="READY",
                        status="SCHEDULED",
                    ).model_dump(),
                    CaseInput(
                        cnr="T2-ARG-40M",
                        court_id="CT-01",
                        case_type="125-CRPC",
                        stage="ARGUMENTS",
                        advocate_id="ADV-2",
                        filing_year=2016,
                        adjournments_used=5,
                        urgency_tier=2,
                        est_minutes=40,
                        needs_jail_vc=False,
                        readiness_status="READY",
                        status="SCHEDULED",
                    ).model_dump(),
                ],
            }
        ]
        res = reoptimize_waves(
            ReoptimizeRequest(
                disruption_type="OVERRUN",
                court_id="CT-02",
                delta_min=0,
                current_wave_index=5,
                standby_cnrs=[],
                current_schedule=schedule,
            )
        )
        wave5_cnrs = {c["cnr"] for c in res.waves[0]["cases"]}
        assert "T1-APP-6M" in wave5_cnrs
        assert "T2-ARG-40M" not in wave5_cnrs

    def test_40m_2019_tier3_arguments_beats_four_10m_2026_appearances(self) -> None:
        from app.schemas import CaseInput, SolveWavesRequest
        from app.solver.wave_milp import solve_waves

        # 26m Tier-1 filler leaves 40m in Wave 0 (66 - 26 = 40).
        filler = CaseInput(
            cnr="T1-FILL-26",
            court_id="CT-01",
            case_type="CR_BAIL",
            stage="BAIL",
            advocate_id="ADV-F",
            urgency_tier=1,
            est_minutes=26,
            needs_jail_vc=False,
            readiness_status="READY",
            status="SCHEDULED",
        )
        arg_40m = CaseInput(
            cnr="T3-ARG-40M-2019",
            court_id="CT-01",
            case_type="C.S.",
            stage="ARGUMENTS",
            advocate_id="ADV-M",
            filing_year=2019,
            adjournments_used=0,
            urgency_tier=3,
            est_minutes=40,
            needs_jail_vc=False,
            readiness_status="READY",
            status="SCHEDULED",
        )
        short_four = [
            CaseInput(
                cnr=f"T3-APP-10M-{idx}",
                court_id="CT-01",
                case_type="C.S.",
                stage="APPEARANCE",
                advocate_id=f"ADV-A{idx}",
                filing_year=2026,
                adjournments_used=0,
                urgency_tier=3,
                est_minutes=10,
                needs_jail_vc=False,
                readiness_status="READY",
                status="SCHEDULED",
            )
            for idx in range(1, 5)
        ]
        res = solve_waves(
            SolveWavesRequest(
                schedule_date="2026-12-05",
                tier_weights={str(k): v for k, v in DEFAULT_TIER_WEIGHTS.items()},
                vc_booth_cap=3,
                cases=[filler, arg_40m, *short_four],
            )
        )
        wave0_cnrs = {c["cnr"] for c in res.waves[0]["cases"]}
        assert "T3-ARG-40M-2019" in wave0_cnrs

    def test_prosecutor_punctuation_advocate_normalization_and_explicit_empty_ids(self) -> None:
        from app.schemas import CaseInput, SolveWavesRequest
        from app.solver.wave_milp import _effective_advocates, solve_waves

        # Explicit [] must NOT fall back to placeholder advocate_id
        explicit_empty = CaseInput(
            cnr="EXP-EMPTY",
            court_id="CT-01",
            case_type="CR_TRIAL",
            stage="APPEARANCE",
            advocate_id="ADV-FAKE",
            advocate_ids=[],
            urgency_tier=2,
            est_minutes=10,
            needs_jail_vc=False,
            readiness_status="READY",
            status="SCHEDULED",
        )
        assert _effective_advocates(explicit_empty) == []

        # Punctuated prosecutors schedule concurrently without false clashes
        pros_cases = [
            CaseInput(
                cnr=f"PROS-{idx}",
                court_id=f"CT-0{idx}",
                case_type="CR_TRIAL",
                stage="APPEARANCE",
                advocate_id=label,
                urgency_tier=1,
                est_minutes=15,
                needs_jail_vc=False,
                readiness_status="READY",
                status="SCHEDULED",
            )
            for idx, label in enumerate(["APP.", "P.P.", "A.P.P.", "State of Odisha", "UNREPRESENTED"], start=1)
        ]
        # Mixed-case advocate names must clash across courts
        adv_a = CaseInput(
            cnr="NORM-1",
            court_id="CT-06",
            case_type="C.S.",
            stage="EVIDENCE",
            advocate_id="Adv. Mohanty",
            urgency_tier=2,
            est_minutes=20,
            needs_jail_vc=False,
            readiness_status="READY",
            status="SCHEDULED",
        )
        adv_b = CaseInput(
            cnr="NORM-2",
            court_id="CT-07",
            case_type="C.S.",
            stage="EVIDENCE",
            advocate_id="ADV.   MOHANTY",
            urgency_tier=2,
            est_minutes=20,
            needs_jail_vc=False,
            readiness_status="READY",
            status="SCHEDULED",
        )
        res = solve_waves(
            SolveWavesRequest(
                schedule_date="2026-12-05",
                tier_weights={str(k): v for k, v in DEFAULT_TIER_WEIGHTS.items()},
                vc_booth_cap=3,
                cases=[*pros_cases, adv_a, adv_b],
            )
        )
        assert res.clashes_after == 0
        wave0_cnrs = {c["cnr"] for c in res.waves[0]["cases"]}
        assert {"PROS-1", "PROS-2", "PROS-3", "PROS-4", "PROS-5"}.issubset(wave0_cnrs)
        w_a = next(w["wave_index"] for w in res.waves if any(c["cnr"] == "NORM-1" for c in w["cases"]))
        w_b = next(w["wave_index"] for w in res.waves if any(c["cnr"] == "NORM-2" for c in w["cases"]))
        assert w_a != w_b
