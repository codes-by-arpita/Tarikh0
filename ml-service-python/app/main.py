"""FastAPI application entrypoint for the NyayaTaranga Python ML sidecar."""

from __future__ import annotations

import ctypes
import logging
import os
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ValidationError
from starlette.datastructures import UploadFile

if __package__ in (None, ""):
    _project_root = str(Path(__file__).resolve().parents[1])
    if _project_root not in sys.path:
        sys.path.insert(0, _project_root)

from app.privacy.nipun_proxy import get_presidio_engines, redact_intake, redact_sidecar
from app.schemas import (
    OcrCheckRequest,
    OcrCheckResponse,
    RedactRequest,
    ReoptimizeRequest,
    SidecarRedactRequest,
    SidecarReoptimizeRequest,
    SidecarSolveRequest,
    SidecarTranscribeRequest,
    SolveWavesRequest,
)
from app.solver.wave_milp import (
    reoptimize_sidecar,
    reoptimize_waves,
    solve_waves,
    solve_waves_sidecar,
)
from app.speech.asr_service import (
    highlight_odia_glyph_confusions,
    transcribe_odia_audio,
    transcribe_sidecar_json,
)

load_dotenv()
if not logging.getLogger().handlers:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
    )


def _get_ram_usage_mb() -> float:
    """Return current process resident memory usage (RSS/Working Set) in MiB."""
    if sys.platform == "win32":
        from ctypes import wintypes

        class _ProcessMemoryCounters(ctypes.Structure):
            _fields_ = [
                ("cb", wintypes.DWORD),
                ("PageFaultCount", wintypes.DWORD),
                ("PeakWorkingSetSize", ctypes.c_size_t),
                ("WorkingSetSize", ctypes.c_size_t),
                ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                ("PagefileUsage", ctypes.c_size_t),
                ("PeakPagefileUsage", ctypes.c_size_t),
            ]

        counters = _ProcessMemoryCounters()
        counters.cb = ctypes.sizeof(counters)
        get_current_process = ctypes.windll.kernel32.GetCurrentProcess
        get_current_process.restype = wintypes.HANDLE
        get_process_memory_info = ctypes.windll.kernel32.K32GetProcessMemoryInfo
        get_process_memory_info.argtypes = [
            wintypes.HANDLE,
            ctypes.POINTER(_ProcessMemoryCounters),
            wintypes.DWORD,
        ]
        get_process_memory_info.restype = wintypes.BOOL

        handle = get_current_process()
        if get_process_memory_info(handle, ctypes.byref(counters), counters.cb):
            return round(counters.WorkingSetSize / (1024 * 1024), 2)
        return 0.0

    import resource

    rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    divisor = 1024 * 1024 if sys.platform == "darwin" else 1024
    return round(rss / divisor, 2)


