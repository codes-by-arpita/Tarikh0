"""Phase 4 tests for Odia thula/thila & dropped ra-phala checks, Santali ASR, and PLV routing."""

from __future__ import annotations

import httpx
import pytest

from app.privacy.egress_guard import SealedCoverEgressBlocked
from app.schemas import SidecarTranscribeRequest
from app.speech.asr_service import (
    MANDATORY_DISCLAIMER,
    _call_sarvam_stt,
    highlight_odia_glyph_confusions,
    transcribe_odia_audio,
    transcribe_sidecar_json,
)


class TestPhase4SpeechAndOcr:
    def test_nfc_normalization_thula_thila_and_dropped_ra_phala(self) -> None:
        # Contains NFD Odia vowel େ + ା -> ୋ (\u0B4B), ଥିଲା/ଥୁଲା swaps, and dropped ra-phala stems.
        nfd_sample = "କ\u0B47\u0B3E ଥିଲା ଥୁଲା ପମାଣ ଗାମ ପାଥନା"
        report = highlight_odia_glyph_confusions(nfd_sample)

        assert "\u0B4B" in report["normalized_nfc"]
        categories = {s["category"] for s in report["flagged_spans"]}
        assert "thula_thila_confusion" in categories
        assert "dropped_ra_phala_suspected" in categories
        assert all(s.get("disclaimer") == MANDATORY_DISCLAIMER for s in report["flagged_spans"])
        assert report["disclaimer"] == MANDATORY_DISCLAIMER

    def test_sarvam_saaras_v4_sat_in_prompt_and_sealed_guard(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setenv("SARVAM_ASR_MODEL", "saaras:v4")
        captured: dict[str, object] = {}

        def _handler(request: httpx.Request) -> httpx.Response:
            captured["url"] = str(request.url)
            captured["body"] = request.content.decode("utf-8", errors="ignore")
            return httpx.Response(
                200,
                json={"transcript": "BNS bail plea recorded.", "language_code": "sat-IN"},
            )

        client = httpx.Client(transport=httpx.MockTransport(_handler))

        # Fail-closed guard must raise before HTTP transport if sealed_cover=True reaches helper.
        with pytest.raises(SealedCoverEgressBlocked):
            _call_sarvam_stt(
                b"RIFF0000WAVE",
                "pocso.wav",
                "sat-IN",
                "dummy-key",
                http_client=client,
                sealed_cover=True,
            )

        payload = _call_sarvam_stt(
            b"RIFF0000WAVE",
            "santali.wav",
            "sat",
            "dummy-key",
            http_client=client,
            sealed_cover=False,
        )
        assert payload["language_code"] == "sat-IN"
        assert "sat-IN" in str(captured["body"])
        assert "Lok Adalat" in str(captured["body"])
        assert "Khordha" in str(captured["body"])

    def test_low_confidence_routes_to_plv_and_preserves_speaker_labels(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setenv("SARVAM_API_KEY", "dummy-key")

        def _low_conf(_: httpx.Request) -> httpx.Response:
            return httpx.Response(
                200,
                json={
                    "transcript": "Claimant age is 68 years. Annual income Rs. 24000.",
                    "language_code": "sat-IN",
                    "diarized_transcript": {
                        "entries": [
                            {
                                "speaker_id": "CLAIMANT_KUI",
                                "transcript": "Claimant age is 68 years.",
                                "start_time_seconds": 1.0,
                                "confidence": 0.52,
                            },
                            {
                                "speaker_id": "PLV_ASST",
                                "transcript": "Annual income Rs. 24000.",
                                "start_time_seconds": 8.0,
                                "confidence": 0.60,
                            },
                        ]
                    },
                },
            )

        client = httpx.Client(transport=httpx.MockTransport(_low_conf))
        res = transcribe_odia_audio(
            file_bytes=b"RIFF0000WAVE",
            filename="kui_intake.wav",
            language="sat-IN",
            sealed_cover=False,
            http_client=client,
        )
        assert res.confidence < 0.65
        assert res.fallback_to_plv is True
        assert res.audio_anchors[0].speaker == "CLAIMANT_KUI"
        assert res.audio_anchors[1].speaker == "PLV_ASST"
        assert len(res.segments) == 2

        # Sidecar JSON mode preserves actual diarized speaker when audio exists or fallback is used.
        json_res = transcribe_sidecar_json(
            SidecarTranscribeRequest(
                audioPath=None,
                ocrText="ଥିଲା ଥୁଲା ପମାଣ",
                sealedCover=False,
                language="sat",
            )
        )
        assert json_res.sourceMode == "SANDBOX_ADAPTER_v2026.12"
        assert any("ଥୁ" in w.token or "ଥି" in w.token or "ପମାଣ" in w.token for w in json_res.glyphWarnings)
