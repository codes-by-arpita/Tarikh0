"""Verification tests for the NyayaTaranga ML sidecar contracts and modules."""

from __future__ import annotations

import csv
import socket
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

import httpx
import pytest
from pydantic import ValidationError

from app.main import app
from app.privacy.nipun_proxy import _block_outbound_network, redact_intake
from app.schemas import (
    AudioAnchor,
    CaseInput,
    RedactRequest,
    RedactResponse,
    ReoptimizeRequest,
    SolveWavesRequest,
    SolveWavesResponse,
    TranscribeResponse,
)
from app.solver.generator import (
    CRIMINAL_CASE_TYPES,
    STAGE_DURATION_BANDS,
    export_docket_to_csv,
    generate_odisha_docket,
)
from app.solver.wave_milp import BAILEY_WELCH_WAVE_MINUTES, reoptimize_waves, solve_waves
from app.speech.asr_service import (
    MANDATORY_DISCLAIMER,
    highlight_odia_glyph_confusions,
    transcribe_odia_audio,
)


@pytest.fixture
def anyio_backend() -> str:
    """Run async ASGI endpoint tests on asyncio (trio is not installed)."""
    return "asyncio"


def _sample_case(**overrides) -> dict:
    base = {
        "cnr": "DLCT01-000123-2026",
        "court_id": "COURT-01",
        "case_type": "CRIMINAL",
        "stage": "ARGUMENTS",
        "advocate_id": "ADV-101",
        "urgency_tier": 1,
        "est_minutes": 20,
        "needs_jail_vc": False,
        "readiness_status": "READY",
        "status": "SCHEDULED",
    }
    base.update(overrides)
    return base


class TestSchemas:
    def test_case_input_defaults_and_strict_validation(self) -> None:
        case = CaseInput(**_sample_case())
        assert case.notified_locked is False

        with pytest.raises(ValidationError):
            CaseInput(**_sample_case(urgency_tier=4))

        with pytest.raises(ValidationError):
            CaseInput(**_sample_case(urgency_tier=0))

        with pytest.raises(ValidationError):
            CaseInput(**_sample_case(readiness_status="PENDING"))

        with pytest.raises(ValidationError):
            CaseInput(**_sample_case(status="CANCELLED"))

        with pytest.raises(ValidationError):
            CaseInput(**_sample_case(needs_jail_vc="true"))

        with pytest.raises(ValidationError):
            CaseInput(**_sample_case(unexpected_field=123))

    def test_solve_waves_request_defaults(self) -> None:
        req = SolveWavesRequest(
            schedule_date=date(2026, 12, 3),
            tier_weights={"1": 3.0, "2": 2.0, "3": 1.0},
            cases=[CaseInput(**_sample_case())],
        )
        assert req.vc_booth_cap == 3

    def test_reoptimize_request_validation(self) -> None:
        req = ReoptimizeRequest(
            disruption_type="OVERRUN",
            court_id="COURT-01",
            delta_min=15,
            current_wave_index=0,
            standby_cnrs=["DLCT01-000999-2026"],
            current_schedule=[{"wave_index": 0, "cases": []}],
        )
        assert req.disruption_type == "OVERRUN"

        with pytest.raises(ValidationError):
            ReoptimizeRequest(
                disruption_type="UNKNOWN",
                court_id="COURT-01",
                delta_min=15,
                current_wave_index=0,
                standby_cnrs=[],
                current_schedule=[],
            )

    def test_audio_anchor_time_range_validation(self) -> None:
        anchor = AudioAnchor(fact="Witness sworn in", start_sec=1.5, end_sec=4.0)
        assert anchor.end_sec == 4.0

        with pytest.raises(ValidationError):
            AudioAnchor(fact="Invalid range", start_sec=5.0, end_sec=2.0)

    def test_redact_and_transcribe_schemas(self) -> None:
        req = RedactRequest(text="Accused Ramesh Kumar appeared.", case_category="POCSO")
        assert req.case_category == "POCSO"

        resp = RedactResponse(
            redacted_text="Accused <PERSON> appeared.",
            sealed_cover=True,
            entities_masked_count=1,
            egress_bytes=26,
            masked_entities=[{"entity_type": "PERSON", "start": 8, "end": 20, "score": 0.85}],
        )
        assert resp.sealed_cover is True

        tr = TranscribeResponse(
            transcript="Matter adjourned.",
            language="en",
            audio_anchors=[AudioAnchor(fact="Adjournment ordered", start_sec=0.0, end_sec=1.2)],
            glyph_warnings=[],
            disclaimer="Draft only.",
        )
        assert len(tr.audio_anchors) == 1


