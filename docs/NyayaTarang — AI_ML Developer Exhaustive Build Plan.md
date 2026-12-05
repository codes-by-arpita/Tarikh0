ROLE PLAYBOOK 3 OF 3 · OPERATIONS RESEARCH, PRIVACY & VERNACULAR AI 

# NyayaTarang — AI / ML Developer Plan 

CPU-Only HiGHS Wave MILP Solver, Fail-Closed "Nipun-Safe" Proxy & Human-Verified Odia/Santali ASR 

Service Port: :8000 (Internal Only) · Called By: Spring Boot (:8080) · Stack: Python 3.11+, FastAPI, SciPy HiGHS, Presidio 2.2.366 

## 1. Mission & Empirical Engineering Reality 

You own the mathematical and machine-learning core of NyayaTarang. Your strength in front of technical judges is brutal empirical honesty: court scheduling is an Operations Research (MILP) problem rather than a Generative AI prompt; rural Odia speech carries a ~35% WER floor even on the best diarized engines (while OpenAI Whisper fails at 125.6% WER); and survivor privacy requires a hard local fail-closed air-gap before any byte touches an external network. 

#### Four AI/ML Non-Negotiables 

- CPU-Only Footprint (<400 MB Peak RAM): Do not spin up local multi-billion-parameter LLMs or GPU containers. HiGHS MILP + Presidio + spaCy small model run comfortably on any 8 GB RAM Ubuntu taluka desktop. 

- Prove Why Greedy Fails: Always compute and return three benchmark numbers on every schedule solve—Static 10:30 List, Naive Per-Court Greedy, and Complex-Wide Wave MILP—so judges see real mathematical proof live. 

- Fail-Closed Privacy: If POCSO, BNS 64–79, JJ Act, or matrimonial flags trigger, or if the Presidio analyzer raises any exception, your HTTP egress client MUST hard-block outbound traffic and log outbound_bytes: 0 . 

- No Unverified Auto-Correction: Never let ASR or OCR silently decide legal facts. Always emit word/segment timestamps (for 5-second audio playback anchors) and flag Odia glyph confusions ( ଥ/ୁ ଥ} , ra-phala) for clerk review. 

## 2. Tech Stack, Exact Dependencies & Project Structure 

Python Version Note: Microsoft Presidio v2.2.366 (released Oct 2026) dropped Python 3.10 and requires Python ≥3.11 and <3.15. 

NyayaTarang — AI / ML Developer Exhaustive Build Plan 

Page 1 of 6 

Exact requirements.txt 

fastapi>=0.115.0 uvicorn[standard]>=0.32.0 pydantic>=2.9.0 numpy>=2.0.0 scipy>=1.14.0                  # Bundles HiGHS via scipy.optimize.milp (MIT license, zero extra binaries) ortools>=9.11.0                # Optional backup CP-SAT solver if desired pandas>=2.2.3 presidio-analyzer==2.2.366 presidio-anonymizer==2.2.366 spacy>=3.7.5                   # Run: python -m spacy download en_core_web_sm httpx>=0.27.2                  # Async client wrapped in FailClosedEgressGuard python-multipart>=0.0.12 pytest>=8.3.0 

### Complete Python Sidecar Folder Structure 

ml-service-python/ ├── requirements.txt ├── app/ │ ├── main.py                     # FastAPI app (:8000), lifespan warm-up, /health endpoint │ ├── schemas.py                  # Pydantic v2 models matching /contracts/*.schema.json │ ├── solver/ │ │ ├── wave_milp.py            # Sparse matrix HiGHS formulation (solve_waves + reoptimize) │ │ ├── baselines.py            # Exact Static 10:30 AM & Per-Court Greedy evaluators │ │ └── dataset_generator.py    # Calibrated 300-case / 10-court / 45-advocate Odisha CSV │ ├── privacy/ │ │ ├── odisha_recognizers.py   # Custom PatternRecognizers (Verhoeff Aadhaar, CNR, mouza, kinship) │ │ ├── nipun_proxy.py          # Sealed-Cover detector + reversible local token anonymizer │ │ └── egress_guard.py         # Fail-closed httpx wrapper counting & blocking outbound bytes │ └── speech/ │ ├── sarvam_asr.py           # Sarvam Saaras V4 (od-IN / sat-IN) + Azure Diarize fallback │ ├── audio_anchors.py        # Maps extracted facts to exact [start_sec, end_sec] 5s windows 

