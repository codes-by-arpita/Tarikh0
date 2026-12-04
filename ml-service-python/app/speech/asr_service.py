"""Vernacular Odia/English speech ASR and OCR glyph verification service."""

from __future__ import annotations

import os
import re
import unicodedata
from pathlib import Path
from typing import Any

import httpx
from dotenv import load_dotenv

from app.privacy.egress_guard import FailClosedEgressGuard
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

SARVAM_STT_URL = "https://api.sarvam.ai/speech-to-text"
SARVAM_TRANSLATE_URL = "https://api.sarvam.ai/speech-to-text-translate"
SUPPORTED_SARVAM_MODELS: frozenset[str] = frozenset(
    {"saarika:v2", "saaras:v2", "saaras:v3", "saaras:v4"}
)
ODISHA_LEGAL_PROMPT = (
    "BNS, BNSS, Lok Adalat, Khordha, Cuttack, khata, mouza, FIR, bail"
)
ANCHOR_WINDOW_SEC = 5.0
PLV_CONFIDENCE_THRESHOLD = 0.65

# High-frequency Odisha legal stems prone to dropped subscript ra-phala (◌୍ର) in low-DPI OCR.
_DROPPED_RA_PHALA_FORMS: dict[str, str] = {
    "ପମାଣ": "ପ୍ରମାଣ (dropped ra-phala ୍ର)",
    "ଗାମ": "ଗ୍ରାମ (dropped ra-phala ୍ର)",
    "ପାଥନା": "ପ୍ରାର୍ଥନା (dropped ra-phala ୍ର)",
    "ଆଶୟ": "ଆଶ୍ରୟ (dropped ra-phala ୍ର)",
    "ପତିବାଦ": "ପ୍ରତିବାଦ (dropped ra-phala ୍ର)",
    "ପକାଶ": "ପ୍ରକାଶ (dropped ra-phala ୍ର)",
}

# Odia Unicode block: U+0B00..U+0B7F
_ODIA_CHAR_RE = re.compile(r"[\u0B00-\u0B7F]")
_ODIA_RA_PHALA_RE = re.compile(r"[\u0B15-\u0B39\u0B5C\u0B5D\u0B5F]\u0B4D\u0B30")
_ODIA_REPHA_RE = re.compile(r"\u0B30\u0B4D[\u0B15-\u0B39\u0B5C\u0B5D\u0B5F]")
_ODIA_CONJUNCT_RE = re.compile(
    r"[\u0B15-\u0B39\u0B5C\u0B5D\u0B5F]\u0B4D[\u0B15-\u0B39\u0B5C\u0B5D\u0B5F]+"
)
_ODIA_THULA_THILA_RE = re.compile(r"\u0B25[\u0B3F\u0B41\u0B43]")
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
        r"\u0B21\u0B3C?|\u0B22\u0B3C?|[\u0B5C\u0B5D]",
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

    def _add_span(category: str, token: str, start: int, end: int, reason: str) -> None:
        flagged_spans.append(
            {
                "category": category,
                "token": token,
                "start": start,
                "end": end,
                "reason": reason,
                "disclaimer": MANDATORY_DISCLAIMER,
            }
        )

    for match in _ODIA_RA_PHALA_RE.finditer(text):
        _add_span(
            "ra_phala_cluster",
            match.group(0),
            match.start(),
            match.end(),
            "Odia ra-phala (୍ର) conjunct often misread or dropped by OCR.",
        )
        _record_warning(
            f"ra_phala_cluster at {match.start()}-{match.end()}: '{match.group(0)}' "
            "(verify ୍ର subscript stroke)."
        )

    for match in _ODIA_REPHA_RE.finditer(text):
        _add_span(
            "repha_cluster",
            match.group(0),
            match.start(),
            match.end(),
            "Odia repha (ର୍) superscript often dropped in low-DPI scans.",
        )
        _record_warning(
            f"repha_cluster at {match.start()}-{match.end()}: '{match.group(0)}' "
            "(verify superscript ର୍)."
        )

    ra_phala_ranges = {(s["start"], s["end"]) for s in flagged_spans}
    for match in _ODIA_CONJUNCT_RE.finditer(text):
        if (match.start(), match.end()) in ra_phala_ranges:
            continue
        _add_span(
            "odia_conjunct",
            match.group(0),
            match.start(),
            match.end(),
            "Multi-consonant Odia conjunct (ଯୁକ୍ତାକ୍ଷର) prone to OCR ligature errors.",
        )
        _record_warning(
            f"odia_conjunct at {match.start()}-{match.end()}: '{match.group(0)}'."
        )

    for match in _ODIA_THULA_THILA_RE.finditer(text):
        _add_span(
            "thula_thila_confusion",
            match.group(0),
            match.start(),
            match.end(),
            "High-confusion Odia ଥୁ/ଥି/ଥୃ vowel-mark cluster (e.g., ଥିଲା vs ଥୁଲା); verify scan.",
        )
        _record_warning(
            f"thula_thila_confusion at {match.start()}-{match.end()}: '{match.group(0)}'."
        )

    for bad_stem, expected_form in _DROPPED_RA_PHALA_FORMS.items():
        for match in re.finditer(re.escape(bad_stem), text):
            reason = f"Suspected dropped ra-phala: '{bad_stem}' -> verify against {expected_form}."
            _add_span("dropped_ra_phala_suspected", bad_stem, match.start(), match.end(), reason)
            _record_warning(reason)

    for category, pattern, reason in _ODIA_CONFUSABLE_GROUPS:
        matches = list(re.finditer(pattern, text))
        if matches:
            for m in matches:
                _add_span(category, m.group(0), m.start(), m.end(), reason)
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
        speaker = "APPLICANT_1" if idx % 2 == 0 else "PLV_1"
        matched_snippet = match.group(0)
        for entry in entries:
            seg_text = str(entry.get("transcript", ""))
            if seg_text and pattern.search(seg_text):
                raw_start = entry.get("start_time_seconds", entry.get("start_sec"))
                if raw_start is not None:
                    start_sec = max(0.0, float(raw_start))
                raw_speaker = entry.get("speaker_id", entry.get("speaker"))
                if raw_speaker:
                    speaker = str(raw_speaker)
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
                speaker=speaker,
            )
        )

    if not anchors and transcript.strip():
        anchors.append(
            AudioAnchor(
                fact="Opening statement / intake summary",
                start_sec=0.0,
                end_sec=ANCHOR_WINDOW_SEC,
                speaker="APPLICANT_1",
            )
        )
    return anchors


