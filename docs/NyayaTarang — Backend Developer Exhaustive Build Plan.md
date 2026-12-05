**ROLE PLAYBOOK 2 OF 3 · CORE JUDICIAL BACKEND** 

# **NyayaTarang — Backend Developer Plan** 

Spring Boot Gateway, SQLite WAL Persistence, Signed YAML Rules-as-Code, PDFBox Validator & IVR 

Service Port: :8080 · Calls: Python FastAPI (:8000) · Stack: Java 21 , Spring Boot, SQLite WAL, PDFBox, JUnit 5 

## **1. Mission & Legal-Engineering Guardrails** 

You own the authoritative backbone of **NyayaTarang** . Every state change persists through your Spring Boot server, every statutory gate executes deterministically inside your Java code (zero generative AI), and every official PDF output or defect check is verified by your service. Because Indian e-Courts and NIC stacks already run JVM workloads, your single executable JAR makes the institutional deployment pitch immediately credible. 

#### **Four Backend Non-Negotiables** 

- **Strict Zero-Write Boundary:** Never attempt live database writes or scraping against NIC CIS 4.0 servers (IT Act Sec 43/66/72). Ingest exported files in, and generate printable Wave Cause-List PDFs and NALSA LSMS bundles out. 

- **Zero LLM Legal Decisions:** In compliance with _Pooja Ramesh Singh v. J&K Bank_ (July 2026) and the Advocates Act (Sec 29/33/45), all eligibility, PLA waivers, custody clocks, and continuing-offence rules run strictly in your signed YAML engine—backed by a live JUnit 5 suite. 

- **Single Gateway & Clean Errors:** React calls only your : 8080 endpoints. Return structured RFC 7807 ProblemDetail errors if Python : 8000 times out or an uploaded file is malformed. 

- **Transparent Sandbox Tagging:** All HRMS e-Summons ( summon. odisha. gov. in ), NSTEP, and  NALSA LSMS  adapters  must  include  metadata  flag " sourceMode": " SANDBOX_ADAPTER_v2026. 12" . 

## **2. Tech Stack, Dependencies & SQLite WAL Setup** 

Use **Java 21 (LTS)** with Spring Boot and embedded **SQLite in WAL mode** so the entire sidecar runs with zero external database installation on legacy 8 GB RAM Ubuntu desktops. 

Page 1 of 12 

NyayaTarang — Backend Developer Exhaustive Build 

### **Core Maven Dependencies ( pom. xml )** 

<! - - Web, Bean Validation & JPA - - > org. springframework. boot: spring- boot- starter- web org. springframework. boot: spring- boot- starter- validation org. springframework. boot: spring- boot- starter- data- j pa 

<! - - Embedded Offline- First SQLite + Hibernate Community Dialect - - > org. xerial: sqlite- j dbc: 3. 49. 1. 0 org. hibernate. orm: hibernate- community- dialects <! - - Signed YAML Rules- as- Code - - > com. fasterxml. j ackson. dataformat: j ackson- dataformat- yaml <! - - CIS Parsing, Orissa e- Filing Validator & Wave PDF Export - - > org. apache. pdfbox: pdfbox: 3. 0. 3 com. opencsv: opencsv: 5. 9 

### **SQLite WAL Configuration ( application. yml )** 

SQLite supports only one concurrent writer. Enabling **Write-Ahead Logging (WAL)** and a 5-second busy timeout prevents SQLITE_BUSY errors during rapid check-ins and schedule saves. 

spring: datasource: url: j dbc: sqlite: . /data/nyayatarang. db? j ournal_mode=WAL&busy_timeout=5000&foreign_keys=ON driverclass- name: org. sqlite. JDBC hikari: maximum- pool- size: 1 # Eliminates SQLite write lock contention j pa: database- platform: org. hibernate. community. dialect. SQLiteDialect hibernate: ddl- auto: update nyayatarang: 

Page 2 of 12 