│ └── odia_glyph_check.py     # NFC normalizer + thula/thila & ra-phala confusion highlighter └── tests/ ├── test_solver_benchmarks.py   # Verifies 0 clashes, <2s solve, <600ms reopt, rural lock safety └── test_nipun_zero_egress.py   # Verifies 0 outbound bytes & indirect identifier masking on POCSO 

NyayaTarang — AI / ML Developer Exhaustive Build Plan 

Page 2 of 6 

## 3. Internal FastAPI Endpoint Contract ( :8000 ) 

|Endpo|int|Input (From Spring Boot)|Output (To Spring Boot)|
|---|---|---|---|
|POST|/solve-waves|Ready<br>cases[] ,<br>tier_weights ,<br>vc_booth_cap(3),<br>wave_buffer<br>(1.10)|solve_time_ms ,<br>status ,<br>mip_gap ,<br>waves[] ,<br>baselines(static vs. greedy<br>vs. MILP metrics)|
|POST|/reoptimize|current_waves[] ,<br>current_wave_idx ,<br>disruption ,<br>standby_pool[] ,<br>locked_cnrs[]|reopt_time_ms ,<br>pulled_standby_cnr ,<br>updated_waves[] ,<br>change_log[]|
|POST|/redact|raw_text ,<br>sections[] ,<br>case_category|sealed_cover ,<br>redacted_text ,<br>entities_found[] ,<br>egress_blocked ,<br>outbound_bytes|
|POST|/transcribe|Multipart audio +<br>language(<br>od-<br>IN/<br>sat-IN ) +<br>sealed_cover<br>flag|transcript ,<br>segments[](speaker,<br>start, end),<br>audio_anchors[] ,<br>confidence ,<br>fallback_to_plv|
|POST|/ocr-check|ocr_text(Odia text extracted from<br>scan)|normalized_nfc ,<br>flagged_spans[]<br>(<br>ଥୁ/ଥ} , droppedra-phala<br>◌୍ର),<br>disclaimer|



## 4. Deep Dive 1: CPU-Only Bailey-Welch Wave MILP Solver 

Use scipy.optimize.milp backed by HiGHS with a sparse constraint matrix ( scipy.sparse.csc_matrix ) so matrix construction takes <15 ms and solving 300 cases across 10 courts finishes in ~1.1 seconds on a single laptop CPU. 

### Mathematical Formulation 

Let binary variable xi,w ∈ {0, 1} assign ready case i (in courtroom c(i), primary advocate a(i), duration di, statutory tier weight pi) to wave w ∈ {0, 1, 2, 3, 4, 5} ( 10:30 , 11:30 , 12:30 , 14:00 , 15:00 , 16:00 ). Let binary indicator ya,c,w ∈ {0, 1} denote whether advocate a appears in courtroom c during wave w. Since scipy.optimize.milp minimizes c<sup>T</sup> z , negate the maximization objective: 

Maximize:   ∑i ∑w=0..5 (αw · γi,w · pi) · xi,w  −  λ ∑a,c,w ya,c,w Hard Constraints: 

1. At-Most-Once Assignment: ∑w=0..5 xi,w ≤ 1  ∀ ready case i 

2. Bailey-Welch 1.10× Wave Buffer: ∑i: c(i)=c di · xi,w ≤ 66.0 min  ∀ court c, wave w 

3. Advocate Presence Linking: xi,w − ya(i),c(i),w ≤ 0  ∀ i, w 

4. Zero Cross-Court Clashes: ∑c ya,c,w ≤ 1  ∀ advocate a, wave w 

5. Shared Jail-VC Booth Cap: ∑i ∈ V xi,w ≤ KVC (default 3)  ∀ wave w 

NyayaTarang — AI / ML Developer Exhaustive Build Plan 

Page 3 of 6 

### Parameter Calibration & HiGHS Tuning 

- Tier Weights (pi): Tier 1 (Liberty/Bail/BNSS 346) = 100 ; Tier 2 (Senior/Women/PwD/>5-yr Arrears) = 50 ; Tier 3 (Standard Ready) = 20 . 

Wave Time-Decay (αw) & Morning Boost (γi,w): Set α = [1.00, 0.96, 0.92, 0.88, 0.84, 0.80] ; apply γ = 1.25 for Tier-1 cases in waves 0–1 so bail/remand matters clear before recess. 

