"""Vernacular Odia/English speech ASR and OCR glyph verification service."""

from __future__ import annotations

import os
import re
import unicodedata
from pathlib import Path
from typing import Any

import httpx
from dotenv import load_dotenv

from app.schemas import (
    AudioAnchor,
    SidecarAudioAnchorDto,
    SidecarGlyphWarningDto,
    SidecarTranscribeRequest,
    SidecarTranscribeResponse,
    TranscribeResponse,
)

_WORKSPACE_ROOT = Path(__file__).resolve().parents[3]
_LANGUAGE_ALIASES: dict[str, str] = {
    "or": "od-IN",
    "od": "od-IN",
    "sat": "sat-IN",
    "en": "en-IN",
}


def normalize_asr_language(language: str | None) -> str:
    """Normalize short ISO codes ('or', 'sat', 'en') to BCP-47 locale tags."""
    raw = (language or "").strip() or os.getenv("ASR_DEFAULT_LANGUAGE", "od-IN")
    return _LANGUAGE_ALIASES.get(raw.lower(), raw)

load_dotenv()

MANDATORY_DISCLAIMER = "Working Triage Aid Only - Not a Certified Translation"
DEFAULT_DISCLAIMER = MANDATORY_DISCLAIMER

SARVAM_STT_URL = "https://api.sarvam.ai/speech-to-text"
SARVAM_TRANSLATE_URL = "https://api.sarvam.ai/speech-to-text-translate"
ANCHOR_WINDOW_SEC = 5.0

# Odia Unicode block: U+0B00..U+0B7F
_ODIA_CHAR_RE = re.compile(r"[\u0B00-\u0B7F]")
_ODIA_RA_PHALA_RE = re.compile(r"[\u0B15-\u0B39\u0B5C\u0B5D\u0B5F]\u0B4D\u0B30")
_ODIA_REPHA_RE = re.compile(r"\u0B30\u0B4D[\u0B15-\u0B39\u0B5C\u0B5D\u0B5F]")
_ODIA_CONJUNCT_RE = re.compile(
    r"[\u0B15-\u0B39\u0B5C\u0B5D\u0B5F]\u0B4D[\u0B15-\u0B39\u0B5C\u0B5D\u0B5F]+"
)
_ODIA_CONFUSABLE_GROUPS: tuple[tuple[str, str, str], ...] = (
    (
        "ba_ra_wa_confusion",
        r"[\u0B2C\u0B30\u0B71]",
        "Visually similar Odia letters ବ (ba) / ର (ra) / ୱ (wa); verify character against source.",
    ),
    (
        "kha_dha_gha_confusion",
        r"[\u0B16\u0B27\u0B18]",
        "Visually similar Odia letters ଖ (kha) / ଧ (dha) / ଘ (gha); verify loop strokes.",
    ),
    (
        "ta_na_bha_confusion",
        r"[\u0B24\u0B28\u0B2D]",
        "Visually similar Odia letters ତ (ta) / ନ (na) / ଭ (bha); verify top arch.",
    ),
    (
        "sibilant_confusion",
        r"[\u0B36\u0B37\u0B38]",
        "Visually similar Odia sibilants ଶ / ଷ / ସ; verify spelling in names/places.",
    ),
    (
        "nukta_retroflex_confusion",
        r"[\u0B21\u0B22\u0B5C\u0B5D]",
        "Retroflex/nukta pair ଡ/ଡ଼ or ଢ/ଢ଼; OCR frequently drops subscript dot.",
    ),
    (
        "digit_zero_tha_confusion",
        r"[\u0B66\u0B20]",
        "Odia zero ୦ and consonant ଠ look nearly identical; verify numeric figures.",
    ),
)