NyayaTarang — Backend Developer Exhaustive Build 

## **3. Complete Spring Boot Package Architecture** 

backend- j ava/ ├── pom. xml └── src/ ├── main/ │ ├── j ava/in/odisha/nyayatarang/ │ │ <mark>├── NyayaTarangApplication. j ava</mark> │ │ <mark>├──</mark> config/ <mark>│ │ │ ├── RestClientConfg. j ava</mark> i <mark># Typed RestClient pointing to</mark> FastAPI : 8000 │ │ │ <mark>└── GlobalExceptionHandler. j ava</mark> # <mark>RFC ProblemDetail error mapping │ │ ├── controller/</mark> │ │ │ ├── DocketController. j ava # /api/dockets/upload, /optimize, /disrupt, /pdf │ │ │ ├── IntakeController. j ava # /api/intake/evaluate, /api/rules/reload │ │ │ <mark>├── MoharirController. j ava # /api/moharir/checkin, /validate-</mark> pdf │ │ │ └── IvrController. j ava # /api/ivr/trigger, /dtmf, /{callSid} │ │ ├── domain/entity/ # JPA entities ( Docket, CaseRecord, WaveSlot, etc. ) │ │ ├── domain/dto/ # Immutable Java Records matching /contracts/ │ │ <mark>├── repository/ # Spring Data JPA repositories</mark> │ │ <mark>├──</mark> client/ <mark>│ │ │ └── MlSidecarClient. j ava # Calls /solve- waves, /reoptimize,</mark> /redact, /transcribe │ │ ├── service/ │ │ │ ├── CisIngestionService. j ava # OpenCSV + PDFBox parser + HRMS/NSTEP readiness merge │ │ │ ├── WaveScheduleService. j ava # Orchestrates MILP solve, standby pull & rural locks │ │ │ ├── IntakeOrchestrationService. j ava # Redact - > ASR - > 5- Gate YAML - > LSMS packet │ │ │ ├── MoharirService. j ava # Courtyard check- in pool + standby eligibility │ │ │ └── IvrCallbackService. j ava # Twilio/Exotel Odia IVR call + DTMF webhook │ │ <mark>├── rules/ │ │ │ ├── SignedYamlRuleLoader. j ava # SHA- 256 signature check + TTL</mark> staleness + hot reload │ │ │ └── StatutoryRuleEngine. j ava # Pure deterministic evaluator for all 5 Odisha gates 

Page 3 of 12 

NyayaTarang — Backend Developer Exhaustive Build 

│ │ └── pdf/ │ │ ├── OrissaEFilingValidator. j ava # PDFBox checker ( Verdana, Kruti Dev, filename, pages) │ │ ├── WaveCauseListExporter. j ava # OpenHTMLtoPDF Wave Cause- List PDF generator │ │ └── NalsaLsmsPacketBuilder. j ava # Schema- exact LSMS JSON + <=10 MB PDF packet │ └── resources/ │ ├── application. yml 

Page 4 of 12 

NyayaTarang — Backend Developer Exhaustive Build 

## **4. Local SQLite WAL Database Schema** 

Design six clean tables with explicit foreign keys so every schedule change, redaction event, and consent decision leaves an auditable trail per Kerala HC's July 2025 AI Policy. 