- Advocate Clustering Penalty (λ): Set λ = 18.0 to strongly consolidate an advocate's cases into a single courtroom-wave block (targeting ~47.5% reduction in court-hopping blocks) without dropping ready hearings. 

- HiGHS Options: Pass options={"time_limit": 2.0, "mip_rel_gap": 0.01, "presolve": True} for initial morning solve and options={"time_limit": 0.5, "mip_rel_gap": 0.02} for intra-day /reoptimize . Remember status 1 (time limit reached with feasible incumbent) is valid —always inspect res.x is not None . 

### Intra-Day Rolling Re-Optimization ( /reoptimize ) 

1. Freeze Past Waves: Fix xi,w for all waves w < current_wave_idx . 

2. Protect Rural Litigant Trust: For every case i in locked_cnrs originally assigned to wave w0, force upper bound ub = 0 on all earlier waves w < w0 so an already-notified rural villager is never pulled earlier and unfairly marked absent. 

3. Inject Disruption & Standby Pool: Reduce wave capacity on an overrun courtroom by delta_mins , remove an HRMS-rescheduled case, or add highest-priority Moharir-checked 

standby cases into a courtroom clearing ≥12 minutes early, then re-solve under the 500 ms cap. 

## 5. Deep Dive 2: Calibrated 300-Case Odisha Dataset Generator 

Build dataset_generator.py with a fixed seed (e.g., seed=2026 ) so every demo run reproduces compelling, realistic Odisha subordinate-court dynamics: 

- Scale: 10 courts ( CT-01 to CT-10 , modeled on Khordha/Cuttack), 300 cases (30/court), 45 advocates each practicing across 1–4 home courts (creating realistic cross-court contention). 

- Stage Distribution & Heavy-Tailed Durations: 35% Appearance/Notice (2–10 min), 15% Bail/Remand (10–35 min), 15% Charge/IA (10–25 min), 25% Evidence/Cross-Exam (15–85 min), 10% Final Arguments (25–75 min) drawn from clipped lognormal distributions. 

- Operational Friction: 27.3% (~82 cases) flagged unready (unserved NSTEP summons, pending HRMS police reschedule, or uncured e-Filing defects); ~12% of ready cases tagged with needs_jail_vc=True ; ~15% Tier-1, 30% Tier-2, 55% Tier-3. 

- Baseline Evaluator ( baselines.py ): Compute Static 10:30 AM clashes (~42/day) and Naive Per-Court Greedy clashes (~63/day, showing throughput drop) directly on the uploaded dataset— never hardcode these metrics. 

NyayaTarang — AI / ML Developer Exhaustive Build Plan 

Page 4 of 6 

## 6. Deep Dive 3: Fail-Closed "Nipun-Safe" Privacy Proxy 

Default Microsoft Presidio misses Indian legal identifiers and fails open on errors. Your privacy/ module enforces Nipun Saxena v. UoI, POCSO Sec 23, BNS Sec 72, and DPDP Sec 8(5) locally: 

|Custom Recognizer|Detection Pattern / Context|Replacement Token|
|---|---|---|
|IN_AADHAAR_VERHOEFF|12-digit regex<br>\b[2-9]\d{3}[\s-]?\d{4}<br>[\s-]?\d{4}\bvalidated via Verhoeff<br>checksum function|[AADHAAR_REDACTED]|
|IN_PAN&<br>OD_CNR|PAN<br>[A-Z]{5}\d{4}[A-Z] ; Odisha CNR<br>OD[A-Z]{2}\d{12}|[PAN_REDACTED]/<br>[CNR_TOKEN]|
|OD_LAND_LOCATION|Regex + context words:mouza, khata, plot,<br>tahasil, block, PS, Thana,ଗ୍ରାମ,ଥାନା,େମୗଜା|[LOCATION_REDACTED]|
|NIPUN_INDIRECT_ID|Kinship & institution cues:D/o, S/o, W/o, High<br>School, Anganwadi, tailoring shop,ପିତା,<br>ବିଦ୍ୟାଳୟ+ adjacent noun phrases|[INDIRECT_ID_SEALED]|



### Fail-Closed Circuit Breaker ( egress_guard.py ) 