_FACT_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "Claimant age",
        re.compile(r"(?i)(?:\bage\s*(?:is|:)?\s*\d+|\b\d+\s*[- ]?year[s]?[- ]?old|ବୟସ\s*[୦-୯\d]+)"),
    ),
    (
        "Claimant income",
        re.compile(r"(?i)(?:\bincome\b|\bearning|\bsalary\b|\brs\.?(?=\s*[\d,.])|\binr\b|ବାର୍ଷିକ\s+ଆୟ|\bଆୟ\b)"),
    ),
    (
        "Incident date",
        re.compile(r"(?i)(?:incident\s+date|occurred\s+on|\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b|ଘଟଣା\s+ତାରିଖ)"),
    ),
    (
        "Relief sought",
        re.compile(r"(?i)(?:relief\s+sought|\bmaintenance\b|\bbail\b|protection\s+order|legal\s+aid|ଭରଣପୋଷଣ|ସୁରକ୍ଷା)"),
    ),
)


def highlight_odia_glyph_confusions(text: str) -> dict[str, Any]:
    """Scan Odia Unicode text for ra-phala, conjuncts, and visually confusable glyph clusters."""
    if not text:
        return {
            "text": "",
            "normalized_nfc": "",
            "has_odia": False,
            "flagged_spans": [],
            "warnings": [],
            "flagged_count": 0,
            "disclaimer": MANDATORY_DISCLAIMER,
        }

    text = unicodedata.normalize("NFC", text)
    has_odia = bool(_ODIA_CHAR_RE.search(text))
    flagged_spans: list[dict[str, Any]] = []
    warnings: list[str] = []
    seen_warnings: set[str] = set()

    def _record_warning(msg: str) -> None:
        if msg not in seen_warnings:
            seen_warnings.add(msg)
            warnings.append(msg)

    for match in _ODIA_RA_PHALA_RE.finditer(text):
        flagged_spans.append(
            {
                "category": "ra_phala_cluster",
                "token": match.group(0),
                "start": match.start(),
                "end": match.end(),
                "reason": "Odia ra-phala (୍ର) conjunct often misread or dropped by OCR.",
            }
        )
        _record_warning(
            f"ra_phala_cluster at {match.start()}-{match.end()}: '{match.group(0)}' "
            "(verify ୍ର subscript stroke)."
        )

    for match in _ODIA_REPHA_RE.finditer(text):
        flagged_spans.append(
            {
                "category": "repha_cluster",
                "token": match.group(0),
                "start": match.start(),
                "end": match.end(),
                "reason": "Odia repha (ର୍) superscript often dropped in low-DPI scans.",
            }
        )
        _record_warning(
            f"repha_cluster at {match.start()}-{match.end()}: '{match.group(0)}' "
            "(verify superscript ର୍)."
        )

    ra_phala_ranges = {(s["start"], s["end"]) for s in flagged_spans}
    for match in _ODIA_CONJUNCT_RE.finditer(text):
        if (match.start(), match.end()) in ra_phala_ranges:
            continue
        flagged_spans.append(
            {
                "category": "odia_conjunct",
                "token": match.group(0),
                "start": match.start(),
                "end": match.end(),
                "reason": "Multi-consonant Odia conjunct (ଯୁକ୍ତାକ୍ଷର) prone to OCR ligature errors.",
            }
        )
        _record_warning(
            f"odia_conjunct at {match.start()}-{match.end()}: '{match.group(0)}'."
        )

    for category, pattern, reason in _ODIA_CONFUSABLE_GROUPS:
        matches = list(re.finditer(pattern, text))
        if matches:
            for m in matches:
                flagged_spans.append(
                    {
                        "category": category,
                        "token": m.group(0),
                        "start": m.start(),
                        "end": m.end(),
                        "reason": reason,
                    }
                )
            _record_warning(f"{category}: {reason}")

    flagged_spans.sort(key=lambda item: (item["start"], item["end"], item["category"]))
    return {
        "text": text,
        "normalized_nfc": text,
        "has_odia": has_odia,
        "flagged_spans": flagged_spans,
        "warnings": warnings,
        "flagged_count": len(flagged_spans),
        "disclaimer": MANDATORY_DISCLAIMER,
    }