@asynccontextmanager
async def _lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Pre-warm local Presidio and spaCy models once during ASGI/server startup."""
    await run_in_threadpool(get_presidio_engines)
    yield


app = FastAPI(
    title="NyayaTaranga ML Sidecar",
    version="0.1.0",
    description="Wave scheduling MILP solver, Nipun privacy proxy, and courtroom ASR service.",
    lifespan=_lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:8080",
        "http://localhost:5173",
        "http://127.0.0.1:8080",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _validate_model_or_422(model_cls: type[BaseModel], payload: Any) -> Any:
    """Validate raw JSON dictionary into a Pydantic model, raising HTTP 422 on mismatch."""
    try:
        return model_cls.model_validate(payload)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=exc.errors()) from exc


async def _read_json_dict(request: Request) -> dict[str, Any]:
    """Parse an incoming JSON object body or raise HTTP 422."""
    try:
        raw = await request.json()
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Invalid JSON body: {exc}") from exc
    if not isinstance(raw, dict):
        raise HTTPException(status_code=422, detail="JSON body must be an object.")
    return raw


@app.get("/health")
def health_check() -> dict[str, Any]:
    """Liveness and memory usage probe for sidecar orchestration."""
    return {
        "status": "ok",
        "ram_usage_mb": _get_ram_usage_mb(),
    }


@app.post("/solve-waves")
async def solve_waves_endpoint(request: Request) -> dict[str, Any]:
    """Optimize hearing waves for either Python snake_case or Java camelCase contracts."""
    raw = await _read_json_dict(request)
    is_sidecar = any(k in raw for k in ("docketId", "scheduleDate", "vcBoothCap", "waveBuffer"))
    try:
        if is_sidecar:
            payload = _validate_model_or_422(SidecarSolveRequest, raw)
            res = await run_in_threadpool(solve_waves_sidecar, payload)
            return res.model_dump()
        payload = _validate_model_or_422(SolveWavesRequest, raw)
        res = await run_in_threadpool(solve_waves, payload)
        return res.model_dump()
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/reoptimize")
async def reoptimize_endpoint(request: Request) -> dict[str, Any]:
    """Re-optimize remaining waves for either Python or Java sidecar contracts."""
    raw = await _read_json_dict(request)
    is_sidecar = any(
        k in raw for k in ("docketId", "currentWaves", "standbyPoolCnrs", "disruptionType")
    )
    try:
        if is_sidecar:
            payload = _validate_model_or_422(SidecarReoptimizeRequest, raw)
            res = await run_in_threadpool(reoptimize_sidecar, payload)
            return res.model_dump()
        payload = _validate_model_or_422(ReoptimizeRequest, raw)
        res = await run_in_threadpool(reoptimize_waves, payload)
        return res.model_dump()
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/redact")
async def redact_endpoint(request: Request) -> dict[str, Any]:
    """Mask PII entities and enforce sealed-cover privacy via Nipun proxy."""
    raw = await _read_json_dict(request)
    is_sidecar = "offenceFlags" in raw or (
        "language" in raw and "case_category" not in raw
    )
    if is_sidecar:
        payload = _validate_model_or_422(SidecarRedactRequest, raw)
        res = await run_in_threadpool(redact_sidecar, payload)
        return res.model_dump()
    payload = _validate_model_or_422(RedactRequest, raw)
    res = await run_in_threadpool(
        redact_intake, text=payload.text, case_category=payload.case_category
    )
    return res.model_dump()


@app.post("/transcribe")
async def transcribe_endpoint(request: Request) -> dict[str, Any]:
    """Accept multipart audio OR Java JSON SidecarTranscribeRequest."""
    content_type = (request.headers.get("content-type") or "").lower()
    if "application/json" in content_type:
        raw = await _read_json_dict(request)
        payload = _validate_model_or_422(SidecarTranscribeRequest, raw)
        res = await run_in_threadpool(transcribe_sidecar_json, payload)
        return res.model_dump()

    form = await request.form()
    uploaded = form.get("file")
    if not isinstance(uploaded, UploadFile):
        raise HTTPException(status_code=422, detail="Missing multipart 'file' upload.")
    language = str(form.get("language") or "od-IN")
    sealed_raw = str(form.get("sealed_cover") or "false").strip().lower()
    sealed_cover = sealed_raw in {"1", "true", "yes", "on"}
    audio_bytes = await uploaded.read()
    res = await run_in_threadpool(
        transcribe_odia_audio,
        file_bytes=audio_bytes,
        filename=uploaded.filename or "audio.wav",
        language=language,
        sealed_cover=sealed_cover,
    )
    return res.model_dump()


@app.post("/ocr-check", response_model=OcrCheckResponse)
def ocr_check_endpoint(payload: OcrCheckRequest) -> OcrCheckResponse:
    """Run NFC normalization and Odia OCR glyph-confusion checks."""
    report = highlight_odia_glyph_confusions(payload.ocr_text)
    return OcrCheckResponse(
        text=report["text"],
        normalized_nfc=report["normalized_nfc"],
        has_odia=report["has_odia"],
        flagged_spans=report["flagged_spans"],
        warnings=report["warnings"],
        flagged_count=report["flagged_count"],
        flaggedCount=report["flagged_count"],
        disclaimer=report["disclaimer"],
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host=os.getenv("APP_HOST", "127.0.0.1"),
        port=int(os.getenv("APP_PORT", "8000")),
    )
