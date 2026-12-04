"""Nipun 100% local, fail-closed privacy proxy for Odisha legal intake."""

from __future__ import annotations

import os
import re
import socket
import threading
from contextlib import contextmanager
from functools import lru_cache
from typing import Any, Iterator

from presidio_analyzer import AnalyzerEngine, Pattern, PatternRecognizer, RecognizerResult
from presidio_analyzer.nlp_engine import NlpEngineProvider
from presidio_anonymizer import AnonymizerEngine
from presidio_anonymizer.entities import OperatorConfig

from app.schemas import (
    RedactResponse,
    SidecarMaskedEntityDto,
    SidecarRedactRequest,
    SidecarRedactResponse,
)

DEFAULT_SEALED_CATEGORIES = frozenset(
    {"POCSO", "JUVENILE", "JJ ACT", "SEXUAL_OFFENCE", "SEXUAL_ASSAULT", "RAPE", "MATRIMONIAL", "DOMESTIC_VIOLENCE"}
)
MIN_ENTITY_SCORE = 0.35

# Explicit Indian-context entity list to avoid UK/US false positives (e.g. UK_NHS on 10-digit phones).
SEALED_ENTITIES: tuple[str, ...] = (
    "PERSON",
    "IN_AADHAAR",
    "IN_PAN",
    "COURT_CNR",
    "PHONE_NUMBER",
    "EMAIL_ADDRESS",
    "ODISHA_LAND_ID",
    "ODISHA_LOCATION_CUE",
    "LOCATION",
    "ORGANIZATION",
    "NRP",
)

STANDARD_PII_ENTITIES: tuple[str, ...] = (
    "PERSON",
    "IN_AADHAAR",
    "IN_PAN",
    "COURT_CNR",
    "PHONE_NUMBER",
    "EMAIL_ADDRESS",
    "ODISHA_LAND_ID",
)

STATUTORY_TRIGGER_PATTERN = re.compile(
    r"(?i)\b(?:"
    r"pocso|"
    r"jj\s*act|juvenile\s+justice|"
    r"b\.?n\.?s\.?\s*(?:sec(?:tion)?\.?\s*)?(?:6[4-9]|7[0-9]|8[56])(?:\s*[-–to]+\s*(?:6[4-9]|7[0-9]))?|"
    r"(?:sec(?:tion)?\.?\s*)(?:6[4-9]|7[0-9])\s*(?:of\s+)?b\.?n\.?s\.?|"
    r"i\.?p\.?c\.?\s*(?:sec(?:tion)?\.?\s*)?(?:376[a-z]?|354[a-z]?)|"
    r"(?:376[a-z]?|354[a-z]?)\s*(?:of\s+)?i\.?p\.?c\.?|"
    r"rape|sexual\s+assault|sexual\s+offen[cs]e|molestation|"
    r"minor\s+victim|child\s+victim|"
    r"matrimonial|domestic\s+violence|dowry|498\s*-?\s*a|dv\s*act"
    r")\b"
)

SURVIVOR_CONTEXT_PATTERN = re.compile(
    r"(?i)\b(?:victim|survivor|minor|child|prosecutrix|girl|aggrieved\s+woman|complainant|p\.?\s*w\.?\s*1)\b"
)

# Legal/statute terms that spaCy en_core_web_sm can misclassify as PERSON/ORGANIZATION.
LEGAL_NON_PII_TERMS: frozenset[str] = frozenset(
    {
        "bns",
        "bns sec",
        "bns section",
        "pocso",
        "jj act",
        "ipc",
        "crpc",
        "bnss",
        "dv act",
        "cnr",
        "aadhaar",
        "pan",
    }
)


class IndiaAadhaarRecognizer(PatternRecognizer):
    """Recognizer for Indian 12-digit / 4-4-4 Aadhaar numbers."""

    def __init__(self) -> None:
        super().__init__(
            supported_entity="IN_AADHAAR",
            name="IndiaAadhaarRecognizer",
            patterns=[
                Pattern(
                    name="aadhaar_4_4_4_or_12",
                    regex=r"\b[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}\b",
                    score=0.9,
                ),
            ],
        )


class IndiaPanRecognizer(PatternRecognizer):
    """Recognizer for Indian Permanent Account Number (5 letters + 4 digits + 1 letter)."""

    def __init__(self) -> None:
        super().__init__(
            supported_entity="IN_PAN",
            name="IndiaPanRecognizer",
            patterns=[
                Pattern(
                    name="pan_card",
                    regex=r"\b[A-Z]{5}[0-9]{4}[A-Z]\b",
                    score=0.92,
                ),
            ],
        )


