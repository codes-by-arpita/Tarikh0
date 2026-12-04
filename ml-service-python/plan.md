# NyayaTarang — ML Sidecar (`ml-service-python/`) Remaining Work Plan

> **Scope:** Exhaustive implementation plan for closing all remaining gaps between the current `ml-service-python/` sidecar (`:8000`), **Role Playbook 3 (Operations Research, Privacy & Vernacular AI)**, and the live **Spring Boot (`:8080`) + React (`:5173`)** contracts in [`contracts/`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/contracts/sidecar_internal.schema.json) and [`MlSidecarClient.java`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/backend-java/src/main/java/in/odisha/tarikh0/client/MlSidecarClient.java).  
> **Note:** Root [`plan.md`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/plan.md) is the tracked Java backend execution plan (`backend-java/`); this file lives in `ml-service-python/plan.md` to avoid overwriting it.

---

## 1. Current Baseline vs. Target Gap Summary

| Area | Current State | Remaining Gap / Mismatch | Target Outcome |
|---|---|---|---|
| **API Contracts (`:8000` <-> `:8080`)** | [`schemas.py`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/ml-service-python/app/schemas.py) uses `extra="forbid"` snake_case and `UploadFile`-only `/transcribe`. | [`MlSidecarClient.java`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/backend-java/src/main/java/in/odisha/tarikh0/client/MlSidecarClient.java) sends `camelCase` JSON matching [`sidecar_internal.schema.json`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/contracts/sidecar_internal.schema.json) and posts JSON to `/transcribe`. | Non-breaking dual/contract-aligned request & response models across `/solve-waves`, `/reoptimize`, `/redact`, `/transcribe`, and `/ocr-check`. |
| **OCR Check Endpoint** | `highlight_odia_glyph_confusions` exists in [`asr_service.py`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/ml-service-python/app/speech/asr_service.py). | No `POST /ocr-check` route in [`main.py`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/ml-service-python/app/main.py); missing `unicodedata.normalize("NFC", ...)` and `ଥୁ`/`ଥ}` swap detection. | `POST /ocr-check` exposed with NFC normalization, `ଥୁ`/`ଥ}` + dropped `ra-phala` (`◌୍ର`) flags, and disclaimer. |
| **Solver & Baselines** | [`wave_milp.py`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/ml-service-python/app/solver/wave_milp.py) runs HiGHS (`clashes_after == 0`), computes Static 10:30 baseline only, and takes ~`2.18 s` on 300 cases. | Missing Naive Per-Court Greedy evaluator, wait/hearing metrics, solver `status`/`mip_gap`, Tier-1 morning boost `γ=1.25`, `λ=18.0` calibration, and `<= 1.5 s` speed. | 3-way proof (`Static` vs. `Naive Greedy` vs. `Wave MILP`), `<= 1.5 s` initial solve, `<= 600 ms` reopt, and `pulledStandbyCnr`/`overflowCases`/`change_log`. |
| **Nipun Privacy Proxy** | [`nipun_proxy.py`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/ml-service-python/app/privacy/nipun_proxy.py) masks Aadhaar/PAN/Phone/CNR/Land/Location and blocks sockets under `sealed_cover`. | Missing Verhoeff Aadhaar checksum, `D/o`/`S/o`/`W/o` + Odia-script (`ଗ୍ରାମ`, `ଥାନା`, `ମୌଜା`, `ପିତା`, `ବିଦ୍ୟାଳୟ`) cues, `IPC 376/354`, exception fail-closed wrapper, and lifespan pre-load. | Zero false-positive Aadhaar masking, Odia+English indirect scrubbing, fail-closed circuit breaker on any Presidio error (`egress_blocked=True`, `egress_bytes=0`), warm startup. |
| **Odia / Santali ASR** | [`asr_service.py`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/ml-service-python/app/speech/asr_service.py) supports `od-IN` (`saarika:v2`/`saaras:v2`) + offline mock. | Missing `sat-IN` (Santali) + `or`/`sat`/`en` mapping, Odisha legal term prompting, `confidence < 0.65` -> `fallback_to_plv`, speaker labels, and sample `.wav` files. | Full Odia/Santali ASR + [`odia_asr_cached_fallback.json`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/fixtures/odia_asr_cached_fallback.json) parity + 2 demo `.wav` clips. |
| **Packaging & Ops Proof** | [`requirements.txt`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/ml-service-python/requirements.txt) uses `>=2.2.0`; RSS `< 400 MB` under load not yet benchmarked. | Pin `presidio-analyzer==2.2.366` / `presidio-anonymizer==2.2.366`, add RAM/latency stress suite, verify live 3-service boot via [`start.ps1`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/start.ps1) / [`start.sh`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/start.sh). | Verified `< 400 MB` peak RAM, green `pytest` + `mvn test` + live `:5173 -> :8080 -> :8000` smoke flow. |

