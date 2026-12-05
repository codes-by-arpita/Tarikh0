"""Strict Pydantic v2 schemas for the NyayaTaranga ML sidecar API."""

from datetime import date
from typing import Any, Literal, Optional

from pydantic import (
    AliasChoices,
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    StrictInt,
    StrictStr,
    field_validator,
    model_validator,
)


class StrictSchema(BaseModel):
    """Base schema forbidding unexpected extra fields."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class CaseInput(StrictSchema):
    """Input representation of a single court case for wave scheduling."""

    cnr: StrictStr = Field(..., min_length=1)
    court_id: StrictStr = Field(..., min_length=1)
    case_type: StrictStr = Field(..., min_length=1)
    stage: StrictStr = Field(..., min_length=1)
    advocate_id: StrictStr = Field(..., min_length=1)
    advocate_ids: Optional[list[StrictStr]] = None
    filing_year: StrictInt = Field(default_factory=lambda: date.today().year)
    adjournments_used: StrictInt = Field(default=0, ge=0)
    urgency_tier: StrictInt = Field(..., ge=1, le=4)
    est_minutes: StrictInt = Field(..., ge=1)
    needs_jail_vc: StrictBool
    readiness_status: Literal["READY", "UNREADY"]
    notified_locked: StrictBool = False
    notified_wave: Optional[StrictInt] = None
    status: Literal["SCHEDULED", "STANDBY", "HEARD", "ADJOURNED"]
    schedule_reason: Optional[StrictStr] = None


class SolveWavesRequest(StrictSchema):
    """Request payload for initial wave schedule optimization."""

    schedule_date: date
    tier_weights: dict[str | int, float]
    vc_booth_cap: StrictInt = Field(default=3, ge=1)
    cases: list[CaseInput]


class SolveWavesResponse(StrictSchema):
    """Response payload containing optimized wave assignments and metrics."""

    solve_time_ms: float = Field(..., ge=0.0)
    status: StrictInt = 0
    mip_gap: float = Field(default=0.0, ge=0.0)
    clashes_before: StrictInt = Field(..., ge=0)
    clashes_after: StrictInt = Field(..., ge=0)
    blocks_before: StrictInt = Field(..., ge=0)
    blocks_after: StrictInt = Field(..., ge=0)
    ready_count: StrictInt = Field(..., ge=0)
    passover_count: StrictInt = Field(..., ge=0)
    pulled_standby_cnr: Optional[StrictStr] = None
    baselines: Optional[dict[str, dict[str, Any]]] = None
    change_log: list[dict[str, Any]] = Field(default_factory=list)
    waves: list[dict[str, Any]]


class ReoptimizeRequest(StrictSchema):
    """Request payload for mid-day disruption re-optimization."""

    disruption_type: Literal["OVERRUN", "EARLY_FINISH", "HRMS_RESCHEDULE"]
    court_id: StrictStr = Field(..., min_length=1)
    delta_min: StrictInt
    current_wave_index: StrictInt = Field(..., ge=0)
    affected_cnr: Optional[StrictStr] = None
    standby_cnrs: list[StrictStr]
    locked_cnrs: list[StrictStr] = Field(default_factory=list)
    current_schedule: list[dict[str, Any]]


class RedactRequest(StrictSchema):
    """Request payload for PII redaction via the Nipun privacy proxy."""

    text: StrictStr
    case_category: Optional[StrictStr] = None


class RedactResponse(StrictSchema):
    """Response payload containing redacted text and masking metadata."""

    redacted_text: StrictStr
    sealed_cover: StrictBool
    egress_blocked: StrictBool = False
    route: StrictStr = "STANDARD"
    entities_masked_count: StrictInt = Field(..., ge=0)
    egress_bytes: StrictInt = Field(..., ge=0)
    masked_entities: list[dict[str, Any]]


class AudioAnchor(StrictSchema):
    """Time-aligned factual anchor extracted from courtroom audio."""

    fact: StrictStr = Field(..., min_length=1)
    start_sec: float = Field(..., ge=0.0)
    end_sec: float = Field(..., ge=0.0)
    speaker: StrictStr = "SPEAKER_0"

    @model_validator(mode="after")
    def validate_time_range(self) -> "AudioAnchor":
        if self.end_sec < self.start_sec:
            raise ValueError("end_sec must be greater than or equal to start_sec")
        return self


class TranscribeResponse(StrictSchema):
    """Response payload for ASR transcription and verification metadata."""

    transcript: StrictStr
    language: StrictStr = Field(..., min_length=1)
    audio_anchors: list[AudioAnchor]
    segments: list[dict[str, Any]] = Field(default_factory=list)
    confidence: float = Field(default=0.85, ge=0.0, le=1.0)
    fallback_to_plv: StrictBool = False
    glyph_warnings: list[StrictStr]
    disclaimer: StrictStr


class SidecarCaseInput(StrictSchema):
    """Java CaseRecordDto wire model matching /contracts/sidecar_internal.schema.json."""

    cnr: StrictStr = Field(..., min_length=1)
    courtId: StrictStr = Field(..., min_length=1)
    caseType: StrictStr = Field(..., min_length=1)
    stage: StrictStr = Field(..., min_length=1)
    advocateId: StrictStr = Field(..., min_length=1)
    urgencyTier: StrictInt = Field(..., ge=1, le=4)
    estMins: StrictInt = Field(..., ge=0)
    needsJailVc: StrictBool
    readinessStatus: StrictStr = Field(..., min_length=1)
    summonsSource: Optional[StrictStr] = None
    passoverReason: Optional[StrictStr] = None
    adjournmentsUsed: StrictInt = Field(default=0, ge=0)
    advocateIds: Optional[list[StrictStr]] = None
    filingYear: Optional[StrictInt] = None
    partyFlags: list[StrictStr] = Field(default_factory=list)
    notifiedLocked: StrictBool = False
    notifiedWave: Optional[StrictInt] = None

    def to_solver_case(self) -> CaseInput:
        """Convert Java CaseRecordDto into internal MILP CaseInput."""
        return CaseInput(
            cnr=self.cnr,
            court_id=self.courtId,
            case_type=self.caseType,
            stage=self.stage,
            advocate_id=self.advocateId,
            advocate_ids=list(self.advocateIds) if self.advocateIds is not None else None,
            filing_year=self.filingYear if self.filingYear is not None else date.today().year,
            adjournments_used=self.adjournmentsUsed,
            urgency_tier=min(4, max(1, self.urgencyTier)),
            est_minutes=max(1, self.estMins),
            needs_jail_vc=self.needsJailVc,
            readiness_status=(
                "READY"
                if self.readinessStatus.upper() in {"READY", "IVR_CONFIRMED"}
                else "UNREADY"
            ),
            notified_locked=self.notifiedLocked,
            notified_wave=self.notifiedWave,
            status="SCHEDULED",
        )


class SidecarWaveSlotDto(StrictSchema):
    """Flat WaveSlotDto wire model shared with Spring Boot WaveScheduleService."""

    slotId: Optional[StrictStr] = None
    cnr: StrictStr = Field(..., min_length=1)
    courtId: StrictStr = Field(..., min_length=1)
    waveIndex: StrictInt = Field(..., ge=0, le=5)
    waveLabel: Optional[StrictStr] = None
    advocateId: StrictStr = Field(..., min_length=1)
    urgencyTier: StrictInt = Field(..., ge=1, le=4)
    estMins: StrictInt = Field(..., ge=0)
    needsJailVc: StrictBool = False
    notifiedLocked: StrictBool = False
    status: StrictStr = "SCHEDULED"
    adjournmentsUsed: StrictInt = Field(default=0, ge=0)
    judgePrivateAdjournmentPrompt: Optional[StrictStr] = None
    scheduleReason: Optional[StrictStr] = None
    advocateIds: Optional[list[StrictStr]] = None
    filingYear: Optional[StrictInt] = None
    stage: Optional[StrictStr] = None


class SidecarSolveRequest(StrictSchema):
    """Java SidecarSolveRequest matching /contracts/sidecar_internal.schema.json."""

    docketId: StrictStr = Field(..., min_length=1)
    scheduleDate: StrictStr = Field(..., min_length=1)
    vcBoothCap: StrictInt = Field(default=3, ge=1)
    waveBuffer: float = Field(default=1.1, gt=0.0)
    tierWeights: dict[str, float] = Field(default_factory=dict)
    cases: list[SidecarCaseInput] = Field(default_factory=list)

    @field_validator("tierWeights", mode="before")
    @classmethod
    def _none_to_empty_dict(cls, v: Any) -> Any:
        return {} if v is None else v

    @field_validator("cases", mode="before")
    @classmethod
    def _none_to_empty_list(cls, v: Any) -> Any:
        return [] if v is None else v


class SidecarReoptimizeRequest(StrictSchema):
    """Java SidecarReoptimizeRequest matching /contracts/sidecar_internal.schema.json."""

    docketId: StrictStr = Field(..., min_length=1)
    disruptionType: Literal["OVERRUN", "EARLY_FINISH", "HRMS_RESCHEDULE"]
    courtId: StrictStr = Field(..., min_length=1)
    deltaMin: StrictInt
    affectedCnr: Optional[StrictStr] = None
    currentWaves: list[SidecarWaveSlotDto] = Field(default_factory=list)
    standbyPoolCnrs: list[StrictStr] = Field(default_factory=list)
    vcBoothCap: StrictInt = Field(default=3, ge=1)

    @field_validator("currentWaves", "standbyPoolCnrs", mode="before")
    @classmethod
    def _none_to_empty_list(cls, v: Any) -> Any:
        return [] if v is None else v


class SidecarSolveResponse(StrictSchema):
    """Java SidecarSolveResponse returned to MlSidecarClient."""

    solveTimeMs: StrictInt = Field(..., ge=0)
    clashesBefore: float = Field(..., ge=0.0)
    clashesAfter: float = Field(..., ge=0.0)
    blocksBefore: StrictInt = Field(..., ge=0)
    blocksAfter: StrictInt = Field(..., ge=0)
    waitBeforeMin: float = Field(..., ge=0.0)
    waitAfterMin: float = Field(..., ge=0.0)
    effectiveHearingsBefore: float = Field(..., ge=0.0)
    effectiveHearingsAfter: float = Field(..., ge=0.0)
    pulledStandbyCnr: Optional[StrictStr] = None
    sourceMode: Literal["LIVE_ENGINE", "SANDBOX_ADAPTER_v2026.12"] = "LIVE_ENGINE"
    baselines: Optional[dict[str, dict[str, Any]]] = None
    waves: list[SidecarWaveSlotDto] = Field(default_factory=list)
    overflowCases: list[StrictStr] = Field(default_factory=list)


class SidecarRedactRequest(StrictSchema):
    """Java SidecarRedactRequest matching /contracts/sidecar_internal.schema.json."""

    text: StrictStr
    offenceFlags: list[StrictStr] = Field(default_factory=list)
    language: StrictStr = "or"

    @field_validator("offenceFlags", mode="before")
    @classmethod
    def _none_flags_to_empty(cls, v: Any) -> Any:
        return [] if v is None else v

    @field_validator("language", mode="before")
    @classmethod
    def _none_lang_to_default(cls, v: Any) -> Any:
        return "or" if v is None else v


class SidecarMaskedEntityDto(StrictSchema):
    """Structured entity mask summary containing no raw PII."""

    entityType: StrictStr
    replacementToken: StrictStr


class SidecarRedactResponse(StrictSchema):
    """Java SidecarRedactResponse returned to MlSidecarClient."""

    sealedCover: StrictBool
    egressBytes: StrictInt = Field(..., ge=0)
    egressBlocked: StrictBool
    entitiesMaskedCount: StrictInt = Field(..., ge=0)
    maskedEntities: list[SidecarMaskedEntityDto] = Field(default_factory=list)
    redactedSummary: StrictStr


class SidecarTranscribeRequest(StrictSchema):
    """Java SidecarTranscribeRequest matching /contracts/sidecar_internal.schema.json."""

    audioPath: Optional[StrictStr] = None
    ocrText: Optional[StrictStr] = None
    sealedCover: StrictBool
    language: Literal["or", "sat", "en", "od-IN", "sat-IN", "en-IN"] = "or"


class SidecarAudioAnchorDto(StrictSchema):
    """Java AudioAnchorDto matching /contracts/triage_result.schema.json."""

    startSec: float = Field(..., ge=0.0)
    endSec: float = Field(..., ge=0.0)
    speaker: StrictStr
    transcriptText: StrictStr
    audioUrl: StrictStr


class SidecarGlyphWarningDto(StrictSchema):
    """Java GlyphWarningDto matching /contracts/triage_result.schema.json."""

    token: StrictStr
    reason: StrictStr
    disclaimer: StrictStr


class SidecarTranscribeResponse(StrictSchema):
    """Java SidecarTranscribeResponse returned to MlSidecarClient."""

    audioAnchors: list[SidecarAudioAnchorDto] = Field(default_factory=list)
    glyphWarnings: list[SidecarGlyphWarningDto] = Field(default_factory=list)
    transcriptText: StrictStr
    sourceMode: Literal["LIVE_ENGINE", "SANDBOX_ADAPTER_v2026.12"]


class OcrCheckRequest(StrictSchema):
    """Request payload for Odia OCR glyph confusion verification."""

    ocr_text: StrictStr = Field(
        ...,
        validation_alias=AliasChoices("ocr_text", "ocrText"),
    )


class OcrCheckResponse(StrictSchema):
    """Response payload for Odia OCR glyph confusion verification."""

    text: StrictStr
    normalized_nfc: StrictStr
    has_odia: StrictBool
    flagged_spans: list[dict[str, Any]]
    warnings: list[StrictStr]
    flagged_count: StrictInt = Field(..., ge=0)
    flaggedCount: StrictInt = Field(..., ge=0)
    disclaimer: StrictStr
