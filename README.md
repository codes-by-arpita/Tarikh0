# Tarikh'0

**Zero-write, CPU-only legal aid triage and dynamic 60-minute wave scheduling sidecar for Odisha's district courts.**

Tarikh'0 bridges Odisha State Legal Services Authority (OSLSA) intake desks and district courtrooms without requiring open CIS 4.0 write APIs, courtroom GPUs, or smartphone-only access. It runs offline-first on legacy Ubuntu taluka desktops (<400 MB RAM peak), pairs a deterministic SHA-256 signed Rules-as-Code engine with a fail-closed privacy proxy, and replaces static 10:30 AM cause lists with complex-wide Bailey-Welch wave optimization.

---

## The Problem

Odisha's 320 district and taluka courts face a dual bottleneck:

1. **Front-Door Legal Aid Friction:** Over 19.20 lakh cases sit pending in Odisha's subordinate courts. Rural and Adivasi citizens entitled to free legal aid under Section 12 of the LSA Act speak Odia, Sambalpuri/Kosli, or Santali and often rely on basic keypad phones, while clerks manually verify eligibility, reconstruct fragmented facts, and screen filings.
2. **Courtroom-Floor Scheduling Collapse:** Static 10:30 AM cause lists call every litigant at once. Unready cases (unserved summons, filing defects) waste bench minutes, rigid minute-level slots shatter when bail arguments overrun, and uncoordinated per-court scheduling double-books advocates across courtrooms.
3. **Real-World Constraints Ignored by Standard Legal Tech:** NIC's CIS 4.0 exposes no third-party write APIs, taluka desktops lack GPUs, raw Odia ASR struggles in rural noise (OpenAI Whisper hits 125.6% WER), and *Pooja Ramesh Singh v. J&K Bank* (SC, July 2026) enforces zero tolerance for hallucinated AI citations.

---

## Core Capabilities

### 1. Zero-Write CIS Ingestion & Deterministic Derivation
- Ingests native CIS cause-list CSV/PDF exports (`cnr`, `court_id`, `case_type`, `filing_year`, `stage`, `petitioner_adv`, `respondent_adv`, `party_flags`, `adjournments_used`)—never writes directly to CIS 4.0.
- `CisRuleDeriver.java` deterministically computes `urgency_tier` (1–4) and stage-median `est_mins` (`APPEARANCE/NOTICE`: 6m, `BAIL/IA`: 15m, `CHARGE`: 18m, `EVIDENCE`: 30m, `ARGUMENTS`: 35m), while stripping generic court-assigned prosecutors (`PP`, `APP`, `STATE`, `Addl. PP`) from clash checks.
- Merges external readiness and custody signals (HRMS `summon.odisha.gov.in`, NSTEP, e-Prison, courtyard check-ins) as a decoupled sidecar feed keyed by `cnr`.

### 2. Complex-Wide 60-Minute Bailey-Welch Wave MILP
- Solves a 10-court, 300-case, 45-advocate complex on CPU in **~1.14 seconds** using SciPy's HiGHS MILP solver (`wave_milp.py`).
- Packs ready matters into six 60-minute arrival waves (`10:30`, `11:30`, `12:30`, `14:00`, `15:00`, `16:00`) with a **1.10x buffer** (66 planned minutes/wave), **zero cross-court dual-advocate clashes**, and a **3-booth shared Jail-VC cap** per wave.
- **Strict Tier Dominance & Anti-Starvation:** Uses wide tier bases (`750 / 105 / 14 / 1`), a bounded deterministic within-tier sub-score (`filing_year` age, prior adjournments, and stage maturity), and duration-balanced rewards so long `EVIDENCE`/`ARGUMENTS` hearings are never starved by short `APPEARANCE` matters. Every scheduled card outputs an auditable `schedule_reason`.
- **Intra-Day Re-Optimization (<550 ms):** Handles mid-day overruns, HRMS police reschedules, and early finishes by pulling checked-in courtyard standby cases while hard-locking `notified_locked` rural cases against moving earlier.

### 3. Five Deterministic Statutory Gates (Signed YAML Rules-as-Code)
All legal logic executes deterministically in `StatutoryRuleEngine.java` from `config/rules/odisha_rules_v2026_12.yaml` (verified via SHA-256 checksum and verification TTL—zero LLM legal decisions):
- **LSA Sec 12 / Odisha Rule 16(2) & Sec 13(1):** Applies Odisha's ₹3 lakh income ceiling plus exemptions for Senior Citizens (>60), Transgender persons, and HIV/AIDS patients, packaging cases for human Reg 7 Scrutiny (never auto-rejecting on merits).
- **Permanent Lok Adalat Sec 22E Guard:** Surfaces a mandatory plain-Odia non-appealability disclosure (*Dilip Mehta v. Rakesh Gupta*, SC Nov 2025) and logs explicit consent before PLA routing.
- **Custody Liberty Radar:** Tracks *Vicky Kumar v. State of Odisha* (Orissa HC Nov 2025) strict 90/60-day default bail clocks under BNSS Sec 187(3), enforces BNSS Sec 479(2) multi-case/life-sentence bars, and escalates barred undertrials to Tier-1 Fast-Track Trial Priority.
- **IPC/BNS Continuing Offence Guard:** Flags offences spanning the July 1, 2024 cutoff under BNSS Sec 531/518 for Dual-Regime Advocate Review.
- **Anti-Hallucination & Staleness Gate:** Triggers an unskippable UI warning banner whenever a rule bundle's verification TTL expires.

