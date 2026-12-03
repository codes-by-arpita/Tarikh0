from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class CamelModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True, alias_generator=to_camel)


class CaseInput(CamelModel):
    cnr: str
    court_id: str
    case_type: str
    stage: Literal["APPEARANCE", "BAIL", "CHARGE", "EVIDENCE", "FINAL_ARGS"]
    advocate_id: str
    urgency_tier: int = Field(ge=1, le=3)
    est_mins: int = Field(ge=1)
    needs_jail_vc: bool = False
    readiness_status: str = "READY"
    adjournments_used: int = 0


class SolveWavesRequest(CamelModel):
    docket_id: str
    schedule_date: str
    vc_booth_cap: int = 3
    wave_buffer: float = 1.10
    tier_weights: Dict[str, float] = Field(default_factory=lambda: {"1": 100.0, "2": 30.0, "3": 10.0})
    cases: List[CaseInput] = Field(default_factory=list)


class WaveSlotOut(CamelModel):
    slot_id: str
    cnr: str
    court_id: str
    wave_index: int
    wave_label: str
    advocate_id: str
    urgency_tier: int
    est_mins: int
    needs_jail_vc: bool
    notified_locked: bool
    status: str
    adjournments_used: int = 0
    judge_private_adjournment_prompt: Optional[str] = None


class SolveWavesResponse(CamelModel):
    docket_id: str
    schedule_date: str
    solve_time_ms: int
    clashes_before: float
    clashes_after: float
    blocks_before: int
    blocks_after: int
    wait_before_min: float
    wait_after_min: float
    effective_hearings_before: float
    effective_hearings_after: float
    vc_booth_cap: int
    pulled_standby_cnr: Optional[str] = None
    source_mode: str = "LIVE_ENGINE"
    waves: List[WaveSlotOut]
    overflow_cases: List[str] = Field(default_factory=list)


class ReoptimizeRequest(CamelModel):
    docket_id: str
    schedule_date: str = "2026-12-03"
    disruption_type: Literal["OVERRUN", "EARLY_FINISH", "HRMS_RESCHEDULE"]
    court_id: str
    delta_min: int
    affected_cnr: Optional[str] = None
    current_waves: List[WaveSlotOut] = Field(default_factory=list)
    standby_pool_cnrs: List[str] = Field(default_factory=list)
    vc_booth_cap: int = 3


class RedactRequest(CamelModel):
    text: str
    offence_flags: List[str] = Field(default_factory=list)
    language: str = "or"


class MaskedEntityOut(CamelModel):
    entity_type: str
    replacement_token: str


class RedactResponse(CamelModel):
    sealed_cover: bool
    egress_bytes: int
    egress_blocked: bool
    entities_masked_count: int
    masked_entities: List[MaskedEntityOut]
    redacted_text: str


class TranscribeRequest(CamelModel):
    audio_path: Optional[str] = None
    ocr_text: Optional[str] = None
    sealed_cover: bool
    language: Literal["or", "sat", "en"] = "or"


class AudioAnchorOut(CamelModel):
    start_sec: float
    end_sec: float
    speaker: str
    transcript_text: str
    audio_url: str


class GlyphWarningOut(CamelModel):
    token: str
    reason: str
    disclaimer: str


class TranscribeResponse(CamelModel):
    source_mode: str = "LIVE_ENGINE"
    egress_bytes: int
    audio_anchors: List[AudioAnchorOut]
    glyph_warnings: List[GlyphWarningOut]
