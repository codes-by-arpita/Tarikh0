"""FastAPI application entrypoint for the NyayaTaranga Python ML sidecar."""

from __future__ import annotations

import ctypes
import os
import sys
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware

if __package__ in (None, ""):
    _project_root = str(Path(__file__).resolve().parents[1])
    if _project_root not in sys.path:
        sys.path.insert(0, _project_root)

from app.privacy.nipun_proxy import redact_intake
from app.schemas import (
    RedactRequest,
    RedactResponse,
    ReoptimizeRequest,
    SolveWavesRequest,
    SolveWavesResponse,
    TranscribeResponse,
)
from app.solver.wave_milp import reoptimize_waves, solve_waves
from app.speech.asr_service import transcribe_odia_audio

load_dotenv()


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


app = FastAPI(
    title="NyayaTaranga ML Sidecar",
    version="0.1.0",
    description="Wave scheduling MILP solver, Nipun privacy proxy, and courtroom ASR service.",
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


@app.get("/health")
def health_check() -> dict[str, Any]:
    """Liveness and memory usage probe for sidecar orchestration."""
    return {
        "status": "ok",
        "ram_usage_mb": _get_ram_usage_mb(),
    }


@app.post("/solve-waves", response_model=SolveWavesResponse)
def solve_waves_endpoint(payload: SolveWavesRequest) -> SolveWavesResponse:
    """Optimize hearing waves for the given daily court docket."""
    try:
        return solve_waves(payload)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/reoptimize", response_model=SolveWavesResponse)
def reoptimize_endpoint(payload: ReoptimizeRequest) -> SolveWavesResponse:
    """Re-optimize remaining hearing waves after a disruption event."""
    try:
        return reoptimize_waves(payload)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/redact", response_model=RedactResponse)
def redact_endpoint(payload: RedactRequest) -> RedactResponse:
    """Mask PII entities and enforce sealed-cover privacy via Nipun proxy."""
    return redact_intake(text=payload.text, case_category=payload.case_category)


@app.post("/transcribe", response_model=TranscribeResponse)
async def transcribe_endpoint(
    file: UploadFile = File(...),
    language: str = Form("od-IN"),
    sealed_cover: bool = Form(False),
) -> TranscribeResponse:
    """Accept a multipart audio upload and return an anchored transcript response."""
    audio_bytes = await file.read()
    return await run_in_threadpool(
        transcribe_odia_audio,
        file_bytes=audio_bytes,
        filename=file.filename or "audio.wav",
        language=language,
        sealed_cover=sealed_cover,
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host=os.getenv("APP_HOST", "127.0.0.1"),
        port=int(os.getenv("APP_PORT", "8000")),
    )
