"""Custom Presidio PatternRecognizers and Verhoeff validation for Odisha legal intake."""

from __future__ import annotations

import re
from presidio_analyzer import Pattern, PatternRecognizer

# Standard Verhoeff tables for 12-digit Indian Aadhaar checksum validation.
_VERHOEFF_D: tuple[tuple[int, ...], ...] = (
    (0, 1, 2, 3, 4, 5, 6, 7, 8, 9),
    (1, 2, 3, 4, 0, 6, 7, 8, 9, 5),
    (2, 3, 4, 0, 1, 7, 8, 9, 5, 6),
    (3, 4, 0, 1, 2, 8, 9, 5, 6, 7),
    (4, 0, 1, 2, 3, 9, 5, 6, 7, 8),
    (5, 9, 8, 7, 6, 0, 4, 3, 2, 1),
    (6, 5, 9, 8, 7, 1, 0, 4, 3, 2),
    (7, 6, 5, 9, 8, 2, 1, 0, 4, 3),
    (8, 7, 6, 5, 9, 3, 2, 1, 0, 4),
    (9, 8, 7, 6, 5, 4, 3, 2, 1, 0),
)
_VERHOEFF_P: tuple[tuple[int, ...], ...] = (
    (0, 1, 2, 3, 4, 5, 6, 7, 8, 9),
    (1, 5, 7, 6, 2, 8, 3, 0, 9, 4),
    (5, 8, 0, 3, 7, 9, 6, 1, 4, 2),
    (8, 9, 1, 6, 0, 4, 3, 5, 2, 7),
    (9, 4, 5, 3, 1, 2, 6, 8, 7, 0),
    (4, 2, 8, 6, 5, 7, 3, 9, 0, 1),
    (2, 7, 9, 3, 8, 0, 6, 4, 1, 5),
    (7, 0, 4, 6, 9, 1, 3, 2, 5, 8),
)


def verhoeff_validate(candidate: str) -> bool:
    """Return True if `candidate` is a valid 12-digit Aadhaar passing Verhoeff checksum."""
    digits = re.sub(r"[\s-]", "", candidate or "")
    if len(digits) != 12 or not digits.isdigit() or digits[0] in {"0", "1"} or len(set(digits)) == 1:
        return False

    checksum = 0
    for idx, ch in enumerate(reversed(digits)):
        checksum = _VERHOEFF_D[checksum][_VERHOEFF_P[idx % 8][int(ch)]]
    return checksum == 0


