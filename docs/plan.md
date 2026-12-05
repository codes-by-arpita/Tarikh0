# NyayaTarang — Backend-Only Execution Plan (`backend-java/`)

> **Scope Update:** Focused exclusively on the **Core Judicial Backend (`backend-java/`, Port `:8080`)**.  
> `frontend/` (to be built later) and `ml-service-python/` (built separately by the ML teammate and integrated later over `:8000`) are frozen as-is.

**Source Specifications:** [complete project.md](file:///c:/Users/Asus/Documents/Tarikh0/complete%20project.md) · [NyayaTarang — Backend Developer Exhaustive Build Plan.md](file:///c:/Users/Asus/Documents/Tarikh0/NyayaTarang%20—%20Backend%20Developer%20Exhaustive%20Build%20Plan.md)  
**Target Stack:** Java 21 bytecode (`OpenJDK 25` runtime verified) · Spring Boot 3.4.5 · Embedded SQLite WAL (`sqlite-jdbc:3.49.1.0`) · Jackson YAML · Apache PDFBox 3.0.3 · OpenCSV 5.9 · OpenHTMLtoPDF 1.0.10 · JUnit 5  
**Target Contracts:** [contracts/](file:///c:/Users/Asus/Documents/Tarikh0/contracts/cause_list.schema.json) · [config/rules/](file:///c:/Users/Asus/Documents/Tarikh0/config/rules/odisha_rules_v2026_12.yaml) · [fixtures/](file:///c:/Users/Asus/Documents/Tarikh0/fixtures/odisha_complex_300_cases.csv)

---

## 1. Mission, Boundaries & Backend Non-Negotiables

1. **Strict Zero-Write CIS 4.0 Boundary (IT Act Sec 43/66/72):** Never scrape or write directly to NIC CIS 4.0 databases. Ingest daily native CIS CSV/PDF exports in, and generate printable Wave Cause-List PDFs and `scourtapp.nic.in/lsams` packets (`<= 10 MB`) out.
2. **Zero LLM Legal Decisions (Neuro-Symbolic Boundary):** Per *Pooja Ramesh Singh v. J&K Bank* (SC, July 2026) and the Advocates Act (Sec 29/33/45), all 5 Odisha statutory gates run deterministically in Java backed by SHA-256 signed YAML rules (`odisha_rules_v2026_12.yaml`) and JUnit 5—never inside an LLM.
3. **Single Gateway (`:8080`) & RFC 7807 `ProblemDetail` Errors:** Expose clean REST endpoints matching `contracts/*.schema.json`; map `:8000` ML sidecar timeouts (`504`), malformed files (`400`), and rule/integrity errors (`422`) to RFC 7807 `ProblemDetail`.
4. **Honesty Ledger (`SANDBOX_ADAPTER_v2026.12`):** Tag simulated HRMS e-Summons (`summon.odisha.gov.in`), NSTEP, NALSA LSMS, and unconfigured Twilio/Exotel adapters with `"sourceMode": "SANDBOX_ADAPTER_v2026.12"`.
5. **CPU-Only Courtroom Footprint:** Embedded SQLite WAL (`maximum-pool-size: 1`), zero external DB dependencies, `< 400 MB` RAM ceiling.

---

## 2. Backend Architecture Decisions & Sharp-Edge Mitigations

| Area | Decision & Rationale | Sharp-Edge Mitigation |
|---|---|---|
| **SQLite WAL Persistence** | `sqlite-jdbc:3.49.1.0` + `SQLiteDialect` + `maximum-pool-size: 1` avoids `SQLITE_BUSY` and external DB installs. | `SqlitePragmaInitializer` runs `PRAGMA journal_mode=WAL; synchronous=NORMAL; busy_timeout=5000; foreign_keys=ON;`. Use `schema.sql` + `ddl-auto: none` instead of Hibernate `ALTER TABLE` (`update`). |
| **Externalized Signed YAML** | Keeping `odisha_rules_v2026_12.yaml` external lets `POST /api/rules/reload` hot-reload Gazette changes without recompiling the JAR. | Probe `${NYAYATARANG_RULES_PATH}`, `./config/rules/...`, `../config/rules/...`, and seed from `classpath:rules/` if absent. Fail closed on SHA-256 mismatch. |
| **PDFBox 3.0.3 Validation** | Programmatic Orissa e-Filing Rules 2024 checks. | Resolve actual embedded font via `resources.getFont(cosName).getName()` (not just `getFontNames()` `/F1` keys); subclass `PDFTextStripper.processTextPosition` for `12pt` check; raise Spring multipart limits to `15MB`/`20MB`; sanitize filenames to basename. |
| **ML Sidecar Decoupling** | ML team builds `:8000` independently against `contracts/sidecar_internal.schema.json`. | `MlSidecarClient` uses typed `RestClient` (`3s` connect / `10s` read timeout) and is verified in backend tests with `MockRestServiceServer` + live `:8000` smoke contract tests. |
| **IVR Webhook Format** | Twilio/Exotel post form-encoded DTMF callbacks and require XML TwiML. | Pin `consumes=APPLICATION_FORM_URLENCODED_VALUE`, `produces=APPLICATION_XML_VALUE`, handle `"1"` / `"2"` / invalid reprompt (`<Gather>`), and XML-escape via `HtmlUtils.htmlEscape`. |

---

## 3. Target Backend Package Map (`backend-java/`)

```text
backend-java/src/main/java/in/odisha/nyayatarang/
├── NyayaTarangApplication.java
├── config/
│   ├── SqlitePragmaInitializer.java     # [DONE] WAL, busy_timeout, foreign_keys
│   ├── RestClientConfig.java            # [DONE] 3s/10s RestClient -> :8000
│   ├── CorsConfig.java                  # [DONE] @ConfigurationProperties CORS
│   └── GlobalExceptionHandler.java      # [DONE] RFC 7807 ProblemDetail + @Valid handler
├── controller/                          # Thin HTTP layer only
│   ├── DocketController.java            # Wire to CisIngestion + WaveScheduleService
│   ├── IntakeController.java            # Wire to IntakeOrchestration + SignedYamlRuleLoader
│   ├── MoharirController.java           # Wire to MoharirService + OrissaEFilingValidator
│   └── IvrController.java               # Wire to IvrCallbackService
├── domain/
│   ├── entity/                          # [DONE] 6 SQLite JPA entities
│   └── dto/ContractsDto.java            # [DONE] Immutable Java Records + @Valid
├── repository/                          # [DONE] 6 Spring Data JPA repositories
├── rules/
│   ├── RuleBundle.java                  # [PHASE 2] Parsed YAML model + hash + TTL state
│   ├── SignedYamlRuleLoader.java        # [PHASE 2] SHA-256 check, TTL calc, audit log
│   └── StatutoryRuleEngine.java         # [PHASE 2] Pure deterministic 5-gate evaluator
├── pdf/
│   ├── OrissaEFilingValidator.java      # [PHASE 3] PDFBox 3 filename/font/12pt/OCR/pages
│   ├── WaveCauseListExporter.java       # [PHASE 3] OpenHTMLtoPDF Courtroom->Wave PDF
│   └── NalsaLsmsPacketBuilder.java      # [PHASE 3] LSMS JSON + <= 10 MB PDF packet
├── client/
│   └── MlSidecarClient.java             # [PHASE 4] Typed RestClient to :8000 sidecar
└── service/
    ├── CisIngestionService.java         # [PHASE 4] OpenCSV + PDFBox fallback + Sec 35 gate
    ├── WaveScheduleService.java         # [PHASE 5] Optimize/disrupt + rural lock + adj. prompts
    ├── IntakeOrchestrationService.java  # [PHASE 5] Fail-closed redact -> ASR -> 5-gate -> LSMS
    ├── MoharirService.java              # [PHASE 5] Idempotent standby check-ins
    └── IvrCallbackService.java          # [PHASE 5] Twilio/Exotel trigger + <3s DTMF update
```

---

## 4. Backend-Only Phased Execution Plan (TDD Discipline)

### Phase 1 — Foundation, SQLite WAL & API Contracts `[DONE]`
- **Implemented:** [pom.xml](file:///c:/Users/Asus/Documents/Tarikh0/backend-java/pom.xml), [application.yml](file:///c:/Users/Asus/Documents/Tarikh0/backend-java/src/main/resources/application.yml), [schema.sql](file:///c:/Users/Asus/Documents/Tarikh0/backend-java/src/main/resources/schema.sql), config classes, 6 JPA entities/repositories, [ContractsDto.java](file:///c:/Users/Asus/Documents/Tarikh0/backend-java/src/main/java/in/odisha/nyayatarang/domain/dto/ContractsDto.java), and 4 stub controllers with regression tests in [NyayaTarangPhase1SkeletonTest.java](file:///c:/Users/Asus/Documents/Tarikh0/backend-java/src/test/java/in/odisha/nyayatarang/NyayaTarangPhase1SkeletonTest.java).
- **Note:** [OdishaStatutoryTrapsTest.java](file:///c:/Users/Asus/Documents/Tarikh0/backend-java/src/test/java/in/odisha/nyayatarang/OdishaStatutoryTrapsTest.java) is staged in **TDD RED** state awaiting Phase 2 (`rules/`).

---

### Phase 2 — Signed YAML Rules-as-Code Engine (`rules/`)
**Goal:** Deterministic evaluation of all 5 Odisha statutory gates + fail-closed SHA-256 verification + TTL staleness warnings.

- **Task 2.1 — Rule Bundle & Loader (`RuleBundle.java`, `SignedYamlRuleLoader.java`):**
  - Parse `odisha_rules_v2026_12.yaml` via Jackson YAML (`jackson-dataformat-yaml`).
  - Resolve path order: explicit path arg -> `NYAYATARANG_RULES_PATH` -> `./config/rules/...` -> `../config/rules/...` -> `classpath:rules/...` seed.
  - Compute SHA-256 via `MessageDigest`; throw `IllegalStateException` (mapped to `422 ProblemDetail`) if digest mismatches `.sha256`.
  - Compute `daysSinceVerification` and `ttlExpired`; log `RULE_RELOAD` to `audit_logs`.
- **Task 2.2 — Deterministic 5-Gate Evaluator (`StatutoryRuleEngine.java`):**
  - **Gate 1 (`OD_LSA_SEC12_R16`):** Custody bypass -> `DUTY_COUNSEL_LADCS_ROUND_ROBIN_BAR`; Sec 12 categories OR Odisha Rule 16(2) (`age > 60`, `TRANSGENDER`, `HIV_AIDS`) OR `annualIncome <= 300000` -> `ELIGIBLE_RULE_16_2_EXEMPT` / `ELIGIBLE_SEC12`, generate Sec 13(2) income affidavit, route to `REG_7_SCRUTINY_COMMITTEE` (never auto-reject on merits).
  - **Gate 2 (`IN_LSA_SEC22E_PLA`):** Public Utility Service + `claimAmount <= 10000000` + `!plaConsentLogged` -> `BLOCKED_PENDING_SEC22E_CONSENT` + `NON_APPEALABLE_AWARD_WARNING` + Odia warning (`ସ୍ଥାୟୀ ଲୋକ ଅଦାଲତ`) citing Sec 22E & *Dilip Mehta v. Rakesh Gupta* (Nov 2025), plus Regular Lok Adalat, Mediation Act 2023 (First Schedule exclusions), and Civil Court alternatives.
  - **Gate 3 (`OD_BNSS_187_479`):** Run 4 checks: *(a)* Sec 478 indigent bailable `> 7 days`; *(b)* Sec 187(3) *Vicky Kumar v. State of Odisha* (post-`2024-07-01` strict `90/60`-day clock, Day-55 alert on 10-yr max offences, `DEFAULT_BAIL_TRIGGERED_VICKY_KUMAR`); *(c)* Sec 479(1)/(2) `deathOrLifePenalty || pendingCasesCount > 1` -> `BARRED_479_2_ESCALATE_TIER1` + `TIER_1_FAST_TRACK_TRIAL_PRIORITY`; *(d)* Sec 289–293 Plea Bargaining screen (`<= 7 yrs`, non-woman/child `< 14`).
  - **Gate 4 (`IN_BNSS_531_518`):** Cross-`2024-07-01` check on `(offenceStart, offenceEnd, firDate)` -> `DUAL_REGIME_FLAG_ART20_BNSS531` + `DUAL_REGIME_ADVOCATE_REVIEW` with side-by-side IPC/BNS mappings (e.g., `IPC 498A <-> BNS 85`).
  - **Gate 5 (`SYS_TTL_GROUNDING`):** `STALENESS_WARNING_ACTIVE` when `ttlExpired == true` + strip any citation not in `allowed_citations` or uploaded source PDF text.
- **Task 2.3 — Wire `POST /api/rules/reload` in `IntakeController` & pass `OdishaStatutoryTrapsTest`:**
  - **Verify:** `mvn test -Dtest=OdishaStatutoryTrapsTest -o -B` -> Expected: `Tests run: 7, Failures: 0, Errors: 0`.

---

### Phase 3 — PDFBox Validator, Wave PDF Exporter & LSMS Packet Builder (`pdf/`)
**Goal:** Real PDF defect validation (Orissa e-Filing Rules 2024), printable Wave Cause-List PDFs, and `<= 10 MB` NALSA LSMS bundles.

- **Task 3.1 — Write Failing Validator & Exporter Tests (`OrissaEFilingValidatorTest.java`):**
  - Generate synthetic test PDFs in `@TempDir` using PDFBox 3 (one clean Verdana 12pt paginated PDF; one broken `Case#42_very_long_filename_kruti_dev.pdf` with >45-char filename, `#`, simulated Kruti Dev font/non-Verdana, missing pagination, plus an image-only PDF missing OCR text layer).
- **Task 3.2 — Implement `OrissaEFilingValidator.java`:**
  - Filename `<= 45` chars (excl. `.pdf`), forbidden symbols `["'#%]`, basename sanitization.
  - Resolve embedded `PDFont.getName()` + `FontDescriptor.getFontName()` across all pages (`LEGACY_FONT_KRUTI` for `Kruti`/`Devlys`/`Akruti`, `MISSING_VERDANA_OR_UNICODE_ODIA` for missing `Verdana`/`Noto Sans Oriya`/`Kalinga`/`Nirmala`), `TextPosition.getFontSizeInPt()` `12pt` check (`FONT_SIZE_NOT_12PT`), `PDFTextStripper` empty-text check (`MISSING_OCR_LAYER`), and bottom-margin sequential page number check (`MISSING_PAGINATION`).
- **Task 3.3 — Implement `WaveCauseListExporter.java` & `NalsaLsmsPacketBuilder.java`:**
  - Render HTML grouped `Courtroom -> 60-min Wave (10:30–16:00)` via OpenHTMLtoPDF (`<= 10 MB` guard).
  - Build `scourtapp.nic.in/lsams` JSON (`sourceMode: "SANDBOX_ADAPTER_v2026.12"`) + consolidated PDF `<= 10 MB`.
  - **Verify:** `mvn test -Dtest=OrissaEFilingValidatorTest -o -B` -> Expected: `BUILD SUCCESS`, 0 failures, generated Wave PDF passes PDFBox `PDFTextStripper` parse and LSMS PDF is `<= 10 MB`.

---

### Phase 4 — CIS Ingestion & Resilient ML Sidecar Client (`service/`, `client/`)
**Goal:** Parse 300-case Odisha CIS CSV/PDF exports with BNSS Sec 35 gates and communicate cleanly with `:8000` over HTTP.

- **Task 4.1 — Write Failing CIS & Sidecar Client Tests (`CisIngestionAndSidecarTest.java`):**
  - Test parsing [odisha_complex_300_cases.csv](file:///c:/Users/Asus/Documents/Tarikh0/fixtures/odisha_complex_300_cases.csv) (`300` total, `218` ready, `82` passover), tabular PDF fallback (`OD[A-Z]{2}\d{12}`), stage duration defaults (`6/18/15/32/40`), BNSS Sec 35 electronic police notice block, and `MockRestServiceServer` tests for `MlSidecarClient` (`/solve-waves`, `/reoptimize`, `/redact`, `/transcribe`, and `504 ProblemDetail` on timeout).
- **Task 4.2 — Implement `CisIngestionService.java` & `MlSidecarClient.java`:**
  - OpenCSV primary + PDFBox line-by-line regex fallback; persist `DocketEntity` + `CaseRecordEntity` batch in SQLite WAL; tag HRMS/NSTEP merge with `SANDBOX_ADAPTER_v2026.12`.
  - Implement typed `RestClient` calls in `MlSidecarClient` matching `contracts/sidecar_internal.schema.json`.
  - **Verify:** `mvn test -Dtest=CisIngestionAndSidecarTest -o -B` -> Expected: `BUILD SUCCESS`, 300 rows persisted and queried cleanly.

---

### Phase 5 — Persistence Orchestration & Live Odia IVR (`service/`, Controllers)
**Goal:** Replace remaining controller stubs with full database-backed services, `0`-byte POCSO audit logging, rural wave locks, and `<3s` IVR DTMF updates.

- **Task 5.1 — `WaveScheduleService.java` & `MoharirService.java`:**
  - Persist `/solve-waves` results to `wave_slots` + `dockets.metrics_json`.
  - On `/disrupt`, enforce `notified_locked == true` invariant (reject/prevent pulling locked rural waves earlier), pull standby CNRs from `moharir_checkins`, compute private Judge adjournment prompts (`CPC Order XVII Rule 1`: `>= 3`; `BNSS Sec 346(2)`: `>= 2`), and log `DISRUPTION` in `audit_logs`.
  - Implement idempotent `MoharirService.checkin` using `client_request_id` (`UNIQUE`).
- **Task 5.2 — `IntakeOrchestrationService.java`:**
  - Enforce fail-closed order: call `/redact` FIRST; if `sealedCover == true`, log `outbound_bytes = 0, egress_blocked = true` in `audit_logs` and **never** call `/transcribe`; else call `/transcribe`; evaluate all 5 gates via `StatutoryRuleEngine`; persist `IntakeTicketEntity`; build LSMS packet.
- **Task 5.3 — `IvrCallbackService.java`:**
  - Trigger outbound Twilio/Exotel call when credentials env vars (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`) are configured, or return deterministic `SANDBOX_ADAPTER_v2026.12` state otherwise.
  - On `POST /api/ivr/dtmf`, update `case_records.readiness_status` (`IVR_CONFIRMED` / `IVR_UNABLE`) in SQLite WAL, log `IVR_DTMF` to `audit_logs`, and return escaped TwiML XML.
- **Task 5.4 — Wire All 4 Controllers + End-to-End Integration Tests (`BackendEndToEndIntegrationTest.java`):**
  - **Verify:** `mvn test -o -B` -> Expected: All unit & integration suites green (`0` failures, `0` errors), including full upload -> optimize -> checkin -> disrupt -> pdf -> intake POCSO `0`-byte audit -> IVR DTMF flow.

---

### Phase 6 — Executable Fat JAR Packaging & ML Integration Handshake
**Goal:** Single-command runnable JAR (`< 400 MB` RAM) ready for ML `:8000` and future Frontend `:5173` integration.

- **Task 6.1 — Package & Verify Standalone Boot:**
  - Add `GlobalExceptionHandler` handler for `MethodArgumentNotValidException` (ensuring `@Valid` errors emit clean RFC 7807 `ProblemDetail` fields) and verify `mvn clean package -o -B` produces `backend-java/target/nyayatarang-0.1.0-SNAPSHOT.jar`.
  - Boot `java -Xmx256m -jar target/nyayatarang-0.1.0-SNAPSHOT.jar` from repo root (`NYAYATARANG_RULES_PATH=./config/rules/odisha_rules_v2026_12.yaml`) and probe `/actuator/health`, `/api/rules/reload`, `/api/dockets/upload`, `/api/moharir/validate-pdf`, and `/api/ivr/dtmf`.
  - **Verify:** `mvn clean package -B` exits `0`; live JAR responds `200 OK` on `/actuator/health` with working set `< 400 MB`.
- **Task 6.2 — ML Teammate Integration Contract (`:8000`):**
  - Confirm ML teammate implements `/health`, `/solve-waves`, `/reoptimize`, `/redact`, and `/transcribe` strictly matching [sidecar_internal.schema.json](file:///c:/Users/Asus/Documents/Tarikh0/contracts/sidecar_internal.schema.json) (`camelCase` JSON).