class IndiaPhoneRecognizer(PatternRecognizer):
    """Recognizer for Indian mobile and landline numbers."""

    def __init__(self) -> None:
        super().__init__(
            supported_entity="PHONE_NUMBER",
            name="IndiaPhoneRecognizer",
            patterns=[
                Pattern(
                    name="indian_mobile",
                    regex=r"(?<!\d)(?:\+91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}\b",
                    score=0.92,
                ),
            ],
        )


class CourtCnrRecognizer(PatternRecognizer):
    """Recognizer for 16-char Indian eCourts CNR identifiers (e.g. ODXX010012342026)."""

    def __init__(self) -> None:
        super().__init__(
            supported_entity="COURT_CNR",
            name="CourtCnrRecognizer",
            patterns=[
                Pattern(
                    name="indian_cnr_16_char",
                    regex=r"\b[A-Z]{4}\d{2}-?\d{6}-?\d{4}\b",
                    score=0.93,
                ),
            ],
        )


class OdishaLandIdRecognizer(PatternRecognizer):
    """Recognizer for Odisha RoR / land identifiers (Mouza, Khata No, Plot No)."""

    def __init__(self) -> None:
        super().__init__(
            supported_entity="ODISHA_LAND_ID",
            name="OdishaLandIdRecognizer",
            patterns=[
                Pattern(
                    name="odisha_mouza",
                    regex=(
                        r"(?i)\b(?:mouza|mauza)[ \t]*[:\-]?[ \t]*"
                        r"[A-Za-z][A-Za-z0-9 \t\-]{1,40}?"
                        r"(?=,|\.|;|\r|\n|\bkhata\b|\bplot\b|\bps\b|\bthana\b|$)"
                    ),
                    score=0.88,
                ),
                Pattern(
                    name="odisha_khata_no",
                    regex=r"(?i)\bkhata(?:[ \t]+(?:no\.?|number|#))?[ \t]*[:\-]?[ \t]*[A-Za-z0-9\/\-]{1,20}\b",
                    score=0.88,
                ),
                Pattern(
                    name="odisha_plot_no",
                    regex=(
                        r"(?i)\b(?:(?:sabik|hal|chaka)[ \t]+)?plot(?:[ \t]+(?:no\.?|number|#))?[ \t]*"
                        r"[:\-]?[ \t]*[A-Za-z0-9\/\-]{1,20}(?:\([A-Za-z0-9]+\))?"
                    ),
                    score=0.88,
                ),
            ],
        )


class OdishaLocationCueRecognizer(PatternRecognizer):
    """Recognizer for indirect Odisha identifying cues (PS/Thana, village/gram, school, shop)."""

    def __init__(self) -> None:
        super().__init__(
            supported_entity="ODISHA_LOCATION_CUE",
            name="OdishaLocationCueRecognizer",
            patterns=[
                Pattern(
                    name="police_station_prefix",
                    regex=(
                        r"(?i)\b(?:police[ \t]+station|p\.?[ \t]*s\.?|thana|phandi|outpost)[ \t]*[:\-]?[ \t]*"
                        r"[A-Za-z][A-Za-z0-9 \t\.\-]{1,40}?"
                        r"(?=,|\.|;|\r|\n|\bdist|\bdistrict|\bvillage|\bgram|\bpost|\bpin\b|$)"
                    ),
                    score=0.86,
                ),
                Pattern(
                    name="police_station_suffix",
                    regex=(
                        r"\b(?-i:[A-Z][a-zA-Z]+(?:[ \t]+[A-Z][a-zA-Z]+){0,2})[ \t]+"
                        r"(?:P\.?[ \t]*S\.?|Police[ \t]+Station|Thana|Phandi)\b"
                    ),
                    score=0.86,
                ),
                Pattern(
                    name="village_or_gram",
                    regex=(
                        r"(?i)\b(?:village|vill\.?|gram|grama|gaan|gaon|sahi|pada|basti|bastee)[ \t]*[:\-]?[ \t]*"
                        r"[A-Za-z][A-Za-z0-9 \t\-]{1,35}?"
                        r"(?=,|\.|;|\r|\n|\bps\b|\bp\.?s\.?\b|\bthana\b|\bphandi\b|\bdist|\bpost|\bblock\b|$)"
                    ),
                    score=0.86,
                ),
                Pattern(
                    name="school_cue",
                    regex=(
                        r"(?i)\b(?:(?-i:[A-Z][A-Za-z0-9\.\-]+(?:[ \t]+[A-Z][A-Za-z0-9\.\-]+){0,3})[ \t]+"
                        r"(?:high[ \t]+school|public[ \t]+school|primary[ \t]+school|"
                        r"upper[ \t]+primary[ \t]+school|govt\.?[ \t]+school|ashram[ \t]+school|residential[ \t]+school|"
                        r"shishu[ \t]+mandir|school|vidyalaya|bidyalaya|pathashala|anganwadi|madrasa)|"
                        r"(?:shishu[ \t]+mandir|school|vidyalaya|bidyalaya|pathashala|anganwadi|madrasa)"
                        r"[ \t]*[:\-]?[ \t]*[A-Za-z0-9 \t\-]{2,35})"
                    ),
                    score=0.85,
                ),
                Pattern(
                    name="parents_shop_cue",
                    regex=(
                        r"(?i)\b(?:(?:father|mother|parent|parents|uncle|brother|bapa|maa)'?s[ \t]+|"
                        r"(?:bapanka|maanka|pitaanka)[ \t]+)?"
                        r"(?:kirana|pan|paan|tea|cha|chaa|sweet|tailor|grocery|medical|cycle|mobile|ration)?[ \t]*"
                        r"(?:shop|dokan|dukan|stall|store)\b"
                        r"(?:[ \t]+(?:at|near|opposite|beside|in|pakha)[ \t]+[A-Za-z0-9 \t\-]{2,35})?"
                    ),
                    score=0.85,
                ),
            ],
        )