### 4. Fail-Closed "Nipun-Safe" Privacy Proxy & Last-Mile Inclusion
- **Zero-Egress Privacy Air-Gap (`nipun_proxy.py` + `egress_guard.py`):** Local Microsoft Presidio proxy with custom Odisha recognizers (Aadhaar, PAN, CNR, *mouza/khata/plot*, kinship, school, occupation cues). On POCSO, BNS Sec 64–79, JJ Act, or matrimonial flags, it enters **Sealed-Cover Mode** under *Nipun Saxena v. UoI* and hard-blocks outbound traffic (`0 bytes` external egress).
- **Diarized Odia/Santali Intake:** Pairs ASR output with 5-second click-to-play audio anchors so clerks verify extracted facts against source audio rather than trusting raw transcripts.
- **Moharir Rapid-Assist Console & Feature-Phone IVR:** Gives registered advocates' clerks one-tap courtyard witness check-in and an automated **Orissa e-Filing PDF Defect Validator** (Verdana 12-pt, Unicode Odia vs. Kruti Dev, filename <=45 chars, forbidden symbols), alongside missed-call Odia DTMF (`1`/`2`) IVR callbacks.

---

## Simulated Impact (50-Day Stress Test)

Simulated across a 10-court, 300-case, 45-advocate Odisha district complex with heavy-tailed hearing durations (2–85 min), 27.3% pre-day unreadiness, 12% day-of absences, and 3 shared Jail-VC booths per wave:

| Metric | Static 10:30 AM List | Naive Per-Court Greedy | Tarikh'0 MILP Waves | Delta vs. Static |
| :--- | :---: | :---: | :---: | :---: |
| **Cross-Court Advocate Clashes / Day** | 42.1 | 63.7 *(degrades)* | **0.0** | **-100%** |
| **Advocate Court-Hopping Blocks / Day** | 181 | — | **95** | **-47.5%** |
| **Effective Daily Hearings** | 145.7 | 124.0 | **182.4** | **+25.2%** |
| **Average Litigant Wait Time** | 115.5 min | — | **22.6 min** | **-80.4%** |

---

## Architecture & Tech Stack

React talks exclusively to Spring Boot (`:8080`), which manages SQLite WAL persistence, deterministic rules, PDF tooling, and IVR webhooks, calling the local Python FastAPI sidecar (`:8000`) internally for MILP solving, privacy redaction, and speech processing.

| Service | Port | Tech Stack | Responsibility |
| :--- | :---: | :--- | :--- |
| **Frontend PWA** (`frontend/`) | `:5173` | React 19, TypeScript, Vite, Tailwind CSS, `vite-plugin-pwa`, IndexedDB | Judge Wave Console, DLSA Intake Inspector, Moharir Console, Corridor Display Board, offline caching, Honesty Ledger UI. |
| **Core Judicial Backend** (`backend-java/`) | `:8080` | Java 21, Spring Boot, SQLite WAL (`sqlite-jdbc`), Spring Data JPA, Jackson YAML, Apache PDFBox, OpenCSV, OpenHTMLtoPDF, Twilio/Exotel SDK | API gateway, CIS CSV/PDF parsing, `CisRuleDeriver`, signed YAML Rules-as-Code engine, Orissa e-Filing defect validator, Wave PDF & NALSA LSMS export, IVR webhooks. |
| **AI/ML & Solver Sidecar** (`ml-service-python/`) | `:8000` | Python 3.11+, FastAPI, Uvicorn, SciPy (HiGHS MILP), Microsoft Presidio, spaCy, Sarvam AI / Azure Speech | Complex-wide Wave MILP & intra-day `/reoptimize`, fail-closed Nipun-Safe redaction proxy (`0 bytes` egress), diarized Odia/Santali ASR with playback anchors. |

---

## Repository Structure