class TestEndpoints:
    @pytest.mark.anyio
    async def test_health_and_cors(self) -> None:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            res = await client.get(
                "/health", headers={"Origin": "http://localhost:5173"}
            )
            cors_res = await client.options(
                "/solve-waves",
                headers={
                    "Origin": "http://localhost:8080",
                    "Access-Control-Request-Method": "POST",
                },
            )
        assert res.status_code == 200
        body = res.json()
        assert body["status"] == "ok"
        assert isinstance(body["ram_usage_mb"], float)
        assert body["ram_usage_mb"] > 0.0
        assert res.headers.get("access-control-allow-origin") == "http://localhost:5173"
        assert cors_res.status_code == 200
        assert cors_res.headers.get("access-control-allow-origin") == "http://localhost:8080"

    @pytest.mark.anyio
    async def test_solve_waves_300_cases_and_reoptimize_endpoint(self) -> None:
        cases = [c.model_dump() for c in generate_odisha_docket(seed=42)]
        payload = {
            "schedule_date": "2026-12-03",
            "tier_weights": {"1": 3.0, "2": 2.0, "3": 1.0},
            "vc_booth_cap": 3,
            "cases": cases,
        }
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            res = await client.post("/solve-waves", json=payload)
            assert res.status_code == 200
            body = SolveWavesResponse(**res.json())
            assert body.ready_count == 218
            assert body.passover_count == 82
            assert body.clashes_before > 0
            assert body.clashes_after == 0
            assert body.blocks_after == 0

            # Intra-day reoptimize pulls standby case without moving notified_locked earlier.
            locked_case = _sample_case(
                cnr="LOCKED-W4",
                court_id="COURT-01",
                advocate_id="ADV-9",
                urgency_tier=1,
                est_minutes=15,
                notified_locked=True,
            )
            standby_case = _sample_case(
                cnr="STBY-1",
                court_id="COURT-01",
                advocate_id="ADV-3",
                urgency_tier=1,
                est_minutes=15,
                readiness_status="UNREADY",
                status="STANDBY",
            )
            reopt_early = await client.post(
                "/reoptimize",
                json={
                    "disruption_type": "EARLY_FINISH",
                    "court_id": "COURT-01",
                    "delta_min": -20,
                    "current_wave_index": 3,
                    "standby_cnrs": ["STBY-1"],
                    "current_schedule": [
                        {
                            "wave_index": 3,
                            "cases": [
                                _sample_case(
                                    cnr="W3-A",
                                    court_id="COURT-01",
                                    advocate_id="ADV-1",
                                    est_minutes=20,
                                )
                            ],
                        },
                        {"wave_index": 4, "cases": [locked_case]},
                        {"wave_index": 5, "cases": [standby_case]},
                    ],
                },
            )
            assert reopt_early.status_code == 200
            early_body = SolveWavesResponse(**reopt_early.json())
            assert early_body.clashes_after == 0
            assert "STBY-1" in {c["cnr"] for c in early_body.waves[0]["cases"]}
            locked_waves = [
                w["wave_index"]
                for w in early_body.waves
                for c in w["cases"]
                if c["cnr"] == "LOCKED-W4"
            ]
            assert locked_waves == [] or locked_waves[0] >= 4

            # HRMS reschedule moves unlocked cases for disrupted court out of current wave.
            reopt_hrms = await client.post(
                "/reoptimize",
                json={
                    "disruption_type": "HRMS_RESCHEDULE",
                    "court_id": "COURT-01",
                    "delta_min": 0,
                    "current_wave_index": 3,
                    "standby_cnrs": [],
                    "current_schedule": early_body.waves,
                },
            )
            assert reopt_hrms.status_code == 200
            hrms_body = SolveWavesResponse(**reopt_hrms.json())
            assert hrms_body.clashes_after == 0

            # Malformed schedule item returns 422 rather than unhandled 500.
            bad_res = await client.post(
                "/reoptimize",
                json={
                    "disruption_type": "OVERRUN",
                    "court_id": "COURT-01",
                    "delta_min": 10,
                    "current_wave_index": 0,
                    "standby_cnrs": [],
                    "current_schedule": [{"wave_index": 0, "cases": [{"bad": "data"}]}],
                },
            )
            assert bad_res.status_code == 422

    @pytest.mark.anyio
    async def test_privacy_redact_pocso_endpoint(self) -> None:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            res = await client.post(
                "/redact",
                json={
                    "text": (
                        "POCSO intake: Minor victim Ananya Rout of Village Pipili, "
                        "near Pipili High School, PS Pipili, PAN ABCDE1234F, +91-9876543210."
                    ),
                    "case_category": "POCSO",
                },
            )
        assert res.status_code == 200
        body = RedactResponse(**res.json())
        assert body.sealed_cover is True
        assert body.egress_bytes == 0
        assert body.entities_masked_count == len(body.masked_entities)
        assert body.entities_masked_count >= 4
        assert "Ananya" not in body.redacted_text
        assert "Pipili" not in body.redacted_text
        assert "ABCDE1234F" not in body.redacted_text
        assert "9876543210" not in body.redacted_text

    @pytest.mark.anyio
    async def test_transcribe_endpoint_anchors_disclaimer_and_sealed_cover(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.delenv("SARVAM_API_KEY", raising=False)
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            res = await client.post(
                "/transcribe",
                files={"file": ("hearing.wav", b"RIFF0000WAVE", "audio/wav")},
                data={"language": "od-IN", "sealed_cover": "false"},
            )
            assert res.status_code == 200
            body = TranscribeResponse(**res.json())
            assert body.language == "od-IN"
            assert len(body.audio_anchors) == 4
            assert all(a.end_sec - a.start_sec == pytest.approx(5.0) for a in body.audio_anchors)
            assert body.disclaimer == MANDATORY_DISCLAIMER

            sealed_res = await client.post(
                "/transcribe",
                files={"file": ("pocso.wav", b"RIFF0000WAVE", "audio/wav")},
                data={"language": "od-IN", "sealed_cover": "true"},
            )
            assert sealed_res.status_code == 200
            sealed_body = TranscribeResponse(**sealed_res.json())
            assert sealed_body.audio_anchors == []
            assert any("0 bytes egress" in w for w in sealed_body.glyph_warnings)
            assert sealed_body.disclaimer == MANDATORY_DISCLAIMER

            blank_lang_res = await client.post(
                "/transcribe",
                files={"file": ("empty.wav", b"", "audio/wav")},
                data={"language": "   "},
            )
            assert blank_lang_res.status_code == 200
            blank_body = TranscribeResponse(**blank_lang_res.json())
            assert blank_body.language == "od-IN"
            assert "empty_audio_payload" in blank_body.glyph_warnings
            assert blank_body.disclaimer == MANDATORY_DISCLAIMER


class TestOdishaDocketGenerator:
    def test_deterministic_generation(self) -> None:
        first = generate_odisha_docket(seed=42)
        second = generate_odisha_docket(seed=42)
        assert [c.model_dump() for c in first] == [c.model_dump() for c in second]

        different_seed = generate_odisha_docket(seed=99)
        assert [c.model_dump() for c in first] != [c.model_dump() for c in different_seed]

    def test_realistic_odisha_distributions(self) -> None:
        cases = generate_odisha_docket(
            seed=42, num_courts=10, num_cases=300, num_advocates=45
        )
        assert len(cases) == 300
        assert len({c.cnr for c in cases}) == 300
        assert len({c.court_id for c in cases}) == 10
        assert "DJ-01" in {c.court_id for c in cases}
        assert "JMFC-04" in {c.court_id for c in cases}
        assert len({c.advocate_id for c in cases}) == 45

        # Advocates appear across multiple courtrooms creating cross-court clashes.
        adv_courts: dict[str, set[str]] = defaultdict(set)
        for case in cases:
            adv_courts[case.advocate_id].add(case.court_id)
        multi_court_advocates = sum(1 for courts in adv_courts.values() if len(courts) > 1)
        assert multi_court_advocates >= 30

        # Stage-dependent heavy-tailed durations stay within [2, 85] and stage bounds.
        for case in cases:
            low, high = STAGE_DURATION_BANDS[case.stage]
            assert 2 <= case.est_minutes <= 85
            assert low <= case.est_minutes <= high

        # ~27.3% UNREADY, ~15% Tier 1, ~30% Tier 2, ~55% Tier 3.
        unready = sum(1 for c in cases if c.readiness_status == "UNREADY")
        assert abs(unready / len(cases) - 0.273) <= 0.01

        tier1 = sum(1 for c in cases if c.urgency_tier == 1)
        tier2 = sum(1 for c in cases if c.urgency_tier == 2)
        tier3 = sum(1 for c in cases if c.urgency_tier == 3)
        assert abs(tier1 / len(cases) - 0.15) <= 0.02
        assert abs(tier2 / len(cases) - 0.30) <= 0.02
        assert abs(tier3 / len(cases) - 0.55) <= 0.02

        # ~12% of criminal/bail cases require Jail VC; non-criminal civil cases do not.
        criminal_cases = [
            c for c in cases if c.case_type in CRIMINAL_CASE_TYPES or c.stage == "Bail"
        ]
        non_criminal_cases = [c for c in cases if c not in criminal_cases]
        vc_criminal = sum(1 for c in criminal_cases if c.needs_jail_vc)
        assert abs(vc_criminal / len(criminal_cases) - 0.12) <= 0.02
        assert all(not c.needs_jail_vc for c in non_criminal_cases)

    def test_solve_waves_on_full_300_case_odisha_docket(self) -> None:
        cases = generate_odisha_docket(seed=42)
        req = SolveWavesRequest(
            schedule_date=date(2026, 12, 3),
            tier_weights={"1": 3.0, "2": 2.0, "3": 1.0},
            vc_booth_cap=3,
            cases=cases,
        )
        res = solve_waves(req)
        assert res.ready_count == 218
        assert res.passover_count == 82
        assert res.clashes_before > 0
        assert res.clashes_after == 0
        assert res.blocks_after == 0
        assert len(res.waves) == 6
        assert [w["start_time"] for w in res.waves] == [
            "10:30",
            "11:30",
            "12:30",
            "14:00",
            "15:00",
            "16:00",
        ]
        # Verify Bailey-Welch 1.10x (66 min) cap per court in every wave.
        for wave in res.waves:
            court_mins: dict[str, int] = defaultdict(int)
            for item in wave["cases"]:
                court_mins[item["court_id"]] += item["est_minutes"]
            assert all(mins <= BAILEY_WELCH_WAVE_MINUTES for mins in court_mins.values())

    def test_reoptimize_trust_guarantee_and_early_finish_standby_pull(self) -> None:
        locked_case = _sample_case(
            cnr="LOCKED-W4",
            court_id="COURT-01",
            advocate_id="ADV-9",
            urgency_tier=1,
            est_minutes=15,
            notified_locked=True,
        )
        standby_low = _sample_case(
            cnr="STBY-LOW",
            court_id="COURT-01",
            advocate_id="ADV-2",
            urgency_tier=3,
            est_minutes=10,
            readiness_status="UNREADY",
            status="STANDBY",
        )
        standby_high = _sample_case(
            cnr="STBY-HIGH",
            court_id="COURT-01",
            advocate_id="ADV-3",
            urgency_tier=1,
            est_minutes=15,
            readiness_status="UNREADY",
            status="STANDBY",
        )
        standby_too_long = _sample_case(
            cnr="STBY-LONG",
            court_id="COURT-01",
            advocate_id="ADV-4",
            urgency_tier=1,
            est_minutes=40,
            readiness_status="UNREADY",
            status="STANDBY",
        )
        schedule = [
            {"wave_index": 3, "cases": [_sample_case(cnr="W3-A", court_id="COURT-01", advocate_id="ADV-1", est_minutes=20)]},
            {"wave_index": 4, "cases": [locked_case]},
            {"wave_index": 5, "cases": [standby_low, standby_high, standby_too_long]},
        ]
        res = reoptimize_waves(
            ReoptimizeRequest(
                disruption_type="EARLY_FINISH",
                court_id="COURT-01",
                delta_min=-20,
                current_wave_index=3,
                standby_cnrs=["STBY-LOW", "STBY-HIGH", "STBY-LONG"],
                current_schedule=schedule,
            )
        )
        assert res.solve_time_ms < 600.0
        assert res.clashes_after == 0
        assert [w["wave_index"] for w in res.waves] == [3, 4, 5]

        # Highest-priority fitting standby case (STBY-HIGH, 15 <= 20) pulled into wave 3.
        wave3_cnrs = {c["cnr"] for c in res.waves[0]["cases"]}
        assert "STBY-HIGH" in wave3_cnrs

        # Trust Guarantee: notified_locked case from wave 4 MUST NEVER move to wave 3.
        locked_waves = [
            w["wave_index"]
            for w in res.waves
            for c in w["cases"]
            if c["cnr"] == "LOCKED-W4"
        ]
        assert locked_waves == [] or locked_waves[0] >= 4

    def test_export_docket_to_csv_roundtrip(self, tmp_path: Path) -> None:
        cases = generate_odisha_docket(seed=42)
        out_file = tmp_path / "data" / "odisha_300_cases.csv"
        written = export_docket_to_csv(cases, output_path=out_file)
        assert written == out_file
        assert out_file.exists()

        with out_file.open("r", encoding="utf-8", newline="") as handle:
            rows = list(csv.DictReader(handle))

        assert len(rows) == 300
        assert list(rows[0].keys()) == list(CaseInput.model_fields.keys())
        assert rows[0]["cnr"] == cases[0].cnr
        assert rows[0]["court_id"] == cases[0].court_id


class TestNipunPrivacyProxy:
    def test_sealed_cover_triggers_indexed_tokens_and_scrubs_indirect_cues(self) -> None:
        intake = (
            "BNS Sec 64 and POCSO complaint: Minor victim Priya Das of Village Balipatna, "
            "near Saraswati Bidyalaya and bapanka dokan, PS Balipatna, Aadhaar 2345 6789 0123, "
            "CNR ODXX010012342026. Witness Mr. Mohan Behera saw the incident."
        )
        res = redact_intake(intake)
        assert res.sealed_cover is True
        assert res.egress_bytes == 0
        assert "[SURVIVOR_1]" in res.redacted_text
        assert "[PERSON_2]" in res.redacted_text
        assert "Priya Das" not in res.redacted_text
        assert "Mohan Behera" not in res.redacted_text
        assert "Balipatna" not in res.redacted_text
        assert "Saraswati" not in res.redacted_text
        assert "bapanka dokan" not in res.redacted_text.lower()
        assert "2345 6789 0123" not in res.redacted_text
        assert "ODXX010012342026" not in res.redacted_text

        entity_types = {e["entity_type"] for e in res.masked_entities}
        assert {"PERSON", "IN_AADHAAR", "COURT_CNR", "ODISHA_LOCATION_CUE"} <= entity_types
        # Never echo raw sensitive values inside masked_entities metadata.
        serialized = str(res.masked_entities)
        assert "2345" not in serialized
        assert "Priya" not in serialized

    @pytest.mark.parametrize(
        "trigger_text",
        [
            "Offence registered under JJ Act against minor.",
            "Complaint of rape and sexual assault reported.",
            "Matrimonial domestic violence petition filed under DV Act.",
        ],
    )
    def test_statutory_triggers_activate_sealed_cover(self, trigger_text: str) -> None:
        res = redact_intake(trigger_text)
        assert res.sealed_cover is True
        assert res.egress_bytes == 0

    def test_non_sealed_masks_direct_pii_and_land_ids(self) -> None:
        intake = (
            "Civil suit ODXX010099992026 for Mouza Chandaka, Khata No 145, Plot No 212/4 "
            "filed by Mr. Subash Mohanty (PAN ABCDE1234F, Aadhaar 3456-7890-1234, "
            "phone +91-9876543210)."
        )
        res = redact_intake(intake, case_category="CIVIL")
        assert res.sealed_cover is False
        assert res.egress_bytes == len(res.redacted_text.encode("utf-8"))
        assert "ODXX010099992026" not in res.redacted_text
        assert "Mouza Chandaka" not in res.redacted_text
        assert "Khata No 145" not in res.redacted_text
        assert "Plot No 212/4" not in res.redacted_text
        assert "ABCDE1234F" not in res.redacted_text
        assert "3456-7890-1234" not in res.redacted_text
        assert "9876543210" not in res.redacted_text

        entity_types = {e["entity_type"] for e in res.masked_entities}
        assert {"COURT_CNR", "ODISHA_LAND_ID", "IN_PAN", "IN_AADHAAR", "PHONE_NUMBER"} <= entity_types

    def test_sealed_cover_hard_blocks_outbound_sockets(self) -> None:
        with _block_outbound_network():
            s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            try:
                with pytest.raises(RuntimeError, match="hard-blocked"):
                    s.connect(("1.1.1.1", 443))
            finally:
                s.close()


class TestAsrAndGlyphVerification:
    def test_sealed_cover_refuses_external_asr_with_zero_egress(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setenv("SARVAM_API_KEY", "dummy-key-must-not-be-used")
        called = False

        def _handler(_: httpx.Request) -> httpx.Response:
            nonlocal called
            called = True
            return httpx.Response(200, json={"transcript": "should not run"})

        client = httpx.Client(transport=httpx.MockTransport(_handler))
        res = transcribe_odia_audio(
            file_bytes=b"RIFF0000WAVE",
            filename="pocso_intake.wav",
            language="od-IN",
            sealed_cover=True,
            http_client=client,
        )
        assert called is False
        assert res.audio_anchors == []
        assert "sealed_cover" in res.transcript.lower()
        assert any("0 bytes egress" in w for w in res.glyph_warnings)
        assert res.disclaimer == MANDATORY_DISCLAIMER

    def test_sandbox_adapter_fallback_when_api_key_missing_or_offline(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.delenv("SARVAM_API_KEY", raising=False)
        res = transcribe_odia_audio(
            file_bytes=b"RIFF0000WAVE",
            filename="dlsa_intake.wav",
            language="od-IN",
            sealed_cover=False,
        )
        assert "SANDBOX ADAPTER" in res.transcript
        assert len(res.audio_anchors) == 4
        for anchor in res.audio_anchors:
            assert anchor.end_sec - anchor.start_sec == pytest.approx(5.0)
        assert res.disclaimer == MANDATORY_DISCLAIMER

        # Also verify clean fallback if Sarvam network call fails.
        monkeypatch.setenv("SARVAM_API_KEY", "dummy-key")

        def _offline(_: httpx.Request) -> httpx.Response:
            raise httpx.ConnectError("offline")

        offline_client = httpx.Client(transport=httpx.MockTransport(_offline))
        offline_res = transcribe_odia_audio(
            file_bytes=b"RIFF0000WAVE",
            filename="dlsa_intake.wav",
            http_client=offline_client,
        )
        assert "SANDBOX ADAPTER" in offline_res.transcript
        assert offline_res.disclaimer == MANDATORY_DISCLAIMER

    def test_sarvam_stt_response_maps_diarized_facts_to_5s_windows(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setenv("SARVAM_API_KEY", "dummy-sarvam-key")
        captured: dict[str, object] = {}

        def _sarvam_ok(request: httpx.Request) -> httpx.Response:
            captured["url"] = str(request.url)
            captured["api_key"] = request.headers.get("api-subscription-key")
            return httpx.Response(
                200,
                json={
                    "transcript": (
                        "Claimant age is 62 years. Annual income is Rs. 36000. "
                        "Incident date 02/11/2026. Relief sought is bail and legal aid. ପ୍ରମାଣପତ୍ର"
                    ),
                    "language_code": "od-IN",
                    "diarized_transcript": {
                        "entries": [
                            {"transcript": "Claimant age is 62 years.", "start_time_seconds": 2.0},
                            {"transcript": "Annual income is Rs. 36000.", "start_time_seconds": 11.5},
                            {"transcript": "Incident date 02/11/2026.", "start_time_seconds": 19.0},
                            {"transcript": "Relief sought is bail and legal aid.", "start_time_seconds": 27.0},
                        ]
                    },
                },
            )

        client = httpx.Client(transport=httpx.MockTransport(_sarvam_ok))
        res = transcribe_odia_audio(
            file_bytes=b"RIFF0000WAVE",
            filename="hearing.wav",
            language="od-IN",
            sealed_cover=False,
            http_client=client,
        )
        assert captured["api_key"] == "dummy-sarvam-key"
        assert "api.sarvam.ai/speech-to-text" in str(captured["url"])
        assert len(res.audio_anchors) == 4
        assert res.audio_anchors[0].start_sec == 2.0
        assert res.audio_anchors[0].end_sec == 7.0
        assert res.audio_anchors[1].start_sec == 11.5
        assert res.audio_anchors[1].end_sec == 16.5
        assert any("ra_phala_cluster" in w for w in res.glyph_warnings)
        assert res.disclaimer == MANDATORY_DISCLAIMER

    def test_highlight_odia_glyph_confusions_flags_clusters_and_sets_disclaimer(self) -> None:
        sample = "ଧର୍ମକ୍ଷେତ୍ର ଗ୍ରାମ ନମ୍ବର ୦୫ ପ୍ରମାଣପତ୍ର"
        report = highlight_odia_glyph_confusions(sample)
        assert report["has_odia"] is True
        assert report["flagged_count"] >= 4
        categories = {s["category"] for s in report["flagged_spans"]}
        assert "ra_phala_cluster" in categories
        assert "repha_cluster" in categories
        assert "odia_conjunct" in categories
        assert report["disclaimer"] == "Working Triage Aid Only - Not a Certified Translation"