def _get_sealed_categories() -> frozenset[str]:
    raw = os.getenv("SEALED_COVER_CATEGORIES", "")
    if not raw.strip():
        return DEFAULT_SEALED_CATEGORIES
    return frozenset(item.strip().upper() for item in raw.split(",") if item.strip())


def _is_sealed_cover(text: str, case_category: str | None) -> bool:
    sealed_categories = _get_sealed_categories()
    category_norm = (case_category or "").strip().upper()
    if category_norm:
        if category_norm in sealed_categories or bool(STATUTORY_TRIGGER_PATTERN.search(category_norm)):
            return True
    return bool(STATUTORY_TRIGGER_PATTERN.search(text))


_BLOCKED_THREADS: set[int] = set()
_BLOCK_LOCK = threading.Lock()
_ORIG_CONNECT = socket.socket.connect
_ORIG_CONNECT_EX = socket.socket.connect_ex


def _guarded_connect(self: socket.socket, *args: Any, **kwargs: Any) -> Any:
    if threading.get_ident() in _BLOCKED_THREADS:
        raise RuntimeError("Outbound network egress hard-blocked under sealed_cover policy")
    return _ORIG_CONNECT(self, *args, **kwargs)


def _guarded_connect_ex(self: socket.socket, *args: Any, **kwargs: Any) -> Any:
    if threading.get_ident() in _BLOCKED_THREADS:
        raise RuntimeError("Outbound network egress hard-blocked under sealed_cover policy")
    return _ORIG_CONNECT_EX(self, *args, **kwargs)


@contextmanager
def _block_outbound_network() -> Iterator[None]:
    """Thread-scoped fail-closed guard blocking outbound sockets during sealed-cover processing."""
    tid = threading.get_ident()
    with _BLOCK_LOCK:
        if not _BLOCKED_THREADS:
            socket.socket.connect = _guarded_connect  # type: ignore[method-assign]
            socket.socket.connect_ex = _guarded_connect_ex  # type: ignore[method-assign]
        _BLOCKED_THREADS.add(tid)
    try:
        yield
    finally:
        with _BLOCK_LOCK:
            _BLOCKED_THREADS.discard(tid)
            if not _BLOCKED_THREADS:
                socket.socket.connect = _ORIG_CONNECT  # type: ignore[method-assign]
                socket.socket.connect_ex = _ORIG_CONNECT_EX  # type: ignore[method-assign]


