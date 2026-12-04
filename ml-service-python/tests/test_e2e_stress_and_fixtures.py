"""Phase 5 stress, memory ceiling (<400 MB), WAV fixture, and stage-log verification tests."""

from __future__ import annotations

import logging
import wave
from pathlib import Path

import anyio
import httpx
import pytest

from app.main import app
from app.solver.generator import generate_odisha_docket

REPO_ROOT = Path(__file__).resolve().parents[2]
LEGAL_AID_WAV = REPO_ROOT / "fixtures" / "odia_legal_aid_senior_sample.wav"
POCSO_WAV = REPO_ROOT / "fixtures" / "odia_pocso_sample_audio.wav"


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


class TestPhase5AssetsAndStress:
    def test_sample_odia_wav_fixtures_are_valid_pcm_audio(self) -> None:
        for wav_path, min_sec in ((LEGAL_AID_WAV, 4.5), (POCSO_WAV, 9.0)):
            assert wav_path.is_file(), f"Missing WAV fixture: {wav_path}"
            with wave.open(str(wav_path), "rb") as wf:
                assert wf.getnchannels() == 1
                assert wf.getsampwidth() == 2
                assert wf.getframerate() == 16000
                duration = wf.getnframes() / float(wf.getframerate())
                assert duration >= min_sec

    @pytest.mark.anyio
    async def test_wav_fixtures_work_across_transcribe_multipart_and_json_modes(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.delenv("SARVAM_API_KEY", raising=False)
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            legal_bytes = LEGAL_AID_WAV.read_bytes()
            multipart_res = await client.post(
                "/transcribe",
                files={"file": (LEGAL_AID_WAV.name, legal_bytes, "audio/wav")},
                data={"language": "od-IN", "sealed_cover": "false"},
            )
            assert multipart_res.status_code == 200
            assert "SANDBOX ADAPTER" in multipart_res.json()["transcript"]

            pocso_json_res = await client.post(
                "/transcribe",
                json={
                    "audioPath": "/fixtures/odia_pocso_sample_audio.wav",
                    "ocrText": None,
                    "sealedCover": True,
                    "language": "or",
                },
            )
            assert pocso_json_res.status_code == 200
            assert pocso_json_res.json()["audioAnchors"] == []
            assert "0 bytes egress" in pocso_json_res.json()["transcriptText"]

    @pytest.mark.anyio
    async def test_concurrent_endpoints_peak_ram_under_400mb_and_stage_logs_emit(
        self, caplog: pytest.LogCaptureFixture, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.delenv("SARVAM_API_KEY", raising=False)
        caplog.set_level(logging.INFO)
        cases = [c.model_dump() for c in generate_odisha_docket(seed=42)]
        solve_payload = {
            "schedule_date": "2026-12-04",
            "tier_weights": {"1": 100.0, "2": 50.0, "3": 20.0},
            "vc_booth_cap": 3,
            "cases": cases,
        }
        results: dict[str, httpx.Response] = {}

        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://test"
            ) as client:

                async def _call_solve() -> None:
                    results["solve"] = await client.post("/solve-waves", json=solve_payload)

                async def _call_redact() -> None:
                    results["redact"] = await client.post(
                        "/redact",
                        json={
                            "text": "POCSO note: Minor victim Priya Das of PS Pipili, Aadhaar 2345 6789 0124.",
                            "case_category": "POCSO",
                        },
                    )

                async def _call_ocr() -> None:
                    results["ocr"] = await client.post(
                        "/ocr-check",
                        json={"ocr_text": "ଥିଲା ଥୁଲା ପମାଣ ଗାମ"},
                    )

                async def _call_transcribe() -> None:
                    results["transcribe"] = await client.post(
                        "/transcribe",
                        files={"file": (LEGAL_AID_WAV.name, LEGAL_AID_WAV.read_bytes(), "audio/wav")},
                        data={"language": "od-IN", "sealed_cover": "false"},
                    )

                async with anyio.create_task_group() as tg:
                    tg.start_soon(_call_solve)
                    tg.start_soon(_call_redact)
                    tg.start_soon(_call_ocr)
                    tg.start_soon(_call_transcribe)

                health_res = await client.get("/health")

        for name, resp in results.items():
            assert resp.status_code == 200, f"{name} failed with {resp.status_code}"

        assert results["solve"].json()["solve_time_ms"] <= 1500.0
        assert results["solve"].json()["clashes_after"] == 0
        assert results["redact"].json()["sealed_cover"] is True
        assert results["redact"].json()["egress_bytes"] == 0
        assert health_res.status_code == 200
        assert health_res.json()["ram_usage_mb"] < 400.0

        log_text = caplog.text
        assert "[MILP]" in log_text
        assert "[SEALED-COVER] Egress blocked (0 bytes)" in log_text