|**Table**|**Columns & Keys**|**Operational Role**|
|---|---|---|
|dockets|id ( PK), schedule_date, district_name,<br>source_filename, total_cases,ready_count,<br>solve_time_ms,<br>metrics_json, created_at|Tracks each imported<br>CIS cause-list batch and<br>solver benchmark<br>metrics.|
|case_records|cnr ( PK), docket_id ( FK), court_id,case_type,<br>stage, advocate_id,urgency_tier ( 1. . 3),<br>est_mins,needs_j ail_vc, readiness_status,<br>passover_reason, adj ournments_used|Normalized cases ready<br>forMILP optimization or held<br>inLawazima pass-over.|
|wave_slots|id ( PK), docket_id ( FK), cnr ( FK),court_id,<br>wave_index ( 0. . 5),wave_label, notified_locked<br>( bool),<br>status|Stores live wave assignments;<br>notified_locked=trueprevents<br>pulling rural waves<br>earlier.|
|moharir_checkin<br>s|id ( PK), cnr ( FK), clerk_welfare_id,party_present,<br>witness_present,checked_in_at|<br>Populates eligible courtyard<br>standby pool for intra-day<br>rolling pull.|
|intake_tickets|ticket_id ( PK), channel, sealed_cover( bool),<br>eligibility_status, gates_j son,pla_consent_logged<br>, rule_bundle_hash,<br>created_at|Stores DLSA triage tickets,<br>deterministic rule verdicts, and<br>consent timestamps.|
|audit_logs|id ( PK), event_type, ref_id,outbound_bytes,<br>egress_blocked,payload_summary, created_at|Tamper-evident proof of0<br>bytescloud egress on<br>POCSO dockets and rule<br>reloads.|



## **5. Deep Dive: Signed YAML Rules-as-Code Engine** 

Store statutory constants outside compiled code in odisha_rules_v2026_12. yaml . On startup (and on POST /api/rules/reload ), SignedYamlRuleLoader computes the file's SHA-256 digest, compares it against the signed hash file, and checks whether exceeds LocalDate. now( ) last_verified + verification_ttl_days . If expired, every response ttlExpired: true returns to trigger the Frontend's unskippable amber Staleness Warning. 

Page 5 of 12 

NyayaTarang — Backend Developer Exhaustive Build 

### **Exact Deterministic Logic for All 5 Statutory Traps** 

