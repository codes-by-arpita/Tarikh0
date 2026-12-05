import {
  ArrowRight,
  Check,
  ChevronDown,
  Database,
  Lock,
  Scale,
  UserCheck,
  WifiOff,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

const SIMULATION_METRICS = [
  {
    figure: "80.4%",
    label: "Average waiting time reduction",
    comparison: "115.5 → 22.6 minutes",
  },
  {
    figure: "25.2%",
    label: "More effective daily hearings",
    comparison: "145.7 → 182.4 per day",
  },
  {
    figure: "0",
    label: "Planned cross-court advocate clashes",
    comparison: "Down from 42.1 per day",
  },
] as const;

const SCHEDULING_STEPS = [
  {
    num: "01",
    title: "Import",
    detail: "Bench clerk uploads the existing daily cause list from CIS.",
  },
  {
    num: "02",
    title: "Check readiness",
    detail: "Identify cases that are ready to proceed and flag administrative issues.",
  },
  {
    num: "03",
    title: "Schedule",
    detail: "Optimize six arrival waves; authorized judge reviews and approves the schedule.",
  },
  {
    num: "04",
    title: "Adapt",
    detail:
      "Update hearings and pull eligible checked-in standby cases without moving notified arrival windows earlier.",
  },
] as const;

const LEGAL_AID_STEPS = [
  {
    num: "01",
    title: "Request",
    detail: "Citizen gives a missed call or visits an assisted front-office intake desk.",
  },
  {
    num: "02",
    title: "Capture",
    detail:
      "Record the problem in Odia or Santali and protect sensitive information before authorized processing.",
  },
  {
    num: "03",
    title: "Verify",
    detail: "Authorized staff listen to audio anchors and verify extracted facts and statutory checks.",
  },
  {
    num: "04",
    title: "Prepare",
    detail: "Generate the structured legal aid application packet for human authority review.",
  },
] as const;

const SAFEGUARDS = [
  {
    icon: Lock,
    title: "Privacy by design",
    description:
      "Sensitive case data is protected locally; sealed cases are designed to block external processing and avoid outbound cloud exposure.",
  },
  {
    icon: WifiOff,
    title: "Offline-first",
    description:
      "Core scheduling and check-ins can continue when internet access fails, provided the local court server is available. Phone and cloud services still require connectivity.",
  },
  {
    icon: Database,
    title: "Zero-write architecture",
    description:
      "Works alongside existing court software using permitted imports and exports without modifying the official CIS database.",
  },
  {
    icon: UserCheck,
    title: "Human-controlled decisions",
    description:
      "Legal professionals retain full authority over eligibility review, legal decisions, and schedule approvals.",
  },
] as const;

export function LandingPage() {
  const workflowRef = useRef<HTMLElement | null>(null);
  const [workflowVisible, setWorkflowVisible] = useState(false);
  const [activeSchedStep, setActiveSchedStep] = useState(0);
  const [activeLegalStep, setActiveLegalStep] = useState(0);

  useEffect(() => {
    const el = workflowRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setWorkflowVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setWorkflowVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.15 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#243338]">
      {/* 1. Navigation */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8E5] bg-[#FAF9F6]/95 backdrop-blur-xs">
        <div className="mx-auto flex min-h-[68px] max-w-[1140px] flex-wrap items-center justify-between gap-4 px-5 py-3 sm:px-8">
          <Link
            to="/"
            className="flex items-center gap-2.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#104B55]"
          >
            <Scale className="h-5 w-5 text-[#104B55]" aria-hidden="true" />
            <span className="font-serif text-xl font-bold tracking-tight text-[#243338]">
              Tarikh&apos;0&apos;
            </span>
            <span className="hidden text-sm text-[#4A5961] sm:inline">
              · Judicial operations &amp; legal aid
            </span>
          </Link>

          <nav className="flex items-center gap-6 text-[15px] font-medium sm:gap-8" aria-label="Primary">
            <a
              href="#about"
              className="py-2 text-[#4A5961] transition-colors hover:text-[#104B55] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#104B55]"
            >
              About
            </a>
            <a
              href="#how-it-works"
              className="py-2 text-[#4A5961] transition-colors hover:text-[#104B55] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#104B55]"
            >
              How It Works
            </a>
            <Link
              to="/login"
              className="inline-flex min-h-[42px] items-center rounded bg-[#104B55] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0B3942] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#104B55]"
            >
              Access Portal
            </Link>
          </nav>
        </div>
      </header>

      <main>
        {/* 2. Hero & Short Trust Statement */}
        <section className="mx-auto max-w-[1140px] px-5 pt-12 pb-12 sm:px-8 lg:pt-16 lg:pb-16">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-center lg:gap-8">
            <div className="lg:col-span-6 space-y-5">
              <p className="text-base font-semibold tracking-wide text-[#9A7438] sm:text-lg">
                Built for Odisha’s district courts
              </p>

              <h1
                className="font-serif font-bold tracking-tight text-[#243338]"
                style={{ fontSize: "clamp(2.35rem, 4.4vw, 3.75rem)", lineHeight: 1.08 }}
              >
                Less waiting. Better access to justice.
              </h1>

              <p className="max-w-[58ch] text-base leading-[1.7] text-[#4A5961] sm:text-[17px]">
                Tarikh&apos;0&apos; helps courts organize hearings into predictable arrival windows and makes
                legal aid accessible in local languages, even through a basic keypad phone.
              </p>

              <div className="pt-2">
                <Link
                  to="/login"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded bg-[#104B55] px-5 py-2.5 text-[15px] font-semibold text-white transition-colors hover:bg-[#0B3942] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#104B55]"
                >
                  Access portal
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            {/* Integrated Courthouse Architectural Illustration (No Outer Box) */}
            <div className="lg:col-span-6 flex justify-center lg:justify-end">
              <svg
                viewBox="0 0 400 300"
                className="w-full max-w-[490px]"
                role="img"
                aria-label="Architectural line illustration of a district courthouse portico with scales of justice"
              >
                {/* Ground & Stepped Plinth */}
                <line x1="24" y1="258" x2="376" y2="258" stroke="#104B55" strokeWidth="1.5" strokeOpacity="0.35" />
                <rect x="48" y="246" width="304" height="12" fill="none" stroke="#104B55" strokeWidth="1.5" />
                <rect x="64" y="234" width="272" height="12" fill="none" stroke="#104B55" strokeWidth="1.5" />
                <rect x="80" y="222" width="240" height="12" fill="none" stroke="#104B55" strokeWidth="1.5" />

                {/* Four Fluted Columns */}
                {[102, 160, 240, 298].map((cx) => (
                  <g key={cx}>
                    <line x1={cx - 10} y1="114" x2={cx - 10} y2="222" stroke="#104B55" strokeWidth="1.6" />
                    <line x1={cx} y1="118" x2={cx} y2="218" stroke="#104B55" strokeWidth="0.9" strokeOpacity="0.45" />
                    <line x1={cx + 10} y1="114" x2={cx + 10} y2="222" stroke="#104B55" strokeWidth="1.6" />
                    <rect x={cx - 14} y="108" width="28" height="6" fill="#FAF9F6" stroke="#104B55" strokeWidth="1.4" />
                    <rect x={cx - 14} y="216" width="28" height="6" fill="#FAF9F6" stroke="#104B55" strokeWidth="1.4" />
                  </g>
                ))}

                {/* Central Archway */}
                <path
                  d="M178 222 L178 164 A22 22 0 0 1 222 164 L222 222"
                  fill="none"
                  stroke="#B18B4F"
                  strokeWidth="1.8"
                />

                {/* Entablature & Classical Pediment */}
                <rect x="72" y="96" width="256" height="12" fill="#FAF9F6" stroke="#104B55" strokeWidth="1.6" />
                <polygon
                  points="60,96 200,34 340,96"
                  fill="none"
                  stroke="#104B55"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <polygon
                  points="92,90 200,44 308,90"
                  fill="none"
                  stroke="#B18B4F"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />

                {/* Scales Emblem in Pediment Apex */}
                <line x1="200" y1="56" x2="200" y2="82" stroke="#104B55" strokeWidth="1.5" />
                <line x1="184" y1="64" x2="216" y2="64" stroke="#104B55" strokeWidth="1.4" />
                <path d="M184 64 L178 76 L190 76 Z" fill="none" stroke="#B18B4F" strokeWidth="1.2" />
                <path d="M216 64 L210 76 L222 76 Z" fill="none" stroke="#B18B4F" strokeWidth="1.2" />

                {/* Subtle Six-Wave Cadence Below Ground */}
                {[
                  { x: 64, label: "10:30" },
                  { x: 112, label: "11:30" },
                  { x: 160, label: "12:30" },
                  { x: 208, label: "14:00" },
                  { x: 256, label: "15:00" },
                  { x: 304, label: "16:00" },
                ].map((w, idx) => (
                  <g key={w.label}>
                    <line
                      x1={w.x}
                      y1="272"
                      x2={w.x + 32}
                      y2="272"
                      stroke={idx < 3 ? "#104B55" : "#B18B4F"}
                      strokeWidth="2.5"
                    />
                    <text
                      x={w.x + 16}
                      y="287"
                      textAnchor="middle"
                      fontSize="12"
                      fontFamily="monospace"
                      fill="#4A5961"
                    >
                      {w.label}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          </div>

          <p className="mt-10 border-t border-[#E2E8E5] pt-5 text-[15px] text-[#4A5961]">
            Works alongside existing court systems · Privacy-first · Human-controlled.
          </p>
        </section>

        {/* 3. Two Core Solutions (#about) */}
        <section id="about" className="scroll-mt-20 border-t border-[#E2E8E5] bg-white">
          <div className="mx-auto max-w-[1140px] px-5 py-12 sm:px-8 lg:py-16">
            <div className="max-w-2xl space-y-2.5">
              <h2
                className="font-serif font-bold tracking-tight text-[#243338]"
                style={{ fontSize: "clamp(1.65rem, 2.8vw, 2.35rem)", lineHeight: 1.18 }}
              >
                Making justice work better.
              </h2>
              <p className="text-[16px] leading-[1.65] text-[#4A5961]">
                Practical tools for district courtrooms and legal aid desks—built to reduce
                waiting and reach citizens in their own language.
              </p>
            </div>

            {/* Row 1: Smart Wave Scheduling */}
            <div className="mt-10 grid gap-8 lg:grid-cols-12 lg:items-center lg:gap-12">
              <div className="lg:col-span-5 space-y-4">
                <h3 className="font-serif text-2xl font-bold text-[#243338]">
                  A more predictable court day.
                </h3>
                <p className="max-w-[54ch] text-[16px] leading-[1.68] text-[#4A5961]">
                  Group ready cases into one-hour arrival windows, coordinate advocates across
                  courtrooms, and adapt smoothly when hearings finish early.
                </p>

                <ul className="space-y-2 pt-1 text-[15px] text-[#243338]">
                  <li className="flex items-start gap-2.5">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-[#104B55]" aria-hidden="true" />
                    <span>One-hour arrival windows reduce crowded morning corridors</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-[#104B55]" aria-hidden="true" />
                    <span>Cross-court advocate coordination prevents scheduling clashes</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-[#104B55]" aria-hidden="true" />
                    <span>Morning rural arrivals stay locked while standby cases fill gaps</span>
                  </li>
                </ul>

                <details className="group pt-1 text-sm text-[#4A5961]">
                  <summary className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 font-medium text-[#104B55] underline-offset-4 hover:underline list-none focus-visible:outline-2 focus-visible:outline-[#104B55]">
                    <span>Scheduling details</span>
                    <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
                  </summary>
                  <ul className="mt-2.5 space-y-2 border-l-2 border-[#E2E8E5] pl-3.5 text-[14px] leading-[1.6] text-[#4A5961]">
                    <li>
                      Readiness checks and administrative pass-over hold back unready cases
                      (unserved NSTEP summons, BNSS Sec 35 notice bars, or Orissa e-Filing 2024
                      defects).
                    </li>
                    <li>
                      Six arrival waves (10:30–16:00) prevent cross-court advocate clashes and
                      respect shared jail video-conferencing booth limits.
                    </li>
                    <li>
                      CPU-based Bailey-Welch MILP optimization (HiGHS) honours judge-controlled
                      priorities and pulls checked-in standby cases when time opens up.
                    </li>
                    <li>
                      Previously notified morning arrival windows are never moved earlier; tracks
                      CPC Order XVII / BNSS Sec 346(2) adjournment limits privately and exports
                      printable cause lists and bilingual corridor updates.
                    </li>
                  </ul>
                </details>
              </div>

              {/* Simplified Readable Courtroom Scheduling Matrix */}
              <div className="lg:col-span-7">
                <div className="overflow-hidden rounded-md border border-[#E2E8E5] bg-[#FAF9F6]">
                  <div className="flex items-center justify-between border-b border-[#E2E8E5] px-4 py-2.5 text-xs">
                    <span className="font-semibold text-[#243338]">
                      Daily Arrival Wave Schedule
                    </span>
                    <span className="text-[#4A5961]">Illustrative schedule (synthetic)</span>
                  </div>

                  <div className="overflow-x-auto bg-white">
                    <table className="w-full min-w-[480px] border-collapse text-left text-xs">
                      <thead className="border-b border-[#E2E8E5] bg-[#FAF9F6]/70 text-[13px] font-semibold text-[#4A5961]">
                        <tr>
                          <th className="w-28 border-r border-[#E2E8E5] px-4 py-2.5">Courtroom</th>
                          <th className="border-r border-[#E2E8E5] px-3 py-2.5 font-mono font-bold text-[#104B55]">
                            10:30 AM
                          </th>
                          <th className="border-r border-[#E2E8E5] px-3 py-2.5 font-mono font-bold text-[#104B55]">
                            11:30 AM
                          </th>
                          <th className="px-3 py-2.5 font-mono font-bold text-[#104B55]">
                            2:00 PM
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8E5]">
                        <tr>
                          <th className="border-r border-[#E2E8E5] bg-[#FAF9F6]/50 px-4 py-3.5 font-semibold text-[#243338]">
                            Courtroom 1
                          </th>
                          <td className="border-r border-[#E2E8E5] p-3">
                            <div className="font-semibold text-[#243338]">Bail &amp; Custody</div>
                            <div className="mt-1 inline-flex items-center gap-1 text-[13px] text-[#104B55]">
                              <Lock className="h-3 w-3" aria-hidden="true" /> Morning Locked
                            </div>
                          </td>
                          <td className="border-r border-[#E2E8E5] p-3">
                            <div className="font-semibold text-[#243338]">Witness Evidence</div>
                            <div className="mt-1 inline-flex items-center gap-1 text-[13px] text-[#104B55]">
                              <Lock className="h-3 w-3" aria-hidden="true" /> Morning Locked
                            </div>
                          </td>
                          <td className="border-l-2 border-l-[#104B55] bg-[#FAF9F6] p-3">
                            <div className="font-semibold text-[#243338]">Civil Motion</div>
                            <div className="mt-1 text-[13px] font-medium text-[#9A7438]">
                              Standby Filled
                            </div>
                          </td>
                        </tr>
                        <tr>
                          <th className="border-r border-[#E2E8E5] bg-[#FAF9F6]/50 px-4 py-3.5 font-semibold text-[#243338]">
                            Courtroom 2
                          </th>
                          <td className="border-r border-[#E2E8E5] p-3">
                            <div className="font-semibold text-[#243338]">Jail Video Hearing</div>
                            <div className="mt-1 inline-flex items-center gap-1 text-[13px] text-[#104B55]">
                              <Lock className="h-3 w-3" aria-hidden="true" /> Coordinated VC
                            </div>
                          </td>
                          <td className="border-r border-[#E2E8E5] p-3">
                            <div className="font-semibold text-[#243338]">Senior Citizen Suit</div>
                            <div className="mt-1 inline-flex items-center gap-1 text-[13px] text-[#104B55]">
                              <Lock className="h-3 w-3" aria-hidden="true" /> Morning Locked
                            </div>
                          </td>
                          <td className="p-3">
                            <div className="font-semibold text-[#243338]">Final Arguments</div>
                            <div className="mt-1 text-[13px] text-[#4A5961]">No Advocate Clash</div>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>

            <hr className="my-10 border-[#E2E8E5]" />

            {/* Row 2: Vernacular Legal Aid */}
            <div className="grid gap-8 lg:grid-cols-12 lg:items-center lg:gap-12">
              <div className="lg:order-2 lg:col-span-5 space-y-4">
                <h3 className="font-serif text-2xl font-bold text-[#243338]">
                  Legal aid beyond smartphones.
                </h3>
                <p className="max-w-[54ch] text-[16px] leading-[1.68] text-[#4A5961]">
                  Citizens can request free legal assistance by giving a missed call and explaining
                  their situation in Odia or Santali. Authorized officers verify the information
                  before preparing an application.
                </p>

                <ul className="space-y-2 pt-1 text-[15px] text-[#243338]">
                  <li className="flex items-start gap-2.5">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-[#104B55]" aria-hidden="true" />
                    <span>Missed-call callback and assisted intake in Odia and Santali</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-[#104B55]" aria-hidden="true" />
                    <span>Five-second audio clips let officers verify every extracted fact</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-[#104B55]" aria-hidden="true" />
                    <span>Sensitive cases stay protected locally under human review</span>
                  </li>
                </ul>

                <details className="group pt-1 text-sm text-[#4A5961]">
                  <summary className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 font-medium text-[#104B55] underline-offset-4 hover:underline list-none focus-visible:outline-2 focus-visible:outline-[#104B55]">
                    <span>Legal aid details</span>
                    <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
                  </summary>
                  <ul className="mt-2.5 space-y-2 border-l-2 border-[#E2E8E5] pl-3.5 text-[14px] leading-[1.6] text-[#4A5961]">
                    <li>
                      Supports missed-call IVR callback (sandboxed when telephony keys are absent)
                      and assisted front-office intake.
                    </li>
                    <li>
                      Links speech transcripts to 5-second audio anchors so officers can verify
                      facts against the original voice recording, plus Orissa e-Filing PDF checks.
                    </li>
                    <li>
                      Runs five deterministic statutory checks (Sec 12 + Odisha Rule 16(2) scrutiny
                      routing, bilingual PLA Sec 22E non-appealability consent, Vicky Kumar vs. BNSS
                      Sec 479(2) custody radar, IPC/BNS 2024-07-01 cutoff, and SHA-256 signed YAML
                      freshness) with local Presidio privacy masking.
                    </li>
                    <li>
                      Prepares structured NALSA LSMS application packets for human review—never
                      automated legal advice or automatic rejection.
                    </li>
                  </ul>
                </details>
              </div>

              {/* Keypad-Phone-to-Verified-Application SVG Illustration */}
              <div className="lg:order-1 lg:col-span-7">
                <div className="overflow-hidden rounded-md border border-[#E2E8E5] bg-[#FAF9F6]">
                  <div className="flex items-center justify-between border-b border-[#E2E8E5] px-4 py-2.5 text-xs">
                    <span className="font-semibold text-[#243338]">
                      Vernacular Legal Aid Flow
                    </span>
                    <span className="text-[#4A5961]">Illustrative workflow</span>
                  </div>

                  <div className="bg-white px-4 py-6 sm:px-6">
                    <svg
                      viewBox="0 0 600 175"
                      className="w-full"
                      role="img"
                      aria-label="Diagram showing a basic keypad phone call in Odia or Santali moving to officer audio verification and a verified legal aid application"
                    >
                      {/* Connecting Flow Lines */}
                      <line x1="138" y1="68" x2="226" y2="68" stroke="#104B55" strokeWidth="1.6" strokeDasharray="4 3" />
                      <polygon points="224,63 233,68 224,73" fill="#104B55" />
                      <line x1="366" y1="68" x2="454" y2="68" stroke="#104B55" strokeWidth="1.6" strokeDasharray="4 3" />
                      <polygon points="452,63 461,68 452,73" fill="#104B55" />

                      {/* Node 1: Keypad Phone */}
                      <rect x="64" y="20" width="56" height="96" rx="6" fill="#FAF9F6" stroke="#104B55" strokeWidth="1.8" />
                      <rect x="72" y="30" width="40" height="24" rx="2" fill="#FFFFFF" stroke="#E2E8E5" strokeWidth="1.2" />
                      <line x1="78" y1="42" x2="106" y2="42" stroke="#B18B4F" strokeWidth="2" />
                      {[0, 1, 2].map((row) =>
                        [0, 1, 2].map((col) => (
                          <rect
                            key={`${row}-${col}`}
                            x={74 + col * 13}
                            y={64 + row * 12}
                            width="9"
                            height="7"
                            rx="1"
                            fill="#104B55"
                            opacity="0.25"
                          />
                        ))
                      )}
                      <text x="92" y="138" textAnchor="middle" fontSize="14" fontWeight="600" fill="#243338">
                        Keypad Phone Call
                      </text>
                      <text x="92" y="156" textAnchor="middle" fontSize="13" fill="#4A5961">
                        Odia &amp; Santali voice
                      </text>

                      {/* Node 2: Audio Verification */}
                      <rect x="242" y="26" width="116" height="84" rx="6" fill="#FAF9F6" stroke="#104B55" strokeWidth="1.8" />
                      {[28, 42, 56, 36, 50, 32, 44].map((h, idx) => (
                        <rect
                          key={idx}
                          x={260 + idx * 12}
                          y={68 - h / 2}
                          width="5"
                          height={h}
                          rx="2"
                          fill={idx === 2 || idx === 4 ? "#B18B4F" : "#104B55"}
                        />
                      ))}
                      <text x="300" y="138" textAnchor="middle" fontSize="14" fontWeight="600" fill="#243338">
                        5-Second Audio Check
                      </text>
                      <text x="300" y="156" textAnchor="middle" fontSize="13" fill="#4A5961">
                        Officer verifies facts
                      </text>

                      {/* Node 3: Verified Application */}
                      <rect x="470" y="22" width="76" height="92" rx="4" fill="#FAF9F6" stroke="#104B55" strokeWidth="1.8" />
                      <line x1="484" y1="42" x2="532" y2="42" stroke="#104B55" strokeWidth="2" />
                      <line x1="484" y1="56" x2="526" y2="56" stroke="#4A5961" strokeWidth="1.5" opacity="0.6" />
                      <line x1="484" y1="68" x2="520" y2="68" stroke="#4A5961" strokeWidth="1.5" opacity="0.6" />
                      <circle cx="526" cy="92" r="10" fill="#104B55" />
                      <path d="M521 92 L525 96 L532 88" fill="none" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                      <text x="508" y="138" textAnchor="middle" fontSize="14" fontWeight="600" fill="#243338">
                        Verified Packet
                      </text>
                      <text x="508" y="156" textAnchor="middle" fontSize="13" fill="#4A5961">
                        Human review &amp; counsel
                      </text>
                    </svg>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Simulation Results (Dark Teal Band) */}
        <section className="bg-[#10404A] text-white">
          <div className="mx-auto max-w-[1140px] px-5 py-14 sm:px-8 lg:py-20">
            <div className="border-b border-white/15 pb-5">
              <h2
                className="font-serif font-bold tracking-tight text-white"
                style={{ fontSize: "clamp(1.6rem, 2.8vw, 2.25rem)", lineHeight: 1.2 }}
              >
                Scheduling impact in simulation
              </h2>
            </div>

            <div className="mt-10 grid divide-y divide-white/15 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              {SIMULATION_METRICS.map((item, idx) => (
                <div
                  key={item.label}
                  className={
                    idx === 0
                      ? "pb-8 sm:pb-0 sm:pr-8"
                      : idx === 1
                        ? "py-8 sm:py-0 sm:px-8"
                        : "pt-8 sm:pt-0 sm:pl-8"
                  }
                >
                  <div className="font-serif text-5xl font-bold tracking-tight text-[#E2B86B] tabular-nums lg:text-6xl">
                    {item.figure}
                  </div>
                  <div className="mt-3 text-base font-semibold text-white">{item.label}</div>
                  <div className="mt-1 font-mono text-sm text-teal-100/85 tabular-nums">
                    {item.comparison}
                  </div>
                </div>
              ))}
            </div>

            <p className="mt-10 border-t border-white/15 pt-5 text-sm leading-relaxed text-teal-100/85">
              Reported simulation results: 10 courtrooms, 300 daily cases, 45 advocates, 50
              simulated days. Not real-world deployment outcomes.
            </p>
          </div>
        </section>

        {/* 5. How It Works (Two Distinct Workflows) */}
        <section
          ref={workflowRef}
          id="how-it-works"
          className="scroll-mt-20 border-b border-[#E2E8E5] bg-white"
        >
          <div className="mx-auto max-w-[1140px] px-5 py-14 sm:px-8 lg:py-20">
            <h2
              className="font-serif font-bold tracking-tight text-[#243338]"
              style={{ fontSize: "clamp(1.6rem, 2.8vw, 2.25rem)", lineHeight: 1.2 }}
            >
              How it works
            </h2>

            <div className="mt-10 grid gap-12 lg:grid-cols-2 lg:gap-16">
              <div>
                <div className="relative border-b-2 border-[#E2E8E5] pb-2.5">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-[#104B55]">
                    Court scheduling
                  </h3>
                  <span
                    className="absolute bottom-[-2px] left-0 h-[2px] bg-[#104B55] motion-safe:transition-all motion-safe:duration-300"
                    style={{ width: `${((activeSchedStep + 1) / SCHEDULING_STEPS.length) * 100}%` }}
                    aria-hidden="true"
                  />
                </div>
                <ol className="divide-y divide-[#E2E8E5]">
                  {SCHEDULING_STEPS.map((s, idx) => {
                    const isActive = activeSchedStep === idx;
                    return (
                      <li
                        key={s.num}
                        onMouseEnter={() => setActiveSchedStep(idx)}
                        onClick={() => setActiveSchedStep(idx)}
                        style={{ transitionDelay: workflowVisible ? `${idx * 75}ms` : "0ms" }}
                        className={[
                          "flex cursor-pointer items-baseline gap-4 border-l-2 py-4 pl-3 pr-2 motion-safe:transition-all motion-safe:duration-500 motion-reduce:transition-none",
                          workflowVisible
                            ? "translate-y-0 opacity-100"
                            : "motion-safe:translate-y-2 motion-safe:opacity-0",
                          isActive
                            ? "border-l-[#104B55] bg-[#FAF9F6]"
                            : "border-l-transparent hover:bg-[#FAF9F6]/60",
                        ].join(" ")}
                      >
                        <span
                          className={[
                            "w-7 shrink-0 font-mono text-sm font-bold tabular-nums transition-colors duration-200",
                            isActive ? "text-[#104B55]" : "text-[#9A7438]",
                          ].join(" ")}
                        >
                          {s.num}.
                        </span>
                        <div>
                          <div className="text-base font-semibold text-[#243338]">{s.title}</div>
                          <p className="mt-1 text-[15px] leading-[1.6] text-[#4A5961]">
                            {s.detail}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>

              <div>
                <div className="relative border-b-2 border-[#E2E8E5] pb-2.5">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-[#104B55]">
                    Legal aid
                  </h3>
                  <span
                    className="absolute bottom-[-2px] left-0 h-[2px] bg-[#104B55] motion-safe:transition-all motion-safe:duration-300"
                    style={{ width: `${((activeLegalStep + 1) / LEGAL_AID_STEPS.length) * 100}%` }}
                    aria-hidden="true"
                  />
                </div>
                <ol className="divide-y divide-[#E2E8E5]">
                  {LEGAL_AID_STEPS.map((s, idx) => {
                    const isActive = activeLegalStep === idx;
                    return (
                      <li
                        key={s.num}
                        onMouseEnter={() => setActiveLegalStep(idx)}
                        onClick={() => setActiveLegalStep(idx)}
                        style={{ transitionDelay: workflowVisible ? `${idx * 75}ms` : "0ms" }}
                        className={[
                          "flex cursor-pointer items-baseline gap-4 border-l-2 py-4 pl-3 pr-2 motion-safe:transition-all motion-safe:duration-500 motion-reduce:transition-none",
                          workflowVisible
                            ? "translate-y-0 opacity-100"
                            : "motion-safe:translate-y-2 motion-safe:opacity-0",
                          isActive
                            ? "border-l-[#104B55] bg-[#FAF9F6]"
                            : "border-l-transparent hover:bg-[#FAF9F6]/60",
                        ].join(" ")}
                      >
                        <span
                          className={[
                            "w-7 shrink-0 font-mono text-sm font-bold tabular-nums transition-colors duration-200",
                            isActive ? "text-[#104B55]" : "text-[#9A7438]",
                          ].join(" ")}
                        >
                          {s.num}.
                        </span>
                        <div>
                          <div className="text-base font-semibold text-[#243338]">{s.title}</div>
                          <p className="mt-1 text-[15px] leading-[1.6] text-[#4A5961]">
                            {s.detail}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>
          </div>
        </section>

        {/* 6. Institutional Safeguards (35/65 Split) */}
        <section id="safeguards" className="scroll-mt-20 mx-auto max-w-[1140px] px-5 py-14 sm:px-8 lg:py-20">
          <div className="grid gap-10 lg:grid-cols-12">
            <div className="lg:col-span-4 space-y-4">
              <h2
                className="font-serif font-bold tracking-tight text-[#243338]"
                style={{ fontSize: "clamp(1.6rem, 2.8vw, 2.25rem)", lineHeight: 1.2 }}
              >
                Built around the realities of district courts.
              </h2>
              <p className="text-[16px] leading-[1.68] text-[#4A5961]">
                Designed for 8 GB RAM taluka workstations, intermittent connectivity, and strict
                judicial accountability.
              </p>

              <details className="group pt-1 text-[15px] text-[#4A5961]">
                <summary className="flex min-h-[42px] cursor-pointer items-center gap-2 font-semibold text-[#104B55] list-none focus-visible:outline-2 focus-visible:outline-[#104B55]">
                  <span>Implementation details</span>
                  <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-2 text-[14px] leading-[1.6] text-[#4A5961]">
                  Statutory checks load from a SHA-256 signed YAML bundle with TTL expiration
                  warnings. Government CIS, NSTEP, HRMS, and Twilio telephony feeds operate through
                  explicitly badged sandbox adapters when institutional credentials are absent.
                </p>
              </details>
            </div>

            <div className="lg:col-span-8 divide-y divide-[#E2E8E5] border-t border-b border-[#E2E8E5]">
              {SAFEGUARDS.map(({ icon: Icon, title, description }) => (
                <div key={title} className="flex items-start gap-4 py-5">
                  <Icon className="mt-1 h-5 w-5 shrink-0 text-[#104B55]" aria-hidden="true" />
                  <div>
                    <h3 className="text-base font-semibold text-[#243338]">{title}</h3>
                    <p className="mt-1 max-w-[64ch] text-[15px] leading-[1.6] text-[#4A5961]">
                      {description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 7. Final CTA */}
        <section className="border-t border-[#E2E8E5] bg-white">
          <div className="mx-auto flex max-w-[1140px] flex-wrap items-center justify-between gap-6 px-5 py-12 sm:px-8">
            <div className="space-y-1.5">
              <h2 className="font-serif text-2xl font-bold text-[#243338]">
                Explore the court operations platform.
              </h2>
              <p className="text-[15px] text-[#4A5961] sm:text-base">
                Access the Wave Scheduler, Legal Aid Desk, Moharir Console and Corridor Display.
              </p>
            </div>
            <Link
              to="/login"
              className="inline-flex min-h-[44px] items-center gap-2 rounded bg-[#104B55] px-5 py-2.5 text-[15px] font-semibold text-white transition-colors hover:bg-[#0B3942] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#104B55]"
            >
              Access portal
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      {/* 8. Footer */}
      <footer className="border-t border-[#E2E8E5] bg-[#F3F2EE] text-[#4A5961]">
        <div className="mx-auto max-w-[1140px] px-5 py-12 sm:px-8">
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-12">
            {/* Brand & Institutional Context */}
            <div className="lg:col-span-5 space-y-3">
              <div className="flex items-center gap-2.5">
                <Scale className="h-5 w-5 text-[#104B55]" aria-hidden="true" />
                <span className="font-serif text-lg font-bold tracking-tight text-[#243338]">
                  Tarikh&apos;0&apos;
                </span>
              </div>
              <p className="max-w-[40ch] text-sm leading-relaxed text-[#4A5961]">
                Auxiliary courtroom wave scheduling and vernacular legal aid sidecar designed for
                Odisha’s district courts.
              </p>
              <p className="text-xs font-medium text-[#9A7438]">
                Zero-write architecture · Privacy-first · Human-controlled
              </p>
            </div>

            {/* Court Operations Links */}
            <div className="lg:col-span-3 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#243338]">
                Court Operations
              </h3>
              <ul className="space-y-2 text-sm">
                <li>
                  <Link to="/login" className="hover:text-[#104B55] hover:underline">
                    Workspace Portal
                  </Link>
                </li>
                <li>
                  <Link to="/court" className="hover:text-[#104B55] hover:underline">
                    Court Overview
                  </Link>
                </li>
                <li>
                  <Link to="/court/scheduler" className="hover:text-[#104B55] hover:underline">
                    Wave Scheduler
                  </Link>
                </li>
                <li>
                  <Link
                    to="/court/live-operations"
                    className="hover:text-[#104B55] hover:underline"
                  >
                    Live Court Operations
                  </Link>
                </li>
              </ul>
            </div>

            {/* Legal Aid & Public Links */}
            <div className="lg:col-span-2 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#243338]">
                Legal Aid &amp; Public
              </h3>
              <ul className="space-y-2 text-sm">
                <li>
                  <Link to="/legal-aid" className="hover:text-[#104B55] hover:underline">
                    Legal Aid Desk
                  </Link>
                </li>
                <li>
                  <Link to="/moharir" className="hover:text-[#104B55] hover:underline">
                    Moharir Console
                  </Link>
                </li>
                <li>
                  <Link to="/display" className="hover:text-[#104B55] hover:underline">
                    Corridor Display
                  </Link>
                </li>
                <li>
                  <Link to="/court/intake" className="hover:text-[#104B55] hover:underline">
                    Rule Inspector
                  </Link>
                </li>
              </ul>
            </div>

            {/* Page Sections */}
            <div className="lg:col-span-2 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#243338]">
                Overview
              </h3>
              <ul className="space-y-2 text-sm">
                <li>
                  <a href="#about" className="hover:text-[#104B55] hover:underline">
                    Solutions
                  </a>
                </li>
                <li>
                  <a href="#how-it-works" className="hover:text-[#104B55] hover:underline">
                    How It Works
                  </a>
                </li>
                <li>
                  <a href="#safeguards" className="hover:text-[#104B55] hover:underline">
                    Safeguards
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8E5] pt-6 text-xs text-[#4A5961]">
            <span>Tarikh&apos;0&apos; · Odisha District Court Operations &amp; Legal Aid Sidecar</span>
            <span>Demonstration &amp; simulation environment · Not an official NIC portal</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