class IndiaAadhaarRecognizer(PatternRecognizer):
    """Recognizer for Indian 12-digit / 4-4-4 Aadhaar numbers validated via Verhoeff."""

    def __init__(self) -> None:
        super().__init__(
            supported_entity="IN_AADHAAR",
            name="IndiaAadhaarRecognizer",
            patterns=[
                Pattern(
                    name="aadhaar_4_4_4_or_12",
                    regex=r"\b[2-9]\d{3}[ \t-]?\d{4}[ \t-]?\d{4}\b",
                    score=0.95,
                ),
            ],
        )

    def validate_result(self, pattern_text: str) -> bool:
        """Reject non-Aadhaar 12-digit numbers failing Verhoeff checksum verification."""
        return verhoeff_validate(pattern_text)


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
                    regex=r"(?<!\d)(?:\+91[ \t-]?|0)?[6-9]\d{4}[ \t-]?\d{5}\b",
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
    """Recognizer for Odisha RoR / land identifiers (Mouza, Khata, Plot in English & Odia)."""

    def __init__(self) -> None:
        super().__init__(
            supported_entity="ODISHA_LAND_ID",
            name="OdishaLandIdRecognizer",
            patterns=[
                Pattern(
                    name="odisha_mouza",
                    regex=(
                        r"(?i)\b(?:mouza|mauza|tahasil|block)[ \t]*[:\-]?[ \t]*"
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
                Pattern(
                    name="odisha_land_odia_script",
                    regex=(
                        r"(?:(?:ମୌଜା|ମୈଜା|ଖାତା(?:[ \t]*(?:ନଂ|ନମ୍ବର))?|ପ୍ଲଟ(?:[ \t]*(?:ନଂ|ନମ୍ବର))?|ତହସିଲ)"
                        r"[ \t]*[:\.\-]?[ \t]*[\u0B00-\u0B7FA-Za-z0-9][\u0B00-\u0B7FA-Za-z0-9 \t\/\.\-]{1,40}?"
                        r"(?=,|\.|;|।|\r|\n|$)|"
                        r"[\u0B00-\u0B7FA-Za-z0-9][\u0B00-\u0B7FA-Za-z0-9\.\-]{1,25}[ \t]+(?:ମୌଜା|ମୈଜା|ତହସିଲ))"
                    ),
                    score=0.88,
                ),
            ],
        )


class OdishaLocationCueRecognizer(PatternRecognizer):
    """Recognizer for indirect Odisha identifying cues (PS/Thana, village, school, shop)."""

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
                Pattern(
                    name="odia_location_institution_cue",
                    regex=(
                        r"(?:(?:ଗ୍ରାମ|ଥାନା|ଫାଣ୍ଡି|ବିଦ୍ୟାଳୟ|ଉଚ୍ଚ[ \t]+ବିଦ୍ୟାଳୟ|ହାଇସ୍କୁଲ|ଶିଶୁ[ \t]+ମନ୍ଦିର|ଅଙ୍ଗନୱାଡି)"
                        r"[ \t]*[:\-]?[ \t]*[\u0B00-\u0B7FA-Za-z0-9][\u0B00-\u0B7FA-Za-z0-9 \t\.\-]{1,45}?"
                        r"(?=,|\.|;|।|\r|\n|$)|"
                        r"[\u0B00-\u0B7FA-Za-z][\u0B00-\u0B7FA-Za-z0-9\.\-]{1,25}"
                        r"(?:[ \t]+[\u0B00-\u0B7FA-Za-z0-9\.\-]{1,25}){0,2}[ \t]+"
                        r"(?:ଗ୍ରାମ|ଥାନା|ଫାଣ୍ଡି|ବିଦ୍ୟାଳୟ|ଉଚ୍ଚ[ \t]+ବିଦ୍ୟାଳୟ|ହାଇସ୍କୁଲ|ଶିଶୁ[ \t]+ମନ୍ଦିର|ଅଙ୍ଗନୱାଡି))"
                    ),
                    score=0.87,
                ),
            ],
        )


class NipunKinshipRecognizer(PatternRecognizer):
    """Recognizer for kinship/guardian cues exposing survivor identity indirectly."""

    def __init__(self) -> None:
        super().__init__(
            supported_entity="NIPUN_INDIRECT_ID",
            name="NipunKinshipRecognizer",
            patterns=[
                Pattern(
                    name="english_kinship_phrase",
                    regex=(
                        r"(?i)\b(?:[dswc]/o|daughter[ \t]+of|son[ \t]+of|wife[ \t]+of)[ \t]*[:\-]?[ \t]*"
                        r"(?:(?:Late|Shri|Sri|Smt|Mr|Mrs|Ms|Dr)\.?[ \t]+)?"
                        r"(?-i:[A-Z][a-zA-Z]*\.?(?:[ \t]+[A-Z][a-zA-Z]*\.?){0,3})"
                    ),
                    score=0.90,
                ),
                Pattern(
                    name="odia_kinship_phrase",
                    regex=(
                        r"(?:ପିତା|ମାତା|ସ୍ଵାମୀ|ସ୍ୱାମୀ|ଅଭିଭାବକ)"
                        r"[ \t]*[:\-]?[ \t]*[\u0B00-\u0B7FA-Za-z][\u0B00-\u0B7FA-Za-z0-9 \t\.\-]{1,40}?"
                        r"(?=,|\.|;|।|\r|\n|$)"
                    ),
                    score=0.90,
                ),
            ],
        )


def get_all_odisha_recognizers() -> tuple[PatternRecognizer, ...]:
    """Instantiate all custom Odisha legal & PII recognizers."""
    return (
        IndiaAadhaarRecognizer(),
        IndiaPanRecognizer(),
        IndiaPhoneRecognizer(),
        CourtCnrRecognizer(),
        OdishaLandIdRecognizer(),
        OdishaLocationCueRecognizer(),
        NipunKinshipRecognizer(),
    )
