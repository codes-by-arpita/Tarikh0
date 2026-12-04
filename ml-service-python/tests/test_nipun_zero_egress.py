"""Phase 3 tests for Verhoeff Aadhaar validation, Odia kinship cues, and FailClosedEgressGuard."""

from __future__ import annotations

import httpx
import pytest

from app.main import _get_ram_usage_mb, app
from app.privacy.egress_guard import FailClosedEgressGuard, SealedCoverEgressBlocked
from app.privacy.nipun_proxy import get_presidio_engines, redact_intake
from app.privacy.odisha_recognizers import verhoeff_validate


class TestNipunPhase3ZeroEgress:
    def test_verhoeff_aadhaar_validation_rejects_random_12_digit_numbers(self) -> None:
        assert verhoeff_validate("234567890124") is True
        assert verhoeff_validate("345678901238") is True
        assert verhoeff_validate("234567890123") is False
        assert verhoeff_validate("123456789012") is False
        assert verhoeff_validate("999999999999") is False

        # Valid Verhoeff Aadhaar is masked; invalid random 12-digit number is ignored.
        text = "Reference ref 2345 6789 0123 and valid Aadhaar 2345 6789 0124."
        res = redact_intake(text, case_category="CIVIL")
        assert "2345 6789 0124" not in res.redacted_text
        assert "2345 6789 0123" in res.redacted_text
        assert any(e["entity_type"] == "IN_AADHAAR" for e in res.masked_entities)

    def test_kinship_and_odia_script_cues_scrubbed_under_sealed_cover(self) -> None:
        intake = (
            "IPC 376 FIR note: Minor victim D/o Ramesh Mohanty, S/o Late Bipin Nayak, "
            "ଗ୍ରାମ ପିପିଲି, ଥାନା ପିପିଲି, ମୌଜା ଚନ୍ଦକା, ଖାତା ନଂ ୪୫, "
            "ପିତା ରମେଶ ମହାନ୍ତି, ବିଦ୍ୟାଳୟ ସରସ୍ଵତୀ ଶିଶୁ ମନ୍ଦିର, ଅଙ୍ଗନୱାଡି କେନ୍ଦ୍ର।"
        )
        res = redact_intake(intake)
        assert res.sealed_cover is True
        assert res.egress_blocked is True
        assert res.egress_bytes == 0
        assert "Ramesh Mohanty" not in res.redacted_text
        assert "Bipin Nayak" not in res.redacted_text
        assert "ପିପିଲି" not in res.redacted_text
        assert "ଚନ୍ଦକା" not in res.redacted_text
        entity_types = {e["entity_type"] for e in res.masked_entities}
        assert "NIPUN_INDIRECT_ID" in entity_types
        assert "ODISHA_LOCATION_CUE" in entity_types

    def test_ipc_354_and_bns_72_activate_sealed_cover(self) -> None:
        for text in (
            "FIR registered under Sec 354 IPC.",
            "Offence punishable under BNS 72.",
        ):
            res = redact_intake(text)
            assert res.sealed_cover is True
            assert res.egress_blocked is True
            assert res.egress_bytes == 0

    def test_fail_closed_egress_guard_blocks_before_socket_creation(self) -> None:
        called = False

        def _handler(_: httpx.Request) -> httpx.Response:
            nonlocal called
            called = True
            return httpx.Response(200, json={"ok": True})

        client = httpx.Client(transport=httpx.MockTransport(_handler))
        guard = FailClosedEgressGuard(client=client)

        with pytest.raises(SealedCoverEgressBlocked, match="0 bytes"):
            guard.post("https://api.example.com/stt", json={"a": 1}, sealed_cover=True)

        assert called is False
        assert guard.outbound_bytes == 0

        resp = guard.post("https://api.example.com/stt", json={"a": 1}, sealed_cover=False)
        assert resp.status_code == 200
        assert called is True
        assert guard.outbound_bytes > 0

    @pytest.mark.anyio
    async def test_lifespan_prewarms_presidio_within_400mb_ram(self) -> None:
        get_presidio_engines.cache_clear()
        assert get_presidio_engines.cache_info().currsize == 0

        async with app.router.lifespan_context(app):
            assert get_presidio_engines.cache_info().currsize == 1
            assert _get_ram_usage_mb() < 400.0

    def test_odia_suffix_word_order_multiline_kinship_and_reentrant_socket_lock(self) -> None:
        import socket
        from app.privacy.egress_guard import _block_outbound_network

        # 1. Nested socket blocks must remain active until outer block exits.
        with _block_outbound_network():
            with _block_outbound_network():
                pass
            s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            try:
                with pytest.raises(RuntimeError, match="hard-blocked"):
                    s.connect(("1.1.1.1", 443))
            finally:
                s.close()

        # 2. <Name> <Cue> Odia word order and Shri/initials kinship must mask cleanly across lines.
        note = (
            "POCSO note: D/o Shri R. K. Das\n"
            "ପିପିଲି ଥାନା, ଚନ୍ଦକା ମୌଜା, ସରସ୍ଵତୀ ଶିଶୁ ମନ୍ଦିର।\n"
            "Witness safe line."
        )
        res = redact_intake(note)
        assert res.sealed_cover is True
        assert res.egress_bytes == 0
        assert "R. K. Das" not in res.redacted_text
        assert "ପିପିଲି" not in res.redacted_text
        assert "ଚନ୍ଦକା" not in res.redacted_text
        assert "ସରସ୍ଵତୀ" not in res.redacted_text
        assert "Witness safe line." in res.redacted_text

    @pytest.fixture
    def anyio_backend(self) -> str:
        return "asyncio"