def _extract_audio_anchors(
    transcript: str,
    diarized_entries: list[dict[str, Any]] | None = None,
) -> list[AudioAnchor]:
    """Map extracted legal-aid facts to 5-second [start_sec, end_sec] playback windows."""
    anchors: list[AudioAnchor] = []
    entries = diarized_entries or []

    for idx, (label, pattern) in enumerate(_FACT_PATTERNS):
        match = pattern.search(transcript)
        if not match:
            continue

        start_sec = float(idx * ANCHOR_WINDOW_SEC)
        matched_snippet = match.group(0)
        for entry in entries:
            seg_text = str(entry.get("transcript", ""))
            if seg_text and pattern.search(seg_text):
                raw_start = entry.get("start_time_seconds", entry.get("start_sec"))
                if raw_start is not None:
                    start_sec = max(0.0, float(raw_start))
                break

        # Extract concise surrounding phrase without exceeding sentence boundaries.
        ctx_start = max(0, match.start() - 20)
        ctx_end = min(len(transcript), match.end() + 45)
        snippet = transcript[ctx_start:ctx_end].strip() or matched_snippet
        anchors.append(
            AudioAnchor(
                fact=f"{label}: {snippet}",
                start_sec=round(start_sec, 2),
                end_sec=round(start_sec + ANCHOR_WINDOW_SEC, 2),
            )
        )

    if not anchors and transcript.strip():
        anchors.append(
            AudioAnchor(
                fact="Opening statement / intake summary",
                start_sec=0.0,
                end_sec=ANCHOR_WINDOW_SEC,
            )
        )
    return anchors


def _build_sandbox_fallback(
    filename: str,
    byte_count: int,
    language: str,
    reason_warning: str,
) -> TranscribeResponse:
    """Deterministic bilingual Odia/English legal-aid fallback when offline or unconfigured."""
    transcript = (
        f"[SANDBOX ADAPTER | {filename} ({byte_count} bytes)] "
        "ଆବେଦନକାରୀ ବୟସ ୬୪ ବର୍ଷ (Claimant age is 64 years, senior citizen). "
        "ବାର୍ଷିକ ଆୟ ୪୮,୦୦୦ ଟଙ୍କା (Annual income Rs. 48,000, eligible for DLSA free legal aid). "
        "ଘଟଣା ତାରିଖ 14/10/2026 (Incident date 14/10/2026 near ଗ୍ରାମ Pipili). "
        "ପ୍ରାର୍ଥନା: ଅନ୍ତରୀଣ ଭରଣପୋଷଣ ଏବଂ ସୁରକ୍ଷା ଆଦେଶ (Relief sought: interim maintenance and protection order; ପ୍ରମାଣପତ୍ର ଦାଖଲ)."
    )
    anchors = [
        AudioAnchor(
            fact="Claimant age: 64 years (senior citizen, Tier-2 priority)",
            start_sec=0.0,
            end_sec=5.0,
        ),
        AudioAnchor(
            fact="Claimant income: Annual income Rs. 48,000 (DLSA legal aid eligible)",
            start_sec=5.0,
            end_sec=10.0,
        ),
        AudioAnchor(
            fact="Incident date: 14/10/2026",
            start_sec=10.0,
            end_sec=15.0,
        ),
        AudioAnchor(
            fact="Relief sought: Interim maintenance and protection order",
            start_sec=15.0,
            end_sec=20.0,
        ),
    ]
    glyph_report = highlight_odia_glyph_confusions(transcript)
    warnings = [reason_warning, *glyph_report["warnings"]]
    return TranscribeResponse(
        transcript=transcript,
        language=language,
        audio_anchors=anchors,
        glyph_warnings=warnings,
        disclaimer=MANDATORY_DISCLAIMER,
    )