- Sealed-Cover Trigger: Activate automatically whenever text or metadata mentions POCSO , BNS 64 – 79 , IPC 376 / 354 , JJ Act , minor victim , survivor , or matrimonial . 

- Hard Network Block: Wrap all external httpx.AsyncClient calls inside 

- FailClosedEgressGuard . If sealed_cover == True OR if Presidio raises any exception/timeout, 

- raise SealedCoverEgressBlocked immediately before socket creation—returning 

- {"egress_blocked": true, "outbound_bytes": 0, "route": "LOCAL_ON_PREM_ONLY"} for live 

- UI display. 

## 7. Deep Dive 4: Odia/Santali ASR & Glyph Highlighter 

- Diarized Odia & Santali STT ( sarvam_asr.py ): Call Sarvam AI Saaras V4 ( od-IN for Odia/Odilish code-mix, sat-IN for Santali) with speaker diarization enabled and Odisha legal key-term prompting (e.g., BNS, BNSS, Lok Adalat, Khordha, Cuttack, khata, mouza, FIR, bail). Never send audio when sealed_cover == True ; route sealed audio strictly to local fallback/human operator. 

- 5-Second Audio Anchors ( audio_anchors.py ): For every extracted factual span (income figure, custody duration, incident date), locate the matching timestamp t in the diarized response and emit { "field": "annualIncome", "value": "450000", "startSec": max(0, t - 2.0), "endSec": t + 3.0 } so the Frontend clerk can verify noisy speech with one click. If mean confidence <0.65 (e.g., Kui/Koya/Mundari dialects), set fallback_to_plv: true . 

- Odia Glyph-Confusion Highlighter ( odia_glyph_check.py ): Apply 

- unicodedata.normalize("NFC", text) , then scan for documented high-error Odia OCR 

- patterns—specifically ଥୁ / ଥ} swaps (e.g., ଥଲାୁ vs. ଥ}ଲା ) and high-frequency words prone to dropped subscript ra-phala ( ◌ର୍ )—returning character offsets for amber UI highlighting rather than unsafe blind auto-correction. 

NyayaTarang — AI / ML Developer Exhaustive Build Plan 

Page 5 of 6 

## 8. 36-Hour AI / ML Execution Schedule 

|Hours|Milestone|Concrete Tasks & Verification|
|---|---|---|
|Hours 0–3|Env, Schemas & 300-Case<br>CSV|Create Python 3.11+ venv, install HiGHS + Presidio 2.2.366 +<br>spaCy, commit<br>schemas.pymatching<br>contracts/ , and<br>deliver the realistic 300-case Odisha CSV to Backend &<br>Frontend.|
|Hours 3–10|Wave MILP + Baselines|Implement sparse HiGHS matrix in<br>wave_milp.py , baseline<br>evaluators in<br>baselines.py , and<br>/reoptimizewith rural<br>lock constraints. Confirm via<br>pytest : 0 clashes, solve ≤1.5 s,<br>reopt ≤600 ms.|
|Hours 10–16|Nipun-Safe Fail-Closed Proxy|Build Odisha<br>PatternRecognizer s (Verhoeff Aadhaar,<br>CNR,mouza, school/kinship) +<br>FailClosedEgressGuard .<br>Pass<br>test_nipun_zero_egress.pyproving<br>outbound_bytes == 0on POCSO text.|
|Hours 16–22|Sarvam Odia ASR &<br>Integration|Wire Sarvam Saaras V4 (<br>od-IN /<br>sat-IN ) with timestamped<br>5-second anchors + Odia glyph highlighter. Connect to Spring<br>Boot<br>:8080and run full end-to-end tests from React.|
|Hours 22–28|Audio Samples & Stress<br>Tests|Prepare 2 crisp Odia sample intake WAVs (plus optional Bulbul<br>Odia TTS clips for Backend's IVR call and PLA Sec 22E<br>warning). Benchmark peak RAM (<400 MB) during concurrent<br>requests.|
|Hours 28–36|Freeze & Demo Verification|Lock<br>requirements.txt , test cold-start boot in<br>start.sh , and verify live FastAPI terminal logs clearly print<br>HiGHS solve times and<br>[SEALED-COVER] Egress<br>blocked (0 bytes)for stage visibility.|



NyayaTarang — AI / ML Developer Exhaustive Build Plan 

Page 6 of 6 