---

## 2. Phase-by-Phase Execution Plan

### Phase 1 — Align Spring Boot (`:8080`) <-> FastAPI (`:8000`) Contracts & Endpoints
**Goal:** Allow [`MlSidecarClient.java`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/backend-java/src/main/java/in/odisha/tarikh0/client/MlSidecarClient.java) (built against [`sidecar_internal.schema.json`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/contracts/sidecar_internal.schema.json)) AND direct Python/multipart callers to hit `:8000` cleanly without `422` schema rejections.

- **Task 1.1 — Upgrade `CaseInput`, `SolveWavesRequest`, and `ReoptimizeRequest` in [`schemas.py`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/ml-service-python/app/schemas.py)**
  - Accept both `snake_case` and `camelCase` inputs via Pydantic `Field(validation_alias=AliasChoices(...))`:
    - `CaseInput`: accept `courtId`/`court_id`, `caseType`/`case_type`, `advocateId`/`advocate_id`, `urgencyTier`/`urgency_tier`, `estMins`/`est_minutes`, `needsJailVc`/`needs_jail_vc`, `readinessStatus`/`readiness_status`, `notifiedLocked`/`notified_locked`, `summonsSource`, `passoverReason`, `adjournmentsUsed`.
    - Broaden `readiness_status` from `Literal["READY", "UNREADY"]` to accept any docket readiness flag present in [`odisha_complex_300_cases.csv`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/fixtures/odisha_complex_300_cases.csv) (e.g., `BLOCKED_BNSS_SEC35`), treating `readiness_status == "READY"` as schedulable and everything else as passover/unready.
    - Make `status` optional with default `"SCHEDULED"` (since `CaseRecordDto` from Java does not send `status`) and allow `"OVERFLOW"` in addition to `"SCHEDULED" | "STANDBY" | "HEARD" | "ADJOURNED"`.
    - `SolveWavesRequest`: accept `docketId`, `scheduleDate`/`schedule_date`, `vcBoothCap`/`vc_booth_cap` (default `3`), `waveBuffer`/`wave_buffer` (default `1.1`), `tierWeights`/`tier_weights` (default `{1: 100.0, 2: 50.0, 3: 20.0}`), `cases`.
    - `ReoptimizeRequest`: accept `docketId`, `disruptionType`/`disruption_type`, `courtId`/`court_id`, `deltaMin`/`delta_min`, `affectedCnr`/`affected_cnr` (optional), `currentWaves`/`current_schedule` (handling both flat `WaveSlotDto[]` lists from Java and grouped `{wave_index, cases}` wave buckets), `standbyPoolCnrs`/`standby_cnrs`, `vcBoothCap`/`vc_booth_cap`, `lockedCnrs`/`locked_cnrs`, and `currentWaveIndex`/`current_wave_index` (optional, defaulting to the earliest wave that still has non-`HEARD` slots or `0`).