def _compute_mean_confidence(
    payload: dict[str, Any],
    entries: list[dict[str, Any]] | None,
) -> float:
    """Extract mean ASR confidence from Sarvam response or diarized segments."""
    if payload.get("confidence") is not None:
        return round(min(1.0, max(0.0, float(payload["confidence"]))), 3)
    scores = [
        float(e["confidence"])
        for e in (entries or [])
        if e.get("confidence") is not None
    ]
    if scores:
        return round(min(1.0, max(0.0, sum(scores) / len(scores))), 3)
    return 0.85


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
    confidence = 0.58 if language == "sat-IN" else 0.85
    fallback_to_plv = confidence < PLV_CONFIDENCE_THRESHOLD
    segments = [
        {
            "speaker": a.speaker,
            "start_sec": a.start_sec,
            "end_sec": a.end_sec,
            "transcript": a.fact,
        }
        for a in anchors
    ]
    glyph_report = highlight_odia_glyph_confusions(transcript)
    warnings = [reason_warning, *glyph_report["warnings"]]
    return TranscribeResponse(
        transcript=transcript,
        language=language,
        audio_anchors=anchors,
        segments=segments,
        confidence=confidence,
        fallback_to_plv=fallback_to_plv,
        glyph_warnings=warnings,
        disclaimer=MANDATORY_DISCLAIMER,
    )


def _call_sarvam_stt(
    file_bytes: bytes,
    filename: str,
    language: str,
    api_key: str,
    http_client: httpx.Client | None = None,
    sealed_cover: bool = False,
) -> dict[str, Any]:
    """Send scrubbed audio to Sarvam AI speech-to-text with diarization and legal prompting."""
    model = os.getenv("SARVAM_ASR_MODEL", "saarika:v2").strip() or "saarika:v2"
    if model not in SUPPORTED_SARVAM_MODELS:
        model = "saarika:v2"

    endpoint = SARVAM_TRANSLATE_URL if model == "saaras:v2" else SARVAM_STT_URL
    sarvam_lang = normalize_asr_language(language)
    timeout_sec = float(os.getenv("ASR_TIMEOUT_SECONDS", "30"))

    content_type = "audio/wav" if filename.lower().endswith(".wav") else "application/octet-stream"
    files = {"file": (filename, file_bytes, content_type)}
    data: dict[str, str] = {
        "model": model,
        "with_timestamps": "true",
        "with_diarization": "true",
        "prompt": ODISHA_LEGAL_PROMPT,
    }
    if model != "saaras:v2":
        data["language_code"] = sarvam_lang

    headers = {"api-subscription-key": api_key}
    guard = FailClosedEgressGuard(client=http_client)
    resp = guard.post(
        endpoint,
        sealed_cover=sealed_cover,
        timeout=timeout_sec,
        headers=headers,
        files=files,
        data=data,
    )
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
            segments=[],
            confidence=0.0,
            fallback_to_plv=True,
            glyph_warnings=["sealed_cover_active: external ASR refused (0 bytes egress)"],
            disclaimer=MANDATORY_DISCLAIMER,
        )

    if byte_count == 0:
        return TranscribeResponse(
            transcript="",
            language=normalized_lang,
            audio_anchors=[],
            segments=[],
            confidence=0.0,
            fallback_to_plv=True,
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
            sealed_cover=sealed_cover,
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
    segments = [
        {
            "speaker": str(e.get("speaker_id", e.get("speaker", "SPEAKER_0"))),
            "start_sec": float(
                e["start_time_seconds"]
                if e.get("start_time_seconds") is not None
                else (e["start_sec"] if e.get("start_sec") is not None else 0.0)
            ),
            "end_sec": float(
                e["end_time_seconds"]
                if e.get("end_time_seconds") is not None
                else (e["end_sec"] if e.get("end_sec") is not None else 0.0)
            ),
            "transcript": str(e.get("transcript", "")),
        }
        for e in (entries or [])
        if isinstance(e, dict)
    ]
    confidence = _compute_mean_confidence(payload, entries)
    fallback_to_plv = confidence < PLV_CONFIDENCE_THRESHOLD
    glyph_report = highlight_odia_glyph_confusions(transcript)

    return TranscribeResponse(
        transcript=transcript,
        language=str(payload.get("language_code") or normalized_lang),
        audio_anchors=anchors,
        segments=segments,
        confidence=confidence,
        fallback_to_plv=fallback_to_plv,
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
        raw_audio_path = request.audioPath.strip()
        candidate = Path(raw_audio_path)
        if candidate.is_absolute() and candidate.drive:
            resolved = candidate
        else:
            resolved = _WORKSPACE_ROOT / raw_audio_path.lstrip("/\\")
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
            speaker=a.speaker,
            transcriptText=a.fact,
            audioUrl=f"/fixtures/{audio_name}#t={int(a.start_sec)},{int(a.end_sec)}",
        )
        for a in asr_res.audio_anchors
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
