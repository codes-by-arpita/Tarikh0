"""Strict Pydantic v2 schemas for the NyayaTaranga ML sidecar API."""

from datetime import date
from typing import Any, Literal, Optional

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    StrictInt,
    StrictStr,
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
    urgency_tier: StrictInt = Field(..., ge=1, le=3)
    est_minutes: StrictInt = Field(..., ge=1)
    needs_jail_vc: StrictBool
    readiness_status: Literal["READY", "UNREADY"]
    notified_locked: StrictBool = False
    status: Literal["SCHEDULED", "STANDBY", "HEARD", "ADJOURNED"]


class SolveWavesRequest(StrictSchema):
    """Request payload for initial wave schedule optimization."""

    schedule_date: date
    tier_weights: dict[str | int, float]
    vc_booth_cap: StrictInt = Field(default=3, ge=1)
    cases: list[CaseInput]


class SolveWavesResponse(StrictSchema):
    """Response payload containing optimized wave assignments and metrics."""

    solve_time_ms: float = Field(..., ge=0.0)
    clashes_before: StrictInt = Field(..., ge=0)
    clashes_after: StrictInt = Field(..., ge=0)
    blocks_before: StrictInt = Field(..., ge=0)
    blocks_after: StrictInt = Field(..., ge=0)
    ready_count: StrictInt = Field(..., ge=0)
    passover_count: StrictInt = Field(..., ge=0)
    waves: list[dict[str, Any]]


class ReoptimizeRequest(StrictSchema):
    """Request payload for mid-day disruption re-optimization."""

    disruption_type: Literal["OVERRUN", "EARLY_FINISH", "HRMS_RESCHEDULE"]
    court_id: StrictStr = Field(..., min_length=1)
    delta_min: StrictInt
    current_wave_index: StrictInt = Field(..., ge=0)
    standby_cnrs: list[StrictStr]
    current_schedule: list[dict[str, Any]]


class RedactRequest(StrictSchema):
    """Request payload for PII redaction via the Nipun privacy proxy."""

    text: StrictStr
    case_category: Optional[StrictStr] = None


class RedactResponse(StrictSchema):
    """Response payload containing redacted text and masking metadata."""

    redacted_text: StrictStr
    sealed_cover: StrictBool
    entities_masked_count: StrictInt = Field(..., ge=0)
    egress_bytes: StrictInt = Field(..., ge=0)
    masked_entities: list[dict[str, Any]]


class AudioAnchor(StrictSchema):
    """Time-aligned factual anchor extracted from courtroom audio."""

    fact: StrictStr = Field(..., min_length=1)
    start_sec: float = Field(..., ge=0.0)
    end_sec: float = Field(..., ge=0.0)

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
    glyph_warnings: list[StrictStr]
    disclaimer: StrictStr