- **Task 1.2 — Align `SolveWavesResponse`, `RedactRequest`/`Response`, and `Transcribe` Dual Transport**
  - **Solver response adapter (`SolveWavesResponse`)**:
    - Support Java's `SidecarSolveResponse` fields (`solveTimeMs`, `clashesBefore`, `clashesAfter`, `blocksBefore`, `blocksAfter`, `waitBeforeMin`, `waitAfterMin`, `effectiveHearingsBefore`, `effectiveHearingsAfter`, `pulledStandbyCnr`, `sourceMode`, `waves`, `overflowCases`) AND include `baselines` (`static`, `greedy`, `milp`), `status`, `mip_gap`, and `change_log` (for Playbook Sec 3).
    - Provide clean flat `WaveSlotDto` slot items (`slotId`, `cnr`, `courtId`, `waveIndex`, `waveLabel`, `advocateId`, `urgencyTier`, `estMins`, `needsJailVc`, `notifiedLocked`, `status`, `adjournmentsUsed`, `judgePrivateAdjournmentPrompt`) when serving contract/Java callers (or expose a dedicated camelCase serializer / unified shape verified with [`WaveScheduleService.java`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/backend-java/src/main/java/in/odisha/tarikh0/service/WaveScheduleService.java)).
    - Note: Keep existing Python test assertions working cleanly (either update `tests/test_sidecar.py` alongside the unified contract or use a format flag/content-negotiation layer if needed; unified canonical contract matching `contracts/*.schema.json` is preferred long-term).
  - **Redact contract (`POST /redact`)**:
    - Accept `{text, offenceFlags, language}` (from `SidecarRedactRequest`) as well as `case_category`.
    - Return `sealedCover`/`sealed_cover`, `egressBytes`/`egress_bytes`, `egressBlocked`/`egress_blocked`, `entitiesMaskedCount`/`entities_masked_count`, `redactedSummary`/`redacted_text`, `route` (`"LOCAL_ON_PREM_ONLY"` when blocked), and `maskedEntities` containing `entityType` + `replacementToken` + span (`start`/`end`/`score`, zero raw PII).
  - **Transcribe contract (`POST /transcribe`) — Dual Multipart + JSON Support**:
    - Detect `Content-Type`:
      - If `multipart/form-data`: read `file` + `language` + `sealed_cover` (Playbook Sec 3 & React upload).
      - If `application/json`: parse `SidecarTranscribeRequest` (`audioPath`, `ocrText`, `sealedCover`, `language` from [`IntakeOrchestrationService.java`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/backend-java/src/main/java/in/odisha/tarikh0/service/IntakeOrchestrationService.java)); if `audioPath` exists locally under allowed workspace dirs, read bytes; if `ocrText` is given, run `highlight_odia_glyph_confusions(ocrText)`; if neither audio file nor STT applies, use deterministic fallback matching [`odia_asr_cached_fallback.json`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/fixtures/odia_asr_cached_fallback.json).
    - Include `AudioAnchorDto` fields (`fact`, `startSec`, `endSec`, `speaker`, `transcriptText`, `audioUrl`), `GlyphWarningDto` fields (`token`, `reason`, `disclaimer`), `confidence`, `fallbackToPlv`, `transcriptText`, and `sourceMode`.
  - **Add `POST /ocr-check` endpoint**:
    - Accept `{ocrText}` / `{ocr_text}` and return `{normalized_nfc, text, has_odia, flagged_spans, warnings, flagged_count, disclaimer}`.

---

### Phase 2 — Calibrate HiGHS MILP (< 1.5 s) & Add Greedy Baseline Proof (`app/solver/`)
**Goal:** Deliver mathematical proof of why Static 10:30 and Naive Greedy fail, enforce Playbook Sec 4 calibration, and bring 300-case solve latency under `1.5 s`.

- **Task 2.1 — Implement [`baselines.py`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/ml-service-python/app/solver/baselines.py) (Static 10:30 vs. Naive Per-Court Greedy vs. Wave MILP)**
  - `evaluate_static_1030(ready_cases, vc_booth_cap)`:
    - Computes `clashes`, `vc_blocks`, `avg_wait_min` (queuing delay when all ready cases are summoned at `10:30`), and `effective_hearings` (cases actually heard within court hours without advocate clashes or recess starvation).
  - `evaluate_per_court_greedy(ready_cases, vc_booth_cap, wave_buffer=1.10)`:
    - Schedules each court independently across waves `0..5` in priority/FIFO order respecting only that court's `60 * wave_buffer` min budget — intentionally omitting global cross-court advocate deduplication and shared VC arbitration to reproduce real court-hopping clashes (`~50-65/day`) and throughput loss.
  - `evaluate_milp_metrics(waves, ready_cases, vc_booth_cap)`:
    - Computes `clashes_after` (`0`), `blocks_after` (`0`), `wait_after_min`, `effective_hearings_after`, `advocate_blocks_count`, and `overflow_cases`.

