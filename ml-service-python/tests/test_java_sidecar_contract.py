"""Contract tests verifying exact wire compatibility between Java MlSidecarClient and Python FastAPI."""

from __future__ import annotations

import csv
from pathlib import Path

import httpx
import pytest

from app.main import app
from app.speech.asr_service import MANDATORY_DISCLAIMER

COMPLEX_FIXTURE_CSV = (
    Path(__file__).resolve().parents[2] / "fixtures" / "odisha_complex_300_cases.csv"
)


@pytest.fixture
def anyio_backend() -> str:
    """Run async ASGI contract tests on asyncio."""
    return "asyncio"


def _load_java_case_dtos(limit: int | None = None) -> list[dict]:
    """Load fixtures/odisha_complex_300_cases.csv in the exact CaseRecordDto camelCase shape."""
    with COMPLEX_FIXTURE_CSV.open("r", encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    if limit is not None:
        rows = rows[:limit]
    return [
        {
            "cnr": r["cnr"],
            "courtId": r["court_id"],
            "caseType": r["case_type"],
            "stage": r["stage"],
            "advocateId": r["advocate_id"],
            "urgencyTier": int(r["urgency_tier"]),
            "estMins": max(1, int(r["est_mins"] or "10")),
            "needsJailVc": r["needs_jail_vc"].strip().lower() == "true",
            "readinessStatus": r["readiness_status"],
            "summonsSource": r["summons_source"] or None,
            "passoverReason": r["passover_reason"] or None,
            "adjournmentsUsed": int(r["adjournments_used"] or "0"),
        }
        for r in rows
    ]


class TestJavaSidecarContracts:
    @pytest.mark.anyio
    async def test_solve_waves_accepts_java_camel_case_and_empty_cases(self) -> None:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            empty_res = await client.post(
                "/solve-waves",
                json={
                    "docketId": "dkt-empty",
                    "scheduleDate": "2026-12-03",
                    "vcBoothCap": 3,
                    "waveBuffer": 1.1,
                    "tierWeights": {"1": 10.0, "2": 5.0, "3": 2.0, "4": 1.0},
                    "cases": [],
                },
            )
            assert empty_res.status_code == 200
            empty_body = empty_res.json()
            assert empty_body["waves"] == []
            assert empty_body["overflowCases"] == []
            assert empty_body["sourceMode"] == "LIVE_ENGINE"

            cases = _load_java_case_dtos()
            # Include a tier-4 edge case matching CisIngestionService clamping behavior.
            cases[1]["urgencyTier"] = 4
            res = await client.post(
                "/solve-waves",
                json={
                    "docketId": "dkt-odisha-300",
                    "scheduleDate": "2026-12-03",
                    "vcBoothCap": 3,
                    "waveBuffer": 1.1,
                    "tierWeights": {"1": 10.0, "2": 5.0, "3": 2.0, "4": 1.0},
                    "cases": cases,
                },
            )
            assert res.status_code == 200
            body = res.json()

            expected_keys = {
                "solveTimeMs",
                "clashesBefore",
                "clashesAfter",
                "blocksBefore",
                "blocksAfter",
                "waitBeforeMin",
                "waitAfterMin",
                "effectiveHearingsBefore",
                "effectiveHearingsAfter",
                "pulledStandbyCnr",
                "sourceMode",
                "waves",
                "overflowCases",
            }
            assert expected_keys <= set(body.keys())
            assert isinstance(body["solveTimeMs"], int)
            assert body["clashesBefore"] > 0
            assert body["clashesAfter"] == 0.0
            assert body["blocksAfter"] == 0
            assert body["waitAfterMin"] <= body["waitBeforeMin"]
            assert body["effectiveHearingsAfter"] >= 1
            assert body["sourceMode"] == "LIVE_ENGINE"

            assert len(body["waves"]) > 0
            slot = body["waves"][0]
            assert {
                "slotId",
                "cnr",
                "courtId",
                "waveIndex",
                "waveLabel",
                "advocateId",
                "urgencyTier",
                "estMins",
                "needsJailVc",
                "notifiedLocked",
                "status",
                "adjournmentsUsed",
                "judgePrivateAdjournmentPrompt",
            } <= set(slot.keys())
            assert slot["waveLabel"] in {"10:30", "11:30", "12:30", "14:00", "15:00", "16:00"}

    @pytest.mark.anyio
    async def test_reoptimize_accepts_java_flat_slots_pulls_standby_and_preserves_lock(self) -> None:
        current_waves = [
            {
                "slotId": "slot-1",
                "cnr": "ODGJ010000102026",
                "courtId": "COURT_02",
                "waveIndex": 1,
                "waveLabel": "11:30",
                "advocateId": "ADV_01",
                "urgencyTier": 2,
                "estMins": 20,
                "needsJailVc": False,
                "notifiedLocked": False,
                "status": "SCHEDULED",
                "adjournmentsUsed": 0,
                "judgePrivateAdjournmentPrompt": None,
            },
            {
                "slotId": "slot-locked",
                "cnr": "ODGJ010000202026",
                "courtId": "COURT_02",
                "waveIndex": 3,
                "waveLabel": "14:00",
                "advocateId": "ADV_09",
                "urgencyTier": 1,
                "estMins": 15,
                "needsJailVc": False,
                "notifiedLocked": True,
                "status": "SCHEDULED",
                "adjournmentsUsed": 0,
                "judgePrivateAdjournmentPrompt": None,
            },
        ]
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            res = await client.post(
                "/reoptimize",
                json={
                    "docketId": "dkt-1",
                    "disruptionType": "EARLY_FINISH",
                    "courtId": "COURT_02",
                    "deltaMin": 15,
                    "affectedCnr": None,
                    "currentWaves": current_waves,
                    "standbyPoolCnrs": ["ODGJ020001882026"],
                    "vcBoothCap": 3,
                },
            )
            assert res.status_code == 200
            body = res.json()
            assert body["clashesAfter"] == 0.0
            assert body["pulledStandbyCnr"] == "ODGJ020001882026"
            by_cnr = {slot["cnr"]: slot for slot in body["waves"]}
            assert "ODGJ020001882026" in by_cnr
            assert by_cnr["ODGJ010000202026"]["waveIndex"] >= 3

            # HRMS_RESCHEDULE with affectedCnr removes/defers only the affected CNR.
            hrms_res = await client.post(
                "/reoptimize",
                json={
                    "docketId": "dkt-1",
                    "disruptionType": "HRMS_RESCHEDULE",
                    "courtId": "COURT_02",
                    "deltaMin": 0,
                    "affectedCnr": "ODGJ010000102026",
                    "currentWaves": current_waves,
                    "standbyPoolCnrs": [],
                    "vcBoothCap": 3,
                },
            )
            assert hrms_res.status_code == 200
            hrms_body = hrms_res.json()
            hrms_by_cnr = {slot["cnr"]: slot for slot in hrms_body["waves"]}
            assert "ODGJ010000102026" in hrms_body["overflowCases"] or "ODGJ010000102026" not in hrms_by_cnr
            assert hrms_by_cnr["ODGJ010000202026"]["waveIndex"] >= 3

    @pytest.mark.anyio
    async def test_redact_accepts_java_offence_flags_and_returns_sidecar_response(self) -> None:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            res = await client.post(
                "/redact",
                json={
                    "text": "Minor student at Saraswati Shishu Mandir, PS Pipili.",
                    "offenceFlags": ["POCSO"],
                    "language": "or",
                },
            )
            assert res.status_code == 200
            body = res.json()
            assert body["sealedCover"] is True
            assert body["egressBytes"] == 0
            assert body["egressBlocked"] is True
            assert body["entitiesMaskedCount"] >= 2
            assert "Saraswati" not in body["redactedSummary"]
            assert "Pipili" not in body["redactedSummary"]
            assert all(
                "entityType" in m and "replacementToken" in m for m in body["maskedEntities"]
            )
            assert "Saraswati" not in str(body["maskedEntities"])

            civil_res = await client.post(
                "/redact",
                json={
                    "text": "Civil rent suit filed with PAN ABCDE1234F.",
                    "offenceFlags": [],
                    "language": "en",
                },
            )
            assert civil_res.status_code == 200
            civil_body = civil_res.json()
            assert civil_body["sealedCover"] is False
            assert civil_body["egressBlocked"] is False
            assert civil_body["egressBytes"] > 0
            assert "ABCDE1234F" not in civil_body["redactedSummary"]

    @pytest.mark.anyio
    async def test_transcribe_accepts_java_json_contract_and_sealed_cover(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.delenv("SARVAM_API_KEY", raising=False)
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            res = await client.post(
                "/transcribe",
                json={
                    "audioPath": None,
                    "ocrText": "ପ୍ରମାଣପତ୍ର ଏବଂ ଗ୍ରାମ Pipili ଥିଲା",
                    "sealedCover": False,
                    "language": "or",
                },
            )
            assert res.status_code == 200
            body = res.json()
            assert {
                "audioAnchors",
                "glyphWarnings",
                "transcriptText",
                "sourceMode",
            } <= set(body.keys())
            assert body["sourceMode"] == "SANDBOX_ADAPTER_v2026.12"
            assert len(body["audioAnchors"]) >= 1
            anchor = body["audioAnchors"][0]
            assert {"startSec", "endSec", "speaker", "transcriptText", "audioUrl"} <= set(
                anchor.keys()
            )
            assert anchor["endSec"] - anchor["startSec"] == pytest.approx(5.0)
            assert len(body["glyphWarnings"]) >= 1
            warning = body["glyphWarnings"][0]
            assert {"token", "reason", "disclaimer"} <= set(warning.keys())
            assert warning["disclaimer"] == MANDATORY_DISCLAIMER

            # Sealed cover refuses external ASR cleanly in JSON mode too.
            sealed_res = await client.post(
                "/transcribe",
                json={
                    "audioPath": None,
                    "ocrText": "POCSO sealed audio",
                    "sealedCover": True,
                    "language": "sat",
                },
            )
            assert sealed_res.status_code == 200
            sealed_body = sealed_res.json()
            assert sealed_body["audioAnchors"] == []
            assert "0 bytes egress" in sealed_body["transcriptText"]

    @pytest.mark.anyio
    async def test_ocr_check_endpoint_supports_snake_and_camel_case(self) -> None:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            res = await client.post(
                "/ocr-check",
                json={"ocr_text": "ପ୍ରମାଣପତ୍ର ଧର୍ମକ୍ଷେତ୍ର ୦୫"},
            )
            assert res.status_code == 200
            body = res.json()
            assert body["has_odia"] is True
            assert body["flagged_count"] >= 2
            assert body["disclaimer"] == MANDATORY_DISCLAIMER

            camel_res = await client.post(
                "/ocr-check",
                json={"ocrText": "ଗ୍ରାମ ନମ୍ବର ୦୧"},
            )
            assert camel_res.status_code == 200
            camel_body = camel_res.json()
            assert camel_body["flaggedCount"] >= 1
            assert camel_body["disclaimer"] == MANDATORY_DISCLAIMER

    @pytest.mark.anyio
    async def test_edge_cases_vc_cap_heard_pinning_nullable_json_and_fail_closed(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        from app.privacy import nipun_proxy

        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            # 1. Nullable JSON collections/strings and empty case lists do not 422.
            null_solve = await client.post(
                "/solve-waves",
                json={
                    "docketId": "dkt-nulls",
                    "scheduleDate": "2026-12-03",
                    "vcBoothCap": 2,
                    "waveBuffer": 1.1,
                    "tierWeights": None,
                    "cases": None,
                },
            )
            assert null_solve.status_code == 200
            assert null_solve.json()["waves"] == []

            # 2. vcBoothCap=1 enforced during /reoptimize and status=HEARD stays pinned.
            reopt_res = await client.post(
                "/reoptimize",
                json={
                    "docketId": "dkt-vc",
                    "disruptionType": "OVERRUN",
                    "courtId": "COURT_01",
                    "deltaMin": 5,
                    "affectedCnr": None,
                    "currentWaves": [
                        {
                            "slotId": "s-heard",
                            "cnr": "CNR-HEARD-0",
                            "courtId": "COURT_01",
                            "waveIndex": 0,
                            "waveLabel": "10:30",
                            "advocateId": "ADV_1",
                            "urgencyTier": 2,
                            "estMins": 10,
                            "needsJailVc": False,
                            "notifiedLocked": False,
                            "status": "HEARD",
                            "adjournmentsUsed": 0,
                            "judgePrivateAdjournmentPrompt": None,
                        },
                        {
                            "slotId": "s-vc-1",
                            "cnr": "CNR-VC-1",
                            "courtId": "COURT_02",
                            "waveIndex": 0,
                            "waveLabel": "10:30",
                            "advocateId": "ADV_2",
                            "urgencyTier": 1,
                            "estMins": 15,
                            "needsJailVc": True,
                            "notifiedLocked": False,
                            "status": "SCHEDULED",
                            "adjournmentsUsed": 0,
                            "judgePrivateAdjournmentPrompt": None,
                        },
                        {
                            "slotId": "s-vc-2",
                            "cnr": "CNR-VC-2",
                            "courtId": "COURT_03",
                            "waveIndex": 0,
                            "waveLabel": "10:30",
                            "advocateId": "ADV_3",
                            "urgencyTier": 1,
                            "estMins": 15,
                            "needsJailVc": True,
                            "notifiedLocked": False,
                            "status": "SCHEDULED",
                            "adjournmentsUsed": 0,
                            "judgePrivateAdjournmentPrompt": None,
                        },
                    ],
                    "standbyPoolCnrs": None,
                    "vcBoothCap": 1,
                },
            )
            assert reopt_res.status_code == 200
            reopt_body = reopt_res.json()
            assert reopt_body["blocksAfter"] == 0
            vc_by_wave: dict[int, int] = {}
            for slot in reopt_body["waves"]:
                if slot["needsJailVc"]:
                    vc_by_wave[slot["waveIndex"]] = vc_by_wave.get(slot["waveIndex"], 0) + 1
            assert all(count <= 1 for count in vc_by_wave.values())
            heard_slots = [s for s in reopt_body["waves"] if s["cnr"] == "CNR-HEARD-0"]
            assert len(heard_slots) == 1 and heard_slots[0]["waveIndex"] == 0

            # 3. Multiline IPC 376 note does not bleed across newlines & preserves true [SURVIVOR_1] token.
            redact_res = await client.post(
                "/redact",
                json={
                    "text": "IPC 376 complaint: Victim Meera Jena of PS Pipili\nWitness Suresh Das attended.",
                    "offenceFlags": None,
                    "language": None,
                },
            )
            assert redact_res.status_code == 200
            redact_body = redact_res.json()
            assert redact_body["sealedCover"] is True
            assert redact_body["egressBytes"] == 0
            assert "Witness" in redact_body["redactedSummary"]
            assert "Meera" not in redact_body["redactedSummary"]
            tokens = [m["replacementToken"] for m in redact_body["maskedEntities"]]
            assert any(t.startswith("[SURVIVOR_") for t in tokens)

            # 4. Path traversal in audioPath safely ignored without failing.
            tr_res = await client.post(
                "/transcribe",
                json={
                    "audioPath": "../../Windows/System32/drivers/etc/hosts",
                    "ocrText": None,
                    "sealedCover": False,
                    "language": "sat",
                },
            )
            assert tr_res.status_code == 200
            assert tr_res.json()["sourceMode"] == "SANDBOX_ADAPTER_v2026.12"

            # 5. Fail-closed circuit breaker if Presidio raises an unexpected exception.
            def _boom():
                raise RuntimeError("Simulated spaCy failure")

            monkeypatch.setattr(nipun_proxy, "get_presidio_engines", _boom)
            fail_closed = await client.post(
                "/redact",
                json={
                    "text": "Sensitive raw text that must never leak",
                    "offenceFlags": [],
                    "language": "en",
                },
            )
            assert fail_closed.status_code == 200
            fail_body = fail_closed.json()
            assert fail_body["sealedCover"] is True
            assert fail_body["egressBlocked"] is True
            assert fail_body["egressBytes"] == 0
            assert "never leak" not in fail_body["redactedSummary"]
