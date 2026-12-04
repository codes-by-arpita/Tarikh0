ROLE PLAYBOOK 1 OF 3 · FRONTEND ENGINEERING 

# NyayaTarang — Frontend Developer Plan 

Offline-First Judicial PWA, Wave Control Room, Vernacular Audio Anchors & Moharir Console 

Service Port: :5173 · Talks Exclusively To: Spring Boot (:8080) · Stack: React 19, TypeScript, Vite, Tailwind v4, IndexedDB 

## 1. Mission & Architectural Boundaries 

You own the entire human surface of NyayaTarang. Your interface will be evaluated simultaneously by engineers checking live responsiveness and by judicial/legal reviewers checking institutional realism. Every screen must feel like a high-clarity courtroom utility built for legacy 8 GB RAM Ubuntu taluka desktops and low-end mobile browsers—never like a flashy AI wrapper. 

#### Four Frontend Non-Negotiables 

- Single Gateway Rule: Never call the Python FastAPI service ( :8000 ) directly. Every HTTP request targets Spring Boot ( http://localhost:8080/api/... ) so CORS, persistence, and error handling remain centralized. 

- Offline-First Resilience: Courtroom schedules and Moharir check-ins must survive a sudden Wi-Fi disconnect during the live demo using vite-plugin-pwa + IndexedDB local snapshots. 

- Zero "Mock-Button Theater": Keep a persistent Honesty Ledger status indicator in the header distinguishing live local engines (HiGHS Solver, YAML Rules Engine, Presidio Proxy, PDFBox Validator) from NIC-gated feeds explicitly badged SANDBOX ADAPTER — SCHEMA v2026.12 . 

- No Unrequested Visual Clutter: Use clean typography, restrained judicial colors (slate, white, deep teal, amber/crimson only for genuine statutory alerts), compact filter controls, and zero artificial animations that slow down 300-case grids. 

## 2. Tech Stack, Exact Dependencies & Setup 

Keep the dependency tree lean so builds stay under 3 seconds and browser memory remains low on courtroom hardware. 

|Package|Purpose|Implementation Notes|
|---|---|---|
|react ,<br>react-dom(v19),|Core SPA framework|Strict TypeScript mode enabled; mirror shared JSON|
|typescript||contracts in<br>src/types/contracts.ts .|
|vite+|Build tool & utility styling|Use Vite dev proxy (<br>/api→|
|@tailwindcss/vite||http://localhost:8080 ) to eliminate local|
|(Tailwind v4)||CORS friction.|



Page 1 of 7 

NyayaTarang — Frontend Developer Exhaustive Build Plan 

|Package|Purpose|Implementation Notes|
|---|---|---|
|vite-plugin-pwa|Service Worker &<br>installable PWA|Use<br>registerType: 'autoUpdate'and<br>--<br>legacy-peer-depsif npm flags React 19 peer<br>ranges; register via<br>virtual:pwa-registerin<br>main.tsx .|
|dexie(or<br>idb )|IndexedDB offline store|Caches latest optimized wave schedule, court list,<br>and offline Moharir check-in queue when network<br>drops.|
|lucide-react|Crisp monochrome icons|Use selectively for status indicators (lock, shield,<br>audio play, file check, warning triangle).|
|react-router-dom|Role console navigation|Four clean routes:<br>/waves ,<br>/intake ,<br>/moharir , and<br>/display(full-screen corridor<br>board).|



### Vite Proxy & PWA Bootstrap ( vite.config.ts ) 

import { defineConfig } from 'vite'; import react from '@vitejs/plugin-react'; import tailwindcss from '@tailwindcss/vite'; import { VitePWA } from 'vite-plugin-pwa'; export default defineConfig({ plugins: [ react(), tailwindcss(), VitePWA({ registerType: 'autoUpdate', manifest: { name: 'NyayaTarang Courtroom Sidecar', short_name: 'NyayaTarang', theme_color: '#0f4c5c', background_color: '#ffffff', display: 'standalone' } }) ], server: { port: 5173, proxy: { '/api': 'http://localhost:8080' } } }); 

## 3. Complete Frontend Folder Structure 

Organize code by judicial console rather than dumping everything into one giant component folder. Build against src/mocks/ during Hours 0–16, then flip a single environment variable ( VITE_USE_MOCKS=false ) at Hour 16. 

Page 2 of 7 

NyayaTarang — Frontend Developer Exhaustive Build Plan 

frontend/ ├── public/ │ ├── pwa-192x192.png & pwa-512x512.png │ └── sample_audio/               # Fallback demo Odia/Santali WAV clips for audio anchor testing ├── src/ │ ├── main.tsx                    # React 19 root + registerSW({ immediate: true }) │ ├── App.tsx                     # Router, persistent TopNav, Offline Banner & Honesty Ledger Drawer │ ├── types/ │ │ └── contracts.ts            # Exact TS interfaces mirroring /contracts/*.schema.json │ ├── services/ │ │ ├── apiClient.ts            # Fetch wrapper, ProblemDetail parser, VITE_USE_MOCKS switch │ │ ├── offlineDb.ts            # Dexie IndexedDB schema (cachedSchedules, pendingCheckins) │ │ ├── docketApi.ts            # Upload CIS CSV/PDF, optimize waves, inject disruption, PDF URL │ │ ├── intakeApi.ts            # Audio/text intake evaluation, rule reload, IVR callback trigger │ │ └── moharirApi.ts           # Bulk check-in + Orissa e-Filing PDF defect validation │ ├── mocks/ │ │ ├── mockWaveSchedule.ts     # Realistic 300-case / 10-court mock payload for Hours 0-16 │ │ ├── mockTriageCases.ts      # All 5 statutory trap fixtures + POCSO 0-byte proxy trace │ │ └── mockDefectReport.ts     # Sample Kruti Dev / filename violation defect response │ ├── components/ │ │ ├── layout/ │ │ │ ├── TopNav.tsx          # Role switcher, Online/Offline pill, Honesty Ledger toggle │ │ │ └── HonestyLedgerModal.tsx  # Live Engine vs. SANDBOX ADAPTER transparency table │ │ ├── waves/ │ │ │ ├── CisUploadBar.tsx    # Drag-and-drop CSV/PDF upload + "Optimize Waves" CTA │ │ │ ├── ImpactMetricStrip.tsx   # Static vs. Greedy vs. MILP comparison strip │ │ │ ├── WaveGrid.tsx        # 6-column Bailey-Welch wave grid (10:30 to 16:00) │ │ │ ├── CaseCard.tsx        # Compact CNR, stage, tier badge, VC icon, rural lock icon │ │ │ ├── ChaosControlPanel.tsx   # Inject overrun / HRMS reschedule / early finish + Standby pull │ │ │ └── PrivateBenchPrompt.tsx  # Judge-only CPC Order XVII / BNSS 346(2) reminder strip │ │ ├── intake/ │ │ │ ├── AudioAnchorPlayer.tsx   # HTML5 audio + click-to-seek 5-second fact snippet buttons │ │ │ ├── IntakeForm.tsx      # Citizen/PLV structured inputs + audio upload ~~+ preset trap loader~~ 

Page 3 of 7 

NyayaTarang — Frontend Developer Exhaustive Build Plan 

## 4. Exact TypeScript API Contracts ( src/types/contracts.ts ) 

Freeze these interfaces with Backend and AI/ML in Hour 0–3. Every field name must match Spring Boot DTOs verbatim. 

|Endpoint|Request Payload|Key UI-Bound Response Fields|
|---|---|---|
|POST<br>/api/dockets/upload|FormData :<br>file(CIS<br>CSV/PDF), optional<br>hrmsFeed<br>JSON|docketId ,<br>totalCases ,<br>readyCount ,<br>passoverCount ,<br>adapterBadge|
|POST<br>/api/dockets/{id}/opt<br>imize|{ tierWeights, vcBoothCap,<br>waveBufferRatio: 1.10 }|solveTimeMs ,<br>metrics<br>(static/greedy/milp clashes,<br>hoppingBlocks, effectiveHearings,<br>avgWaitMins),<br>waves[] ,<br>passoverCases[] ,<br>pdfDownloadUrl|
|POST<br>/api/dockets/{id}/dis<br>rupt|{ type:<br>'OVERRUN'|'HRMS_RESCHEDULE'<br>|'EARLY_FINISH', courtId,<br>deltaMins, standbyCnr? }|reoptTimeMs ,<br>pulledStandbyCnr ,<br>lockedRuralCount ,<br>updatedWaves[] ,<br>changeLog[]|
|POST<br>/api/intake/evaluate|FormData :<br>audio? ,<br>rawText ,<br>language ,<br>age ,<br>annualIncome ,<br>category ,<br>claimAmount ,<br>custodyDays ,<br>multiCase ,<br>offenceStart ,<br>offenceEnd ,<br>firDate|ticketId ,<br>sealedCover ,<br>redactionTrace(<br>maskedText ,<br>entitiesRemoved[] ,<br>outboundBytes ,<br>egressBlocked ),<br>transcriptSegments[] ,<br>audioAnchors[] ,<br>gates[] ,<br>ttlExpired ,<br>ruleBundleHash ,<br>lsmsPacketUrl|
|POST<br>/api/moharir/checkin|{ clerkWelfareId, cnrs[],<br>witnessPresent,<br>partyPresent }|checkedInCount ,<br>standbyEligibleCnrs[] ,<br>timestamp|
|POST<br>/api/moharir/validate<br>-pdf|FormData :<br>file(PDF)|filename ,<br>passed ,<br>defects[]<br>(<br>ruleCode ,<br>severity ,<br>message ,<br>pageNumbers[] )|
|POST|{ phoneNumber, cnr,|callSid ,<br>status ,|
|/api/ivr/trigger|waveLabel, language:<br>'or'|'sat' }|dtmfResponse?(poll<br>GET<br>/api/ivr/{callSid}every 3 s)|



Page 4 of 7 

NyayaTarang — Frontend Developer Exhaustive Build Plan 

## 5. Exhaustive Screen-by-Screen UI Blueprint 

### Screen 1: Judge & Bench Clerk Wave Console ( /waves ) 

- Top Action Ribbon: CIS CSV/PDF file uploader (plus a quick "Load Khordha 300-Case Complex" button for stage speed), compact dropdowns for Courtroom Filter (All 10 Courts / Court 1–10) and Priority Tier (All / Tier 1 / Tier 2 / Tier 3), and primary CTA Optimize Waves. 

- Before-vs-After Impact Strip: Single clean row of 4 high-signal KPI cells—never stacked dashboards—comparing Static vs. Greedy vs. NyayaTarang: (1) Advocate Clashes: 42.1 → 0.0 (noting Greedy worsens to 63.7 ), (2) Advocate Hopping Blocks: 181 → 95 (−47.5%) , (3) Effective Hearings: 145.7 → 182.4 (+25.2%) , (4) Avg Litigant Wait: 115.5 → 22.6 min (−80.4%) + live CPU solve latency badge (e.g., 1,140 ms ). 

- 6-Column Bailey-Welch Wave Grid: Columns for 10:30 , 11:30 , 12:30 , 14:00 , 15:00 , 16:00 . Each column header displays packed duration vs. 66-min buffer (e.g., 62 / 66 min ) and 

- Jail-VC slot usage ( 2 / 3 booths ). Each compact case card displays CNR, case type, stage, primary advocate ID, Tier 1/2/3 tag, VC icon if applicable, and a Rural Wave Locked padlock icon indicating its start time cannot move earlier. 

- Administrative Pass-Over Drawer: Collapsible bottom/side drawer listing cases held back by the Readiness Gate (unserved summons, HRMS police reschedule, or uncured e-Filing defects) with exact statutory reason (including BNSS Sec 35 electronic-notice warnings). 

- Mid-Day Chaos & Standby Controls: Three clean trigger buttons for the live demo: (a) Inject HRMS Police Reschedule (badged SANDBOX ADAPTER ), (b) Bail Overrun +25 min (Court 3), and (c) Early Wave Finish (Court 2) → Pull Standby. Clicking Pull Standby lists only Moharir-checked courtyard cases, executes /disrupt , highlights newly moved afternoon cases with a subtle teal left border, and displays re-optimization latency ( ~538 ms ). 

- Private Bench-Only Prompt: A collapsible judge-view strip inside each case detail showing CPC Order XVII Rule 1 (adjournments used out of 3) and BNSS Sec 346(2) (out of 2), explicitly labeled "Private Judicial Prompt — Not Shared on Public/Bar Views." 

### Screen 2: DLSA Vernacular Intake & 5-Gate Rule Inspector ( /intake ) 

- Preset Demo Fixture Selector: One-click loader tabs for all 5 adversarial statutory traps plus the POCSO Sealed-Cover scenario so the presenter never types long forms under stage pressure, alongside full manual form inputs and audio upload. 

- Odia/Santali Audio Anchor Player: Renders the diarized transcript with speaker labels and highlights extracted facts (income, date, offence, custody days) as clickable chips. Clicking any chip invokes audioRef.current.currentTime = anchor.startSec and plays the exact 5- second audio window so a Front Office clerk verifies noisy ~35% WER speech before submission. Also highlights flagged Odia OCR glyph confusions ( ଥ/ୁ ଥ} , ra-phala) in amber underline with a permanent disclaimer: "Working Triage Aid Only — Not a Certified Translation." 

- Unskippable TTL Staleness Banner: Whenever ttlExpired === true , lock the top of the Rule Inspector with a crisp amber warning citing the expired rule ID, last verified date, and a Reload Signed YAML Bundle button. 

Page 5 of 7 

NyayaTarang — Frontend Developer Exhaustive Build Plan 

- 5 Deterministic Gate Cards: Structured verdict cards showing exact statutory citation, YAML rule hash, and action: (1) Sec 12 + Odisha Rule 16(2) eligibility + Reg 7 Scrutiny Committee routing (never "Auto-Rejected"), (2) PLA Sec 22E non-appealability modal with side-by-side Odia/English comparison (PLA vs. Regular Lok Adalat vs. Mediation Act 2023 vs. Civil Court) requiring explicit consent checkbox + audio playback, (3) 4-track Custody Radar (*Vicky Kumar* 90/60-day clock vs. BNSS Sec 479(2) multi-case bar → Tier-1 Trial Priority), (4) IPC/BNS Continuing Offence Dual-Regime Review flag with side-by-side NCRB Sankalan mapping, and (5) Citation Grounding & NALSA LSMS packet download button. 

- Live "Nipun-Safe" Privacy Proxy Trace Drawer: Side-by-side diff of original POCSO text vs. locally scrubbed text ( [SURVIVOR_1] , masked village/school/parent shop), a bold SEALEDCOVER MODE ACTIVE indicator, and a live network-audit box printing External Cloud Egress: 0 bytes (BLOCKED) . 

### Screen 3: Moharir Rapid-Assist Console ( /moharir ) 

- Welfare Fund ID Session Bar: Lightweight login/selector using Odisha Advocates' Clerks Welfare Fund ID format. 

- Bulk Courtyard Check-In Table: Instant search by CNR or advocate name with large mobilefriendly checkboxes for Party Present and Witness Present. Submitting updates Spring Boot and immediately surfaces those cases inside the Wave Console's Standby Pull modal. Works offline via IndexedDB queue and auto-flushes on reconnect. 

- Orissa e-Filing PDF Defect Validator: Drag-and-drop PDF area that immediately displays a clear pass/fail checklist for: Filename ≤45 characters, No forbidden symbols ( " ' # % ), Verdana 12-pt check, Unicode Odia check (flagging legacy Kruti Dev/Devlys fonts), consecutive pagination, and PDF/A compliance note. 

### Screen 4: Corridor Live Display Board ( /display ) 

- Clean, zero-chrome, high-contrast full-screen board inspired by Orissa High Court's ohcdb.in . Displays active courtroom number, current wave (`11:30 AM`), item currently on board, and next 3 standby items in bilingual Odia + English—auto-polling Spring Boot every 5 seconds. 

## 6. Offline PWA & Performance Strategy 

1. Read-Through Cache: Every successful /optimize or /disrupt response writes asynchronously to Dexie table cachedSchedules . On app load or network error, fall back smoothly to the cached schedule and show an amber "Offline Mode — Showing Local Snapshot" ribbon. 

2. Write-Behind Queue: If a Moharir taps Check-In while offline, persist the payload in Dexie table pendingCheckins and flush automatically on the browser window.addEventListener('online') event. 

3. Zero Lag on 300-Case Grids: Memoize CaseCard with React.memo , compute court/tier filters with useMemo , and default the Wave Grid view to 1–2 selected courtrooms (with an "All 10 Courts Compact View" toggle) so the DOM renders instantly on low-end CPUs. 

Page 6 of 7 

NyayaTarang — Frontend Developer Exhaustive Build Plan 

## 7. 36-Hour Frontend Execution Schedule 

|Hours|Milestone|Concrete Tasks & Verification|
|---|---|---|
|Hours 0–3|Scaffold & Contract Freeze|Initialize Vite + React 19 + TS + Tailwind v4 +<br>vite-plugin-<br>pwa . Commit<br>src/types/contracts.tsmatching shared<br>contracts/folder. Build realistic mock JSON datasets in<br>src/mocks/ .|
|Hours 3–9|Wave Console (Hero Screen)|Build<br>TopNav ,<br>HonestyLedgerModal ,<br>CisUploadBar ,<br>ImpactMetricStrip ,<br>WaveGrid , and<br>ChaosControlPanelagainst mock payloads. Verify clean<br>mobile and 1366×768 laptop layouts.|
|Hours 9–15|Intake, Privacy Trace &<br>Moharir|Build<br>AudioAnchorPlayer(test 5-sec seeking with a real<br>local WAV clip),<br>StatutoryGateCards , PLA Sec 22E Odia<br>consent modal,<br>NipunProxyTrace(<br>0 bytescard),<br>WitnessCheckinTable , and<br>PdfDefectValidator .|
|Hours 15–18|Offline PWA & Display Board|Wire Dexie IndexedDB snapshot + offline queue, build<br>/displaybilingual board, and test switching DevTools<br>Network tab toOfflinewithout crashes.|
|Hours 18–24|Full Backend Integration|Set<br>VITE_USE_MOCKS=false . Point Vite proxy to Spring<br>Boot<br>:8080 . Verify real 300-case upload→1.14s solve→<br>chaos re-optimization→Wave PDF download→real PDF<br>defect check→live POCSO 0-byte trace.|
|Hours 24–30|Live IVR Widget & UI Polish|Add compact IVR Callback trigger + live DTMF status polling<br>box; fix any long-CNR truncation or Odia font rendering glitches<br>(ensure Noto Sans Oriya fallback); verify zero console errors.|
|Hours 30–36|Freeze & Stage Rehearsal|Hard freeze at Hour 30. Verify<br>npm run buildsucceeds<br>cleanly. Practice the exact 5-minute demo click-path twice so<br>transitions between<br>/waves ,<br>/intake , and<br>/moharir<br>take under 2 seconds.|



Page 7 of 7 

NyayaTarang — Frontend Developer Exhaustive Build Plan 