- **Task 2.2 — Recalibrate Objective Weights & Optimize Solve Time in [`wave_milp.py`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/ml-service-python/app/solver/wave_milp.py)**
  - Set Playbook Sec 4 calibrated constants:
    - `DEFAULT_TIER_WEIGHTS = {1: 100.0, 2: 50.0, 3: 20.0}` (auto-normalize if caller passes small custom weights like `{1: 3, 2: 2, 3: 1}` or preserve relative scaling cleanly).
    - `WAVE_WEIGHTS = (1.00, 0.96, 0.92, 0.88, 0.84, 0.80)`.
    - Apply morning boost `γ = 1.25` when `case.urgency_tier == 1` and `w in (0, 1)`.
    - Use `λ = 18.0` for `y[a, c, w]` court-hopping penalty (scaled proportionally if custom small `tier_weights` are supplied so cases aren't dropped unnecessarily).
    - Compute per-court wave cap dynamically from `wave_buffer`: `int(round(60 * wave_buffer))` (default `66` min).
  - Tune HiGHS solver options & matrix construction:
    - Initial solve: `options={"time_limit": 1.4, "mip_rel_gap": 0.01, "presolve": True}`.
    - Intra-day reoptimize: `options={"time_limit": 0.45, "mip_rel_gap": 0.02, "presolve": True}`.
    - Pre-filter invalid `(i, w)` variables (`w < min_w` or impossible capacity) directly when building columns, and avoid repeated dict lookups in tight loops so 300-case solve consistently finishes in **`<= 1.5 s`** (down from ~`2.18 s`).
    - Record HiGHS `result.status` and actual `mip_gap` in response metadata (`milp_status`, `mip_gap`).

- **Task 2.3 — Complete Intra-Day `/reoptimize` Features & Dual-CSV Loader**
  - Support `affected_cnr` on `HRMS_RESCHEDULE` (remove/mark adjourned that specific CNR instead of wiping the entire court's current wave when `affected_cnr` is provided) alongside court-level disruptions.
  - Enforce both `notified_locked` flags on slots and explicit `locked_cnrs` lists (`min_wave_by_cnr[cnr] = max(wave_idx, current_wave_index)`).
  - Populate `pulled_standby_cnr` and structured `change_log` entries (`{"cnr", "from_wave", "to_wave", "reason"}`) in the response.
  - Ensure CSV loader helpers support both [`data/odisha_300_cases.csv`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/data/odisha_300_cases.csv) and [`fixtures/odisha_complex_300_cases.csv`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/fixtures/odisha_complex_300_cases.csv) cleanly.

---

### Phase 3 — Harden Fail-Closed "Nipun-Safe" Privacy Proxy (`app/privacy/`)
**Goal:** Zero false-positive Aadhaar detections, full Odia+English kinship/location coverage, strict fail-closed `egress_guard`, and instant warm requests.

- **Task 3.1 — Implement Verhoeff Checksum on `IN_AADHAAR`**
  - Add pure-Python Verhoeff checksum (`_verhoeff_validate(num: str) -> bool`) using the standard `d`, `p`, and `inv` tables.
  - Validate 12-digit candidates inside `IndiaAadhaarRecognizer.validate_result()` (strip spaces/hyphens, check length `== 12` and first digit `[2-9]`, return `True`/`False`).
  - Update synthetic test Aadhaar numbers in [`test_sidecar.py`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/ml-service-python/tests/test_sidecar.py) to valid Verhoeff-passing test strings and add negative tests proving random 12-digit numbers fail validation.

- **Task 3.2 — Add Kinship, Odia-Script, and IPC 376/354 Patterns**
  - Optionally extract recognizers into `app/privacy/odisha_recognizers.py` (re-exported by `nipun_proxy.py` so existing imports stay intact and Playbook Sec 2 paths also work).
  - Expand `STATUTORY_TRIGGER_PATTERN` with `IPC\s*(?:Sec(?:tion)?\.?\s*)?(?:376[A-E]?|354[A-D]?)` and `(?:376|354)\s*IPC`.
  - Add kinship + institution recognizer (`NIPUN_INDIRECT_ID` / `ODISHA_LOCATION_CUE`):
    - English kinship prefixes + adjacent capitalized names: `D/o`, `S/o`, `W/o`, `C/o`, `d/o`, `s/o`, `w/o`.
    - Odia Unicode cues: `ଗ୍ରାମ`, `ଥାନା`, `ମୌଜା`, `ଖାତା`, `ପ୍ଲଟ`, `ତହସିଲ`, `ପିତା`, `ମାତା`, `ବିଦ୍ୟାଳୟ`, `ଅଙ୍ଗନୱାଡି` + adjacent tokens.
  - Standardize / map replacement tokens cleanly (`[AADHAAR_REDACTED]`, `[PAN_REDACTED]`, `[CNR_TOKEN]`, `[LOCATION_REDACTED]`, `[INDIRECT_ID_SEALED]`, `[SURVIVOR_1]`, `[PERSON_2]`) and always populate `replacementToken` in `masked_entities`.

- **Task 3.3 — Explicit `FailClosedEgressGuard` (`app/privacy/egress_guard.py`) + Exception Circuit Breaker**
  - Create `SealedCoverEgressBlocked(RuntimeError)` and `FailClosedEgressGuard` wrapping both socket protection (`_block_outbound_network`) and any outbound `httpx` client (`guard.post(...)`).
  - Inside `redact_intake()`:
    - Wrap `analyzer.analyze` and `anonymizer.anonymize` in `try ... except Exception`: if Presidio or spaCy raises **any** exception or fails, do **not** leak raw text — force `sealed_cover=True`, `egress_blocked=True`, `egress_bytes=0`, return `redacted_text="[SEALED_LOCAL_FAIL_CLOSED_REDACTION_ERROR]"`, and emit `[SEALED-COVER] Egress blocked (0 bytes)` log line.
  - Log `[SEALED-COVER] Egress blocked (0 bytes)` on every `sealed_cover=True` activation for live stage/judge terminal visibility.

- **Task 3.4 — FastAPI `lifespan` Pre-Warming in [`main.py`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/ml-service-python/app/main.py)**
  - Add an `@asynccontextmanager async def lifespan(app: FastAPI)` that calls `get_presidio_engines()` on startup so the first `/redact` request runs in milliseconds instead of waiting ~1–2 s to load spaCy `en_core_web_sm`.

---

### Phase 4 — Odia/Santali ASR & Enhanced Glyph Checker (`app/speech/`)
**Goal:** Add `sat-IN`, confidence-driven PLV routing, NFC normalization, `ଥୁ`/`ଥ}` + dropped `ra-phala` scanning, and `POST /ocr-check`.

- **Task 4.1 — Upgrade `highlight_odia_glyph_confusions` in [`asr_service.py`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/ml-service-python/app/speech/asr_service.py)**
  - Normalize input at entry: `normalized = unicodedata.normalize("NFC", text)`.
  - Return `"normalized_nfc": normalized` in the result dictionary.
  - Add explicit `thula_thila_confusion` pattern targeting `ଥୁ` (`\u0B25\u0B41`), `ଥି` (`\u0B25\u0B3F`), and `ଥୃ` (`\u0B25\u0B43`) (the documented `ଥୁ/ଥ}` / `ଥିଲା vs ଥୁଲା` OCR confusion) plus a dictionary/heuristic check for high-frequency legal Odia stems prone to dropped `ra-phala` (`◌୍ର`, e.g., `ପମାଣ` vs `ପ୍ରମାଣ`, `ଗାମ` vs `ଗ୍ରାମ`, `ପାଥନା` vs `ପ୍ରାର୍ଥନା`, `ପତ` vs `ପତ୍ର`).
  - Always attach `MANDATORY_DISCLAIMER = "Working Triage Aid Only - Not a Certified Translation"` on every span/warning object and response root.

- **Task 4.2 — Upgrade `transcribe_odia_audio` for Santali (`sat-IN`), Prompting & Confidence**
  - Normalize incoming language codes (`"or"` -> `"od-IN"`, `"sat"` -> `"sat-IN"`, `"en"` -> `"en-IN"`).
  - Read `SARVAM_ASR_MODEL` (support `saaras:v4`, `saaras:v3`, `saaras:v2`, `saarika:v2`; map endpoints appropriately and verify live response payload parsing with `.env` key when network is enabled).
  - Include Odisha legal prompt/glossary hints when supported by the Sarvam endpoint (`BNS, BNSS, Lok Adalat, Khordha, Cuttack, khata, mouza, FIR, bail`), and pass the request through `FailClosedEgressGuard` (`sealed_cover=True` raises/short-circuits before any socket is opened).
  - Compute mean `confidence` from returned Sarvam segments/probabilities (default `0.85` on clear live response or deterministic mock; `< 0.65` on low-confidence/tribal dialect mock or low-score API output) and emit `"fallback_to_plv": confidence < 0.65`.
  - Populate structured `speaker`, `transcriptText`, `startSec`, `endSec`, and `audioUrl` (`...#t=<start>,<end>`) on every `AudioAnchor`.

---

### Phase 5 — Sample Audio Assets, Dependency Pinning, Benchmarks & E2E Verification
**Goal:** Prove CPU/RAM/latency budgets and verify the complete React -> Spring Boot -> Python ML stack end-to-end.

- **Task 5.1 — Create 2 Crisp Odia Sample Intake WAVs**
  - Add two lightweight PCM `.wav` fixtures (matching [`odia_asr_cached_fallback.json`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/fixtures/odia_asr_cached_fallback.json) URL paths or `ml-service-python/samples/`):
    1. `fixtures/odia_legal_aid_senior_sample.wav` — standard non-sealed intake (used to test `/transcribe` multipart & Sarvam live/sandbox fallback).
    2. `fixtures/odia_pocso_sample_audio.wav` — sealed-cover POCSO sample (used to prove `/transcribe` refuses egress with `0` bytes when `sealed_cover=true`).

- **Task 5.2 — Lock [`requirements.txt`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/ml-service-python/requirements.txt) & Optional Playbook File Compatibility**
  - Pin `presidio-analyzer==2.2.366` and `presidio-anonymizer==2.2.366` (matching what is already installed in `.venv`).
  - Optionally add thin compatibility re-exports (`baselines.py`, `odisha_recognizers.py`, `egress_guard.py`) if any external test imports Playbook Sec 2 paths.

- **Task 5.3 — Comprehensive Benchmark & Regression Tests**
  - Expand [`tests/test_sidecar.py`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/ml-service-python/tests/test_sidecar.py) (and/or add `test_solver_benchmarks.py` & `test_nipun_zero_egress.py`):
    - **Solver benchmark**: 300 cases (`odisha_300_cases.csv` & `odisha_complex_300_cases.csv`), verify `solve_time_ms <= 1500.0`, `clashes_after == 0`, `blocks_after == 0`, `greedy_clashes > 0`, and `reopt_time_ms <= 600.0`.
    - **Contract tests**: exact JSON payloads copied from `MlSidecarClient.java` (`SidecarSolveRequest`, `SidecarReoptimizeRequest`, `SidecarRedactRequest`, `SidecarTranscribeRequest`) return HTTP `200` and deserialize back cleanly.
    - **Privacy fail-closed tests**: valid Verhoeff Aadhaar vs. rejected invalid 12-digit number, Odia kinship/village masking, forced Presidio exception returning `egress_blocked=True, egress_bytes=0`, and `httpx` transport guard raising `SealedCoverEgressBlocked`.
    - **ASR & OCR tests**: `POST /ocr-check` NFC + `ଥୁ`/`ଥ}` + dropped `ra-phala`, `sat-IN` language mapping, `confidence < 0.65` -> `fallback_to_plv=True`.
    - **Memory stress check**: load Presidio + spaCy + run concurrent `/solve-waves`, `/redact`, `/ocr-check`, `/transcribe`, and `/health`; verify `ram_usage_mb < 400.0`.

- **Task 5.4 — Live 3-Service Integration Verification**
  - Boot full stack with [`start.ps1`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/start.ps1) (and verify [`start.sh`](file:///c:/Users/Satyaranjan/OneDrive/Desktop/nyayaTaranga/start.sh) parity).
  - Verify end-to-end flow:
    1. Upload 300-case docket CSV -> Java `:8080` -> Python `/solve-waves` (`:8000`) -> SQLite WAL + React UI renders Static vs. Greedy vs. MILP proof.
    2. Trigger mid-day disruption (`EARLY_FINISH` / `OVERRUN` / `HRMS_RESCHEDULE`) -> `/reoptimize` pulls standby without moving `notified_locked` rural hearings earlier.
    3. Submit POCSO intake -> `/redact` returns `sealedCover=True, egressBytes=0`, Java logs `POCSO_EGRESS_BLOCKED (0 bytes)` and skips `/transcribe`.
    4. Submit standard Odia/Santali intake + scan -> `/redact` -> `/transcribe` + `/ocr-check` returns 5-second `audioAnchors` and Odia `glyphWarnings` in React.

---

## 3. Recommended Execution Order

1. **Phase 2.1 + 2.2** (Greedy baseline + HiGHS `<= 1.5 s` calibration)
2. **Phase 3** (Verhoeff Aadhaar + Odia kinship cues + `FailClosedEgressGuard` + `lifespan`)
3. **Phase 4** (NFC + `ଥୁ`/`ଥ}` + `sat-IN` + `fallback_to_plv` + `POST /ocr-check`)
4. **Phase 1** (Spring Boot `:8080` <-> FastAPI `:8000` dual contract alignment)
5. **Phase 5** (2 sample WAVs + `< 400 MB` RAM benchmark + live 3-service E2E run + push to branch `Satya`)