@lru_cache(maxsize=1)
def get_presidio_engines() -> tuple[AnalyzerEngine, AnonymizerEngine]:
    """Lazily initialize and cache the 100% local Presidio analyzer and anonymizer engines."""
    spacy_model = os.getenv("SPACY_MODEL", "en_core_web_sm")
    provider = NlpEngineProvider(
        nlp_configuration={
            "nlp_engine_name": "spacy",
            "models": [{"lang_code": "en", "model_name": spacy_model}],
        }
    )
    nlp_engine = provider.create_engine()
    analyzer = AnalyzerEngine(nlp_engine=nlp_engine, supported_languages=["en"])
    for recognizer in (
        IndiaAadhaarRecognizer(),
        IndiaPanRecognizer(),
        IndiaPhoneRecognizer(),
        CourtCnrRecognizer(),
        OdishaLandIdRecognizer(),
        OdishaLocationCueRecognizer(),
    ):
        analyzer.registry.add_recognizer(recognizer)
    anonymizer = AnonymizerEngine()
    return analyzer, anonymizer


def _resolve_non_overlapping(
    text: str, results: list[RecognizerResult]
) -> list[RecognizerResult]:
    """Filter legal-label false positives and resolve overlaps by higher score then longer span."""
    person_cue_prefix = re.compile(
        r"(?i)\b(?:minor\s+victim|victim|survivor|minor|child|prosecutrix|accused|witness)\s*[:\-]?\s*$"
    )
    filtered: list[RecognizerResult] = []
    for r in results:
        span_text = text[r.start : r.end].strip(" :.-")
        if r.entity_type in {"PERSON", "ORGANIZATION"} and span_text.lower() in LEGAL_NON_PII_TERMS:
            continue
        if r.entity_type in {"ORGANIZATION", "LOCATION"}:
            left = text[max(0, r.start - 30) : r.start]
            if person_cue_prefix.search(left):
                r = RecognizerResult(
                    entity_type="PERSON",
                    start=r.start,
                    end=r.end,
                    score=r.score,
                    analysis_explanation=r.analysis_explanation,
                    recognition_metadata=r.recognition_metadata,
                )
        filtered.append(r)
    ordered = sorted(
        filtered,
        key=lambda r: (-float(r.score), -(r.end - r.start), r.start),
    )
    kept: list[RecognizerResult] = []
    for cand in ordered:
        overlaps = any(not (cand.end <= k.start or cand.start >= k.end) for k in kept)
        if not overlaps:
            kept.append(cand)
    return sorted(kept, key=lambda r: (r.start, r.end))


def _apply_sealed_cover_redaction(
    text: str,
    resolved: list[RecognizerResult],
    anonymizer: AnonymizerEngine,
) -> tuple[str, list[dict[str, Any]]]:
    """Replace person names with indexed [SURVIVOR_i]/[PERSON_i] and scrub all other identifiers."""
    person_counter = 0
    person_tokens: dict[str, str] = {}

    for res in resolved:
        if res.entity_type == "PERSON":
            raw_name = text[res.start : res.end].strip().lower()
            if raw_name in person_tokens:
                token = person_tokens[raw_name]
            else:
                person_counter += 1
                left_ctx = text[max(0, res.start - 55) : res.start]
                role = (
                    "SURVIVOR"
                    if SURVIVOR_CONTEXT_PATTERN.search(f"{left_ctx} {raw_name}")
                    else "PERSON"
                )
                token = f"[{role}_{person_counter}]"
                person_tokens[raw_name] = token

    def _replace_person(raw_value: str) -> str:
        return person_tokens.get(raw_value.strip().lower(), "[PERSON]")

    operators: dict[str, OperatorConfig] = {
        entity_type: OperatorConfig("replace", {"new_value": f"[{entity_type}]"})
        for entity_type in SEALED_ENTITIES
        if entity_type != "PERSON"
    }
    operators["PERSON"] = OperatorConfig("custom", {"lambda": _replace_person})
    operators["DEFAULT"] = OperatorConfig("replace", {"new_value": "[REDACTED]"})

    anonymized = anonymizer.anonymize(
        text=text,
        analyzer_results=resolved,
        operators=operators,
    )
    score_by_type: dict[str, float] = {}
    for res in resolved:
        score_by_type[res.entity_type] = max(
            score_by_type.get(res.entity_type, 0.0), float(res.score)
        )

    masked_entities: list[dict[str, Any]] = [
        {
            "entity_type": item.entity_type,
            "replacement_token": item.text or f"[{item.entity_type}]",
            "start": item.start,
            "end": item.end,
            "score": round(score_by_type.get(item.entity_type, 1.0), 4),
        }
        for item in sorted(anonymized.items, key=lambda entry: (entry.start, entry.end))
    ]
    return anonymized.text, masked_entities


