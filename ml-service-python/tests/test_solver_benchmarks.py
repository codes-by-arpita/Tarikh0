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
GENERATED_CSV = REPO_ROOT / "data" / "odisha_300_cases.csv"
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
        assert DEFAULT_TIER_WEIGHTS == {1: 100.0, 2: 50.0, 3: 20.0}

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