```text
Tarikh0/
├── start.sh / start.ps1           # Unified 3-service launcher (supports --reset-db / -ResetDb)
├── config/rules/                  # Single source of truth: signed Odisha YAML rules + SHA-256
├── contracts/                     # Shared JSON schemas across React, Spring Boot, and FastAPI
├── data/                          # Live demo dataset pair (khordha_cis_cause_list.csv + khordha_readiness_feed.json)
├── fixtures/                      # Automated test fixtures (Odia audio WAVs, cached ASR fallback, HRMS/NSTEP JSON)
├── docs/                          # System design and role-specific build playbooks
├── backend-java/                  # Spring Boot core server (:8080) + SQLite WAL + JUnit 5 suite
├── ml-service-python/             # FastAPI solver, Nipun-Safe proxy & ASR sidecar (:8000) + pytest suite
└── frontend/                      # Offline-first React PWA (:5173)
```

---

## Quick Start

### Prerequisites
- **Java 21+** and **Maven 3.9+**
- **Python 3.11+** (with `scipy >= 1.15.3`)
- **Node.js 20+** and **npm**

### 1. Environment Setup (Optional for Live ASR / IVR)
Copy `ml-service-python/.env.example` to `ml-service-python/.env` and add optional API keys (`SARVAM_API_KEY` / Azure Speech). If omitted or offline, the sidecar falls back cleanly to `fixtures/odia_asr_cached_fallback.json` and surfaces a clear status indicator.

### 2. One-Command Launch

**Linux / macOS:**
```bash
chmod +x start.sh
./start.sh --reset-db
```

**Windows (PowerShell):**
```powershell
.\start.ps1 -ResetDb
```

*(Omit `--reset-db` / `-ResetDb` to preserve the existing SQLite database in `backend-java/data/tarikh0.db`.)*

### 3. Manual Per-Service Launch

```bash
# Terminal 1 — Python AI/ML Sidecar (:8000)
cd ml-service-python
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000

# Terminal 2 — Spring Boot Core Backend (:8080)
cd backend-java
mvn spring-boot:run

# Terminal 3 — React PWA (:5173)
cd frontend
npm install
npm run dev
```

Open **`http://localhost:5173`** in your browser.

---

## 5-Minute Live Demo Flow

1. **Wave Scheduling (`WaveSchedulerPage`):** Upload `data/khordha_cis_cause_list.csv` and apply `data/khordha_readiness_feed.json`. Click **Optimize Waves** to watch HiGHS solve 300 cases across 10 courts (~1.14 s), drop advocate clashes to `0`, and display `schedule_reason` on each case card. Inject a mid-day disruption (`OVERRUN`, `EARLY_FINISH`, or `HRMS_RESCHEDULE`) and pull a standby case without shifting locked rural waves earlier.
2. **Statutory Traps (`backend-java`):** Run `mvn test -Dtest=OdishaStatutoryTrapsTest` to verify Odisha Rule 16(2), PLA Sec 22E, *Vicky Kumar* 90-day bail, BNSS Sec 479(2), continuing offences, and TTL staleness detection live.
3. **Zero-Egress Privacy & Odia Intake (`DlsaIntakeInspector`):** Load `fixtures/odia_legal_aid_senior_sample.wav` for 5-second audio-anchor verification, then submit `fixtures/odia_pocso_sample_audio.wav` (or POCSO intake text) and inspect `NipunProxyTrace` showing `0 bytes` outbound egress.
4. **Moharir Utility & Corridor Display (`MoharirConsole` & `CorridorDisplayBoard`):** Mark a courtyard witness present for the standby pool, drop a non-compliant PDF to catch Orissa e-Filing formatting defects, and view live wave updates on the `ohcdb.in`-style Corridor Display Board.

---

## Verification Suites

```bash
# Backend (Spring Boot rules, CIS derivation, e-Filing validator, E2E integration)
cd backend-java && mvn test

# AI/ML Sidecar (HiGHS MILP anti-starvation & tier dominance, zero-egress proxy, ASR, Java contract)
cd ml-service-python && pytest

# Frontend (TypeScript check + production PWA bundle)
cd frontend && npm run build
```

---

## Honesty Ledger (Live Engines vs. Sandbox Adapters)

Tarikh'0 clearly distinguishes live local execution from NIC-gated government interfaces inside the UI (`HonestyLedgerBadge`):

| Component | Hackathon Mode | Status |
| :--- | :--- | :--- |
| CIS CSV/PDF Parser & `CisRuleDeriver` | 100% live Java execution | `LIVE_ENGINE` |
| HiGHS 60-Min Wave MILP & `/reoptimize` | 100% live CPU Python solver | `LIVE_ENGINE` |
| Signed YAML Rules-as-Code & TTL Check | 100% live Java engine + JUnit 5 | `LIVE_ENGINE` |
| Local Presidio Nipun-Safe Proxy | 100% live local scrubber (`0 bytes` egress) | `LIVE_ENGINE` |
| Orissa e-Filing PDF Defect Validator | 100% live Apache PDFBox inspector | `LIVE_ENGINE` |
| HRMS e-Summons, NSTEP & NALSA LSMS Feeds | Official schema JSON/PDF adapters | `SANDBOX ADAPTER` |