def _call_sarvam_stt(
    file_bytes: bytes,
    filename: str,
    language: str,
    api_key: str,
    http_client: httpx.Client | None = None,
) -> dict[str, Any]:
    """Send scrubbed audio to Sarvam AI speech-to-text with diarization and timestamps."""
    model = os.getenv("SARVAM_ASR_MODEL", "saarika:v2").strip() or "saarika:v2"
    if model not in {"saarika:v2", "saaras:v2"}:
        model = "saarika:v2"

    endpoint = SARVAM_TRANSLATE_URL if model == "saaras:v2" else SARVAM_STT_URL
    sarvam_lang = "en-IN" if language.lower() == "en" else language
    timeout_sec = float(os.getenv("ASR_TIMEOUT_SECONDS", "30"))

    content_type = "audio/wav" if filename.lower().endswith(".wav") else "application/octet-stream"
    files = {"file": (filename, file_bytes, content_type)}
    data: dict[str, str] = {
        "model": model,
        "with_timestamps": "true",
        "with_diarization": "true",
    }
    if model == "saarika:v2":
        data["language_code"] = sarvam_lang

    headers = {"api-subscription-key": api_key}

    if http_client is not None:
        resp = http_client.post(endpoint, headers=headers, files=files, data=data, timeout=timeout_sec)
        resp.raise_for_status()
        return dict(resp.json())

    with httpx.Client(timeout=timeout_sec) as client:
        resp = client.post(endpoint, headers=headers, files=files, data=data)
        resp.raise_for_status()
        return dict(resp.json())


def transcribe_odia_audio(
    file_bytes: bytes,
    filename: str,
    language: str = "od-IN",
    sealed_cover: bool = False,
    http_client: httpx.Client | None = None,
) -> TranscribeResponse:
    """Transcribe Odia/English legal-aid audio with fail-closed sealed-cover protection."""
    normalized_lang = normalize_asr_language(language)
    normalized_name = (filename or "").strip() or "audio.wav"
    byte_count = len(file_bytes)

    if sealed_cover:
        return TranscribeResponse(
            transcript=(
                "[LOCAL-ONLY PLACEHOLDER: External ASR call refused under sealed_cover policy "
                "(0 bytes egress). Perform manual local courtroom review.]"
            ),
            language=normalized_lang,
            audio_anchors=[],
            glyph_warnings=["sealed_cover_active: external ASR refused (0 bytes egress)"],
            disclaimer=MANDATORY_DISCLAIMER,
        )

    if byte_count == 0:
        return TranscribeResponse(
            transcript="",
            language=normalized_lang,
            audio_anchors=[],
            glyph_warnings=["empty_audio_payload"],
            disclaimer=MANDATORY_DISCLAIMER,
        )

    api_key = os.getenv("SARVAM_API_KEY", "").strip()
    if not api_key:
        return _build_sandbox_fallback(
            filename=normalized_name,
            byte_count=byte_count,
            language=normalized_lang,
            reason_warning="SANDBOX ADAPTER: SARVAM_API_KEY not configured; using offline mock.",
        )

    try:
        payload = _call_sarvam_stt(
            file_bytes=file_bytes,
            filename=normalized_name,
            language=normalized_lang,
            api_key=api_key,
            http_client=http_client,
        )
    except (httpx.HTTPError, ValueError) as exc:
        return _build_sandbox_fallback(
            filename=normalized_name,
            byte_count=byte_count,
            language=normalized_lang,
            reason_warning=f"SANDBOX ADAPTER: Sarvam ASR unreachable ({type(exc).__name__}); using offline mock.",
        )

    transcript = str(payload.get("transcript", "")).strip()
    diarized = payload.get("diarized_transcript") or {}
    entries = diarized.get("entries") if isinstance(diarized, dict) else None
    anchors = _extract_audio_anchors(transcript, diarized_entries=entries)
    glyph_report = highlight_odia_glyph_confusions(transcript)

    return TranscribeResponse(
        transcript=transcript,
        language=str(payload.get("language_code") or normalized_lang),
        audio_anchors=anchors,
        glyph_warnings=glyph_report["warnings"],
        disclaimer=MANDATORY_DISCLAIMER,
    )


