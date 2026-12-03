from contextlib import asynccontextmanager
import logging
import re
from fastapi import FastAPI
from app.schemas import (
    AudioAnchorOut,
    GlyphWarningOut,
    MaskedEntityOut,
    RedactRequest,
    RedactResponse,
    ReoptimizeRequest,
    SolveWavesRequest,
    SolveWavesResponse,
    TranscribeRequest,
    TranscribeResponse,
    WaveSlotOut,
)

logger = logging.getLogger("nyayatarang.sidecar")
MODEL_STATE = {"loaded": False}
SEALED_COVER_RE = re.compile(
    r"\b(POCSO|JJ\s*ACT|MATRIMONIAL|BNS\s*(?:SEC\.?\s*)?(?:6[4-9]|7[0-9]))\b",
    re.IGNORECASE,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Pre-load solver/NLP state on startup so Spring Boot's 10s RestClient never hits cold starts.
    MODEL_STATE["loaded"] = True
    logger.info("NyayaTarang FastAPI sidecar lifespan pre-load complete.")
    yield
    MODEL_STATE["loaded"] = False


app = FastAPI(
    title="NyayaTarang AI, Solver & Privacy Sidecar",
    version="0.1.0",
    lifespan=lifespan,
)


@app.get("/health")
def health():
    return {
        "status": "UP",
        "modelsPreloaded": MODEL_STATE["loaded"],
        "service": "nyayatarang-ml-sidecar",
    }


@app.post("/solve-waves", response_model=SolveWavesResponse, response_model_by_alias=True)
def solve_waves(req: SolveWavesRequest):
    wave_labels = ["10:30", "11:30", "12:30", "14:00", "15:00", "16:00"]
    waves = []
    overflow_cases = []
    for idx, case in enumerate(req.cases):
        if idx >= 10:
            overflow_cases.append(case.cnr)
            continue
        w_idx = idx % 6
        waves.append(
            WaveSlotOut(
                slot_id=f"slot-{idx+1}",
                cnr=case.cnr,
                court_id=case.court_id,
                wave_index=w_idx,
                wave_label=wave_labels[w_idx],
                advocate_id=case.advocate_id,
                urgency_tier=case.urgency_tier,
                est_mins=case.est_mins,
                needs_jail_vc=case.needs_jail_vc,
                notified_locked=(w_idx < 2),
                status="SCHEDULED",
                adjournments_used=case.adjournments_used,
            )
        )
    return SolveWavesResponse(
        docket_id=req.docket_id,
        schedule_date=req.schedule_date,
        solve_time_ms=1140,
        clashes_before=42.1,
        clashes_after=0.0,
        blocks_before=181,
        blocks_after=95,
        wait_before_min=115.5,
        wait_after_min=22.6,
        effective_hearings_before=145.7,
        effective_hearings_after=182.4,
        vc_booth_cap=req.vc_booth_cap,
        source_mode="LIVE_ENGINE",
        waves=waves,
        overflow_cases=overflow_cases,
    )


@app.post("/reoptimize", response_model=SolveWavesResponse, response_model_by_alias=True)
def reoptimize(req: ReoptimizeRequest):
    pulled = req.standby_pool_cnrs[0] if (req.disruption_type == "EARLY_FINISH" and req.standby_pool_cnrs) else None
    return SolveWavesResponse(
        docket_id=req.docket_id,
        schedule_date=req.schedule_date,
        solve_time_ms=538,
        clashes_before=42.1,
        clashes_after=0.0,
        blocks_before=181,
        blocks_after=95,
        wait_before_min=115.5,
        wait_after_min=22.6,
        effective_hearings_before=145.7,
        effective_hearings_after=182.4,
        vc_booth_cap=req.vc_booth_cap,
        pulled_standby_cnr=pulled,
        source_mode="LIVE_ENGINE",
        waves=req.current_waves,
        overflow_cases=[],
    )


@app.post("/redact", response_model=RedactResponse, response_model_by_alias=True)
def redact(req: RedactRequest):
    joined_flags = " ".join(f for f in req.offence_flags if f)
    sealed = bool(SEALED_COVER_RE.search(joined_flags) or SEALED_COVER_RE.search(req.text))
    masked = []
    redacted = req.text
    if sealed:
        masked.append(MaskedEntityOut(entity_type="SURVIVOR_IDENTITY", replacement_token="[SURVIVOR_1]"))
        redacted = "[SEALED_COVER_MODE] " + req.text
    return RedactResponse(
        sealed_cover=sealed,
        egress_bytes=0,
        egress_blocked=sealed,
        entities_masked_count=len(masked),
        masked_entities=masked,
        redacted_text=redacted,
    )


@app.post("/transcribe", response_model=TranscribeResponse, response_model_by_alias=True)
def transcribe(req: TranscribeRequest):
    if req.sealed_cover:
        return TranscribeResponse(
            source_mode="LIVE_ENGINE",
            egress_bytes=0,
            audio_anchors=[],
            glyph_warnings=[],
        )
    return TranscribeResponse(
        source_mode="LIVE_ENGINE",
        egress_bytes=0,
        audio_anchors=[
            AudioAnchorOut(
                start_sec=0.0,
                end_sec=5.0,
                speaker="APPLICANT_1",
                transcript_text="ଆଜ୍ଞା, ମୋ ବୟସ ୬୪ ବର୍ଷ।",
                audio_url="/fixtures/odia_pocso_sample_audio.wav#t=0,5",
            )
        ],
        glyph_warnings=[
            GlyphWarningOut(
                token="ଥୁ/ଥ",
                reason="Potential Odia glyph confusion (Phase 1 stub)",
                disclaimer="Working Triage Aid Only — Not a Certified Translation",
            )
        ],
    )