|**Gate & Rule ID**<br>**1 . Eligibility &**<br>**Scrutiny**<br>OD_LSA_SEC12_R<br>16|**Deterministic Evaluation Logic in Java**<br>IfinCustody == true→bypass merits,<br>route to Duty Counsel / LADCS / round-<br>robin Bar roster. Else check Section 1 2<br>categories (Woman, Child <1 8, SC/ST,<br>PwD, Workman) OR**Odisha Rule 16(2)**<br>exemptions (age > 60, Transgender,<br>HIV/AIDS) ORannualIncome <= 300000<br>. If eligible, generate Sec 1 3(2) income<br>affidavit and setnextStep =<br>" REG_7_SCRUTINY_COMMITTEE" (Sec 1 3(1 )).<br>Neverauto-reject on merits.|**JUnit 5 Demo Test Fixture**<br>64-year-old Odisha applicant earning<br>₹4,50,000/yr →<br>ELIGIBLE_RULE_16_2_EXEMPT +<br>routed to Reg 7 Scrutiny Committee.|
|---|---|---|
|**2. PLA Non-**<br>**Appealability**<br>IN_LSA_SEC22E_<br>PLA|If dispute is a Public Utility Service (electricity,<br>water, transport, telecom, insurance,<br>hospital) ANDclaimAmount <= 10000000<br>(₹1 Cr): block direct PLA filing until<br>plaConsentLogged == true. Emit<br>NON_APPEALABLE_AWARD_WARNING<br>citing<br>Sec 22E &_Dilip Mehta v. Rakesh Gupta_(Nov<br>2025), alongside Regular Lok Adalat, Mediation<br>Act 2023 (checking First Schedule exclusions),<br>and Civil Court alternatives.|₹4,20,000 electricity billing dispute<br>without consent→<br>BLOCKED_PENDING_SEC22E_CONSE<br>NTwith Odia warning prompt.|
|**3. Custody &**<br>**Default Bail**<br>OD_BNSS_187_47<br>9|Run 4 parallel checks: (a) Sec 478 bailable<br>indigent >7 days; (b) Sec 1 87(3)_Vicky Kumar_<br>_v. State of Odisha_(Nov 2025): iffirDate >=<br>2024- 07- 01, enforce strict**90/60-day**clock<br>(repealing Odisha's old 1 20-day rule; fire<br>Day-55 alert on 1 0-year max offences); (c)<br>Sec 479(1 ):<br>if deathOrLifePenalty | |<br>pendingCasesCount > 1, mark<br>**BARRED_SEC_479_2**and escalate to**Tier-1**<br>**Fast-Track Trial Priority**; (d) Sec 289–293<br>Plea Bargaining screen (≤7 yrs, non-<br>woman/child<1 4).|Fixture A: Post-July 2024 Balasore<br>cyber-fraud undertrial on Day 91→<br>DEFAULT_BAIL_TRIGGERED_VICKY<br>_KUMAR.<br>Fixture B: Dual-FIR undertrial →<br>BARRED_479_2_ESCALATE_TIER1.|
|**4. Continuing**<br>**Offences**<br>IN_BNSS_531_51<br>8|Evaluate ( offenceStart, offenceEnd,firDate)<br>against 2024- 07- 01. IfoffenceStart < 2024-<br>07- 01 && offenceEnd >= 2024- 07- 01OR<br>offenceEnd < 2024- 07- 01 && firDate<br>>= 2024- 07- 01, emit<br>DUAL_REGIME_ADVOCATE_REVIEWwith side-|_Streedhan_/cruelty complaint spanning<br>March 2024 to October 2024→<br>DUAL_REGIME_FLAG_ART20_BNSS5<br>31.|



Page 6 of 12 

NyayaTarang — Backend Developer Exhaustive Build 

|**Gate & Rule ID**|**Deterministic Evaluation Logic in Java**|**JUnit 5 Demo Test Fixture**|
|---|---|---|
|**5. Staleness &**|Check<br>i|Rule fixture with last_verified:2025-|
|**Grounding**|ChronoUnit. DAYS. between( lastVerified,|01- 01andttl: 90→|
|SYS_TTL_GROUND|today) > ttlDays. Strip any citation string|STALENESS_WARNING_ACTIVE.|
|ING|returned by upstream text tools that does not<br>exist in the signed YAMLallowed_citationsset<br>or uploaded source PDF.||



## **6. Deep Dive: PDF Tooling, CIS Ingestion & Live IVR** 

### **A. Orissa e-Filing Defect Validator ( OrissaEFilingValidator. java )** 

Implements real programmatic checks using **Apache PDFBox 3.x** against the Orissa District Court e-Filing Rules, 2024: 

1. **Filename Rules:** Reject filenames >45 characters (excluding 

1. **Filename Rules:** Reject filenames >45 characters (excluding . pdf ) or matching regex ["' #%] . 2. **Font & Legacy Odia Detection:** Iterate PDPage. getResources( ) . getFontNames( ) across all pages. Flag any embedded font containing Kruti , Devlys , or Akruti as a **Legacy NonUnicode Font Violation** ; warn if standard body font lacks Verdana / Unicode Odia ( Noto Sans Oriya , Kalinga , Nirmala ). 

3. **Text & Pagination Check:** Use to verify extractable text (flagging un-OCR'd PDFTextStripper image-only scans lacking PDF/A text layer) and check bottom margin lines for sequential page numbering. 

### **B. CIS Ingestion & Wave Cause-List Export** 





**CIS Parser:** Accept standard CSV ( OpenCSV ) and tabular cause-list PDFs ( PDFTextStripper with CNR regex OD[ A- Z] {2}\d{12} ). Normalize missing durations using stage defaults (Appearance: 6 min, Bail: 1 8 min, Charge: 1 5 min, Evidence: 32 min, Final Args: 40 min) and apply Readiness Gate filters (blocking BNSS Sec 35 electronic police notices). 

**Wave PDF & NALSA LSMS Packet:** Render a clean tabular HTML template grouped by Courtroom → 60-min Wave ( 10: 30 – 16: 00 ) into a crisp downloadable PDF via openhtmltopdfpdfbox . For Legal Aid intake, emit a schema-exact JSON + consolidated PDF capped strictly at **≤1 0 MB** mapped to scourtapp. nic. in/lsams . 

### **C. Feature-Phone Missed-Call Callback IVR** 



Expose POST /api/ivr/trigger to initiate an outbound Twilio/Exotel voice call to a judge's phone number on stage. Play a clear Odia wave announcement (using a pre-generated Bulbul Odia MP3 hosted on your local tunnel/ngrok or Twilio Say fallback) prompting _"Press 1 to confirm_ 

POST /api/ivr/dtmf 

1 

Page 7 of 12 

NyayaTarang — Backend Developer Exhaustive Build 

_attendance, Press 2 ifunable to attend."_ 



Expose 

as the webhook receiver. When the judge , update the presses 

case's Readiness Gate status in SQLite immediately so the Frontend reflects **IVR Confirmed** within 3 seconds. 

Page 8 of 12 

NyayaTarang — Backend Developer Exhaustive Build 

## **7. 36-Hour Backend Execution Schedule** 

|**Hours**|**Milestone**|**Concrete Tasks & Verification**|
|---|---|---|
|**Hours 0–3**|Scaffold, SQLite & Contracts|Generate Spring Boot project, configure SQLite WAL +<br>SQLiteDialect, commit Java Record DTOs matching<br>contracts/, and return stubbed JSON on all 7 endpoints so<br>Frontend can test connectivityearly.|
|**Hours 3–10**|Signed YAML Rules + JUnit 5|Author odisha_rules_v2026_12. yaml+ SHA-256 hash,<br>implement SignedYamlRuleLoaderand all 5 gates in<br>StatutoryRuleEngine, and pass all 5 adversarial tests in<br>OdishaStatutoryTrapsTest. j ava.|
|**Hours 10–16**|CIS Parser & PDFBox<br>Tooling|CompleteCisIngestionService,OrissaEFilingValidator<br>(test against a deliberately broken Kruti Dev / long-filename<br>PDF),WaveCauseListExporter, and<br>NalsaLsmsPacketBuilder.|
|**Hours 16–22**|Python Sidecar Integration|WireMlSidecarClient(SpringRestClient) to FastAPI<br>: 8000. Verify full persistence loop: upload 300-case CSV→<br>call/solve- waves→persist waves→trigger/disrupt<br>respectingnotified_locked→persist POCSO0 bytesaudit<br>log.|
|**Hours 22–28**|Live Odia IVR & Hardening|Wire Twilio/Exotel outbound call + ngrok webhook for DTMF<br>1/2. AddSANDBOX_ADAPTERtags on<br>HRMS/NSTEP/LSMS DTOs. Test error recovery if Python<br>sidecar restarts.|
|**Hours 28–36**|Freeze, Package & Rehearse|Build fat JAR (mvn clean package), confirm single-<br>command boot in rootstart. sh, and prepare terminal<br>commandmvn test -Dtest=OdishaStatutoryTrapsTestfor<br>live Minute 2:00stage execution.|



Page 9 of 12 

NyayaTarang — Backend Developer Exhaustive Build 

NyayaTarang’s backend runs on a **Java / Spring Boot** primary server (:8080) that owns all public APIs, local persistence, deterministic statutory rules, PDF tooling, and IVR webhooks— communicating internally with a lightweight **Python / FastAPI** sidecar (:8000) managed by the AI/ML developer. 

|**Primary Back**|**end Stack (Spring Boot — :8080)**||
|---|---|---|
|**Layer**|**Technology / Library**|**Role in NyayaTarang**|
|**Language &**<br>**Runtime**|**Java 21 LTS**or**Java 25 LTS**|Stable, low-overhead JVM runtime suited for<br>legacy Ubuntu taluka PCs and NIC e-Courts<br>environments.|
|**Web**<br>**Framework**|**Spring Boot 4.2.0**(or**4.1.3**)|Main REST API gateway (spring-boot-starter-<br>web, validation, actuator) and fluent RestClient<br>bridge to the Python sidecar.|
||**SQLite (WAL Mode)**via**slite-jdbc**|Zero-setup, offline-first local storage for dockets,|
|**Database &**<br>**ORM**|**q**<br>**3.54.1.0**+**Spring Data JPA**<br>(hibernate-community-dialects)|wave plans, check-ins, and audit logs. Swaps<br>cleanly to**PostgreSQL**for District Digitization<br>Hub sync.|
|**Rules-as-**<br>**Code Engine**|**Jackson YAML**(jackson-dataformat-<br>yaml) + java.security.MessageDigest<br>(SHA-256)|<br> <br>Loads cryptographically signed, effective-dated<br>Odisha statutory YAML bundles and enforces<br>verification TTL staleness warnings.|
|||Parses CIS CSV/Excel/PDF cause lists and|
|**CIS Parsing &**<br>**Defect**<br>**Validation**|<br>**Apache PDFBox 3.0.8**+**OpenCSV**<br>+**Apache POI**|powers the**Orissa e-Filing Defect Validator**<br>(checking Verdana 12-pt, Unicode Odia vs. Kruti<br>Dev, filenames up to 45 chars, and forbidden<br>symbols).|
|**PDF Export**|**OpenHTMLtoPDF**(openhtmltopdf-<br>pdfbox)|Generates printable Wave Cause-List PDFs and<br>consolidated NALSA LSMS application packets<br>(under 10 MB).|
|**Telephony /**<br>**IVR**|**Twilio**or**Exotel Java SDK**|Places missed-call Odia/Santali IVR callbacks<br>and handles DTMF (1/2) attendance<br>confirmation webhooks.|
|**Build &**<br>**Testing**|**Maven**(or Gradle) +**JUnit 5**|Packages a single executable JAR with fast<br>startup and runs the live statutory-trap test suite<br>(OdishaStatutoryTrapsTest).|



#### **Companion AI/ML Sidecar (Python — :8000)** 

Spring Boot calls this internal local service over HTTP so React only ever talks to :8080: 

- **API Server:** Python 3.11+ with **FastAPI** and **Uvicorn** . 

- **Wave Scheduler: HiGHS** (scipy.optimize.milp) or **Google OR-Tools (CP-SAT)** for 10-court wave optimization and intra-day standby pulls. 

- **Privacy Air-Gap: Microsoft Presidio** + **spaCy** powering the fail-closed, 0 bytes outbound "Nipun-Safe" redaction proxy. 

- **Vernacular Speech & OCR: Sarvam AI** / **Azure Speech** for diarized Odia/Santali audio with 5-second playback timestamps, plus an Odia glyph-confusion highlighter. 

Issues fall into two buckets: **technical traps that can break your 36-hour hackathon build/demo** , and **real-world judicial/operational risks** that judges will grill you on during Q&A. 

#### **1. Hackathon Build** **<u>& Demo Issues (Engineering Risks)</u>** 

|**Potential Issue**|**Why It Happens**|**Concrete Solution**|
|---|---|---|
|**SQLite**<br>**SQLITE_BUSY write**<br>**locks**|Spring Boot's default<br>HikariCP opens up to 10<br>concurrent connections,<br>causing lock errors during<br>rapid check-ins, wave<br>saves, and audit logging.|Enable WAL mode (PRAGMA<br>journal_mode=WAL;), set<br>busy_timeout=5000, and cap Spring Boot's<br>datasource pool to**maximum-pool-size: 1**<br>for SQLite.|
|**MILP Solver returns**|A single lawyer is assigned|Add**soft overflow/deferral slack variables**|



Page 10 of 

NyayaTarang — Backend Developer Exhaustive Build 

|**Potential Issue**|**Why It Happens**|**Concrete Solution**|
|---|---|---|
|**Infeasible**|more cases than available<br>waves, or more than 3 Jail-<br>VC cases exist in a single<br>remaining wave during<br>chaos injection.|with heavy objective penalties so the solver<br>always returns a valid schedule (flagging<br>overflow cases to an "Unallocated / Next-<br>Day" bucket instead of crashing), and<br>enforce hard CPU time caps (1.5 s initial, 0.5<br>s re-optimize).|
|**Spring Boot ↔**<br>**FastAPI contract**<br>**breaks**|Java uses camelCase while<br>Python/Pydantic uses<br>snake_case; cold-starting<br>spaCy/Presidio on the first<br>request times out Spring's<br>RestClient.|Lock shared sample JSONs in a contracts/<br>folder at Hour 0, map casing explicitly via<br>Jackson/Pydantic aliases, pre-load Presidio<br>+ spaCy inside FastAPI's lifespan startup<br>hook, and set a 10-second RestClient read<br>timeout.|
|**PDFBox fails on**<br>**messy cause-list**<br>**PDFs**|Real district court cause-list<br>PDFs have inconsistent<br>column spacing, multi-line<br>rows, and broken table<br>borders.|Use**CIS CSV/Excel export**as the primary<br>clean ingestion path, keep PDF text<br>extraction wrapped in tolerant line-by-line<br>regex fallbacks, and test your e-Filing Defect<br>Validator on real embedded Unicode Odia<br>vs. Kruti Dev test PDFs beforehand.|
|**Stage demo**<br>**disasters (Wi-Fi**<br>**drop, IVR trial**<br>**restrictions, API**<br>**latency)**|Hackathon Wi-Fi fails under<br>load; Twilio/Exotel trial<br>accounts reject unverified<br>phone numbers; external<br>ASR APIs spike in latency.|Keep the React PWA offline-capable<br>(IndexedDB), pre-verify 2–3 team/demo<br>phone numbers in Twilio/Exotel before Hour<br>24, cache one real Odia ASR response<br>locally as an automatic offline fallback, and<br>record a 60-second backup clip of the live<br>IVR call.|
|**Scope creep across**<br>**3 developers**|Trying to build auth flows,<br>admin panels, or custom<br>OCR training eats time<br>needed for core engines.|Hardcode simple role-switcher tabs (Judge /<br>Clerk / DLSA / Moharir) instead of building<br>JWT login, freeze features at Hour 30, and<br>keep one root start.sh script that boots<br>:8000, :8080, and :5173 together.|



#### **2. Real-World Deployment & Judge Q&A Issues (Institutional Risks)** 

#### **1. Missing CIS 4.0 Write APIs & IT Act Liability** 

- **The Issue:** Odisha's 320 court establishments run CIS 4.0 tightly integrated with internal platforms like NJDG, ICJS, and e-Filing 3.0—not open third-party write APIs. Attempting automated writes or scraping breaches court security and invites IT Act liability, while manual re-typing creates double data entry that clerks immediately abandon. 

- **The Solution:** Operate strictly as a **zero-write sidecar** . Ingest native daily CIS CSV/Excel/PDF exports at 5:00 PM, enrich with read-only readiness signals (HRMS e- Summons, NSTEP), and export Judge-approved Wave PDFs, Bench Clerk clipboard templates, and schema-mapped NALSA LSMS packets. 

#### **2. Local Bar Resistance & Work Abstentions** 

- **The Issue:** District Bar Associations hold real veto power—Orissa High Court annual data previously showed local Bar abstentions costing an average of **15.69 working days per year** across district courts. Tools that publicly score lawyers on adjournments or threaten privatepractice incomes trigger immediate boycotts. 

- **The Solution:** Align with Bar incentives. Use the MILP clustering penalty to eliminate simultaneous cross-court clashes and compress lawyers' waiting blocks; keep statutory adjournment counters (CPC Order XVII / BNSS Sec 346) **private on the Judge's screen** ; keep legal-aid routing LADCS-agnostic with a transparent round-robin Bar roster; and win over courtyard _moharirs_ via free e-Filing defect validation. 

#### **<u>3. Legacy Taluka Hardware & Unstable Rural Networks</u>** 

Page 11 of 

NyayaTarang — Backend Developer Exhaustive Build 

   - **The Issue:** Many taluka courts run low-RAM Linux desktops with zero GPUs alongside frequent power or WAN drops. Deploying local multi-billion-parameter LLMs or heavy OCR pipelines on courtroom PCs freezes CIS 4.0. 

   - **The Solution:** Enforce a **CPU-only, offline-first courtroom footprint** (under 400 MB RAM peak using SQLite WAL + HiGHS MILP + deterministic YAML rules). Commit check-ins and schedule edits locally first, and offload heavy Odia/Santali ASR and OCR on _pre-redacted, non-sensitive_ files asynchronously to Odisha's existing District Digitization Hubs. 

**4. Noisy Rural Odia/Tribal Audio, OCR Errors & AI Hallucinations** 

   - **The Issue:** Rural Odia recordings suffer heavy background noise and high speech-recognition word error rates, Odia OCR frequently drops conjuncts and confuses vowel marks, and generative legal AI systems still face high error rates from legal jargon complexity, jurisdictional ambiguity, and context misunderstanding—while Indian courts enforce zero tolerance for fabricated citations. 

   - **The Solution:** Enforce a strict **neuro-symbolic boundary** . Never let raw ASR, OCR, or an LLM determine legal eligibility, custody clocks, or citations. Pair diarized Odia/Santali ASR with **5-second click-to-play audio anchors** and OCR glyph-confusion highlighting for human verification, and execute all five statutory gates inside a **SHA-256 signed YAML Rules-asCode engine** with automatic expiration (TTL) staleness banners. 

**5. Survivor Identity Leaks (POCSO / BNS Sec 72 /** **_Nipun Saxena_ )** 

   - **The Issue:** Simply masking a survivor's name fails legally if indirect identifiers—village ( _mouza_ ), local high school, or parent's occupation—leak to cloud AI endpoints. 

   - **The Solution:** Run a **fail-closed, on-premises Microsoft Presidio proxy** with custom Odisha recognizers (Aadhaar, CNR, _mouza/khata/plot_ , Odia/English kinship and school cues). When POCSO, BNS 64–79, JJ Act, or matrimonial flags fire, trigger **Sealed-Cover Mode** , scrubbing indirect clues and hard-blocking all outbound external traffic (0 bytes egress). 

**6. Rural Litigant Exclusion & Unfair "Absent" Markings** 

   - **The Issue:** WhatsApp-only notifications exclude rural and elderly litigants using basic keypad phones, and dynamically pulling a hearing earlier than announced causes innocent villagers waiting outside to be marked absent. 

   - **The Solution:** Pair **missed-call callback IVR** in Odia/Santali (using simple 1/2 keypad confirmations) with **courtyard** **_moharir_ check-ins** for standby pools—and enforce a hard solver lock so an already-notified rural wave **can never move earlier** . 

**7. Legal-Aid Quality vs. Software Limits** 

   - **The Issue:** Software alone cannot fix judicial vacancies, inadequate panel-advocate honorariums, or reluctant witness attendance—structural bottlenecks that drive long-term pendency. 

   - **The Solution:** Be transparent with judges: position NyayaTarang as a **throughput and readiness multiplier** (eliminating avoidable dead bench minutes, filing rejections, and missed statutory bail deadlines) designed to fit cleanly inside existing e-Courts Phase III and OSLSA workflows, not a magic wand for judge vacancies. 

Page 12 of 

NyayaTarang — Backend Developer Exhaustive Build 