def transcribe_sidecar_json(
    request: SidecarTranscribeRequest,
    http_client: httpx.Client | None = None,
) -> SidecarTranscribeResponse:
    """Java MlSidecarClient JSON adapter for POST /transcribe."""
    normalized_lang = normalize_asr_language(request.language)

    if request.sealedCover:
        return SidecarTranscribeResponse(
            audioAnchors=[],
            glyphWarnings=[
                SidecarGlyphWarningDto(
                    token="SEALED_COVER",
                    reason="External ASR refused under sealed_cover policy (0 bytes egress).",
                    disclaimer=MANDATORY_DISCLAIMER,
                )
            ],
            transcriptText=(
                "[LOCAL-ONLY PLACEHOLDER: External ASR refused under sealed_cover policy "
                "(0 bytes egress). Perform manual local courtroom review.]"
            ),
            sourceMode="LIVE_ENGINE",
        )

    audio_bytes = b""
    audio_name = "odia_pocso_sample_audio.wav"
    if request.audioPath:
        candidate = Path(request.audioPath)
        resolved = candidate if candidate.is_absolute() else (_WORKSPACE_ROOT / candidate)
        try:
            resolved_real = resolved.resolve()
            if resolved_real.is_file() and (
                resolved_real.is_relative_to(_WORKSPACE_ROOT.resolve())
            ):
                audio_bytes = resolved_real.read_bytes()
                audio_name = resolved_real.name
        except OSError:
            audio_bytes = b""

    if audio_bytes:
        asr_res = transcribe_odia_audio(
            file_bytes=audio_bytes,
            filename=audio_name,
            language=normalized_lang,
            sealed_cover=False,
            http_client=http_client,
        )
    else:
        asr_res = _build_sandbox_fallback(
            filename=audio_name,
            byte_count=0,
            language=normalized_lang,
            reason_warning="SANDBOX ADAPTER: No audio file provided; using cached legal-aid transcript.",
        )
    used_sandbox = (not audio_bytes) or ("SANDBOX ADAPTER" in asr_res.transcript)
    source_mode: Any = "SANDBOX_ADAPTER_v2026.12" if used_sandbox else "LIVE_ENGINE"

    anchors = [
        SidecarAudioAnchorDto(
            startSec=a.start_sec,
            endSec=a.end_sec,
            speaker="APPLICANT_1" if idx % 2 == 0 else "PLV_1",
            transcriptText=a.fact,
            audioUrl=f"/fixtures/{audio_name}#t={int(a.start_sec)},{int(a.end_sec)}",
        )
        for idx, a in enumerate(asr_res.audio_anchors)
    ]

    ocr_source = request.ocrText if request.ocrText is not None else asr_res.transcript
    glyph_report = highlight_odia_glyph_confusions(ocr_source)
    seen_glyphs: set[tuple[str, str]] = set()
    glyph_warnings: list[SidecarGlyphWarningDto] = []
    for span in glyph_report["flagged_spans"]:
        key = (str(span["token"]), str(span["reason"]))
        if key in seen_glyphs:
            continue
        seen_glyphs.add(key)
        glyph_warnings.append(
            SidecarGlyphWarningDto(
                token=key[0],
                reason=key[1],
                disclaimer=MANDATORY_DISCLAIMER,
            )
        )
        if len(glyph_warnings) >= 25:
            break

    return SidecarTranscribeResponse(
        audioAnchors=anchors,
        glyphWarnings=glyph_warnings,
        transcriptText=asr_res.transcript,
        sourceMode=source_mode,
    )


def transcribe_audio(
    audio_bytes: bytes,
    filename: str,
    language: str = "od-IN",
    sealed_cover: bool = False,
) -> TranscribeResponse:
    """Backward-compatible wrapper delegating to `transcribe_odia_audio`."""
    return transcribe_odia_audio(
        file_bytes=audio_bytes,
        filename=filename,
        language=language,
        sealed_cover=sealed_cover,
    )