def redact_intake(text: str, case_category: str | None = None) -> RedactResponse:
    """Run local fail-closed PII redaction and sealed-cover protection for legal intake."""
    sealed_cover = _is_sealed_cover(text, case_category)

    if not text:
        return RedactResponse(
            redacted_text="",
            sealed_cover=sealed_cover,
            entities_masked_count=0,
            egress_bytes=0,
            masked_entities=[],
        )

    try:
        analyzer, anonymizer = get_presidio_engines()
        target_entities = list(SEALED_ENTITIES if sealed_cover else STANDARD_PII_ENTITIES)

        if sealed_cover:
            with _block_outbound_network():
                raw_results = analyzer.analyze(
                    text=text,
                    language="en",
                    entities=target_entities,
                    score_threshold=MIN_ENTITY_SCORE,
                )
                resolved = _resolve_non_overlapping(text, raw_results)
                redacted_text, masked_entities = _apply_sealed_cover_redaction(
                    text=text,
                    resolved=resolved,
                    anonymizer=anonymizer,
                )
                return RedactResponse(
                    redacted_text=redacted_text,
                    sealed_cover=True,
                    entities_masked_count=len(masked_entities),
                    egress_bytes=0,
                    masked_entities=masked_entities,
                )

        raw_results = analyzer.analyze(
            text=text,
            language="en",
            entities=target_entities,
            score_threshold=MIN_ENTITY_SCORE,
        )
        resolved = _resolve_non_overlapping(text, raw_results)
        operators = {
            entity_type: OperatorConfig("replace", {"new_value": f"[{entity_type}]"})
            for entity_type in STANDARD_PII_ENTITIES
        }
        operators["DEFAULT"] = OperatorConfig("replace", {"new_value": "[REDACTED]"})
        anonymized = anonymizer.anonymize(
            text=text,
            analyzer_results=resolved,
            operators=operators,
        )

        score_by_type: dict[str, float] = {}
        for res in resolved:
            score_by_type[res.entity_type] = max(
                score_by_type.get(res.entity_type, 0.0), float(res.score)
            )

        masked_entities = [
            {
                "entity_type": item.entity_type,
                "replacement_token": item.text or f"[{item.entity_type}]",
                "start": item.start,
                "end": item.end,
                "score": round(score_by_type.get(item.entity_type, 1.0), 4),
            }
            for item in sorted(anonymized.items, key=lambda entry: (entry.start, entry.end))
        ]
        redacted_text = anonymized.text
        return RedactResponse(
            redacted_text=redacted_text,
            sealed_cover=False,
            entities_masked_count=len(masked_entities),
            egress_bytes=len(redacted_text.encode("utf-8")),
            masked_entities=masked_entities,
        )
    except Exception:
        # Fail-closed guarantee: never expose unredacted text or allow egress if NLP/Presidio errors.
        return RedactResponse(
            redacted_text="[SEALED_LOCAL_FAIL_CLOSED_REDACTION_ERROR]",
            sealed_cover=True,
            entities_masked_count=0,
            egress_bytes=0,
            masked_entities=[
                {
                    "entity_type": "FAIL_CLOSED_GUARD",
                    "replacement_token": "[SEALED_LOCAL_FAIL_CLOSED_REDACTION_ERROR]",
                    "start": 0,
                    "end": 0,
                    "score": 1.0,
                }
            ],
        )


def redact_sidecar(request: SidecarRedactRequest) -> SidecarRedactResponse:
    """Java MlSidecarClient adapter mapping RedactResponse to SidecarRedactResponse."""
    category = ", ".join(request.offenceFlags) if request.offenceFlags else None
    result = redact_intake(text=request.text, case_category=category)
    masked_dtos = [
        SidecarMaskedEntityDto(
            entityType=str(item.get("entity_type", "REDACTED")),
            replacementToken=str(
                item.get("replacement_token") or f"[{item.get('entity_type', 'REDACTED')}]"
            ),
        )
        for item in result.masked_entities
    ]
    return SidecarRedactResponse(
        sealedCover=result.sealed_cover,
        egressBytes=0 if result.sealed_cover else result.egress_bytes,
        egressBlocked=bool(result.sealed_cover),
        entitiesMaskedCount=result.entities_masked_count,
        maskedEntities=masked_dtos,
        redactedSummary=result.redacted_text,
    )
