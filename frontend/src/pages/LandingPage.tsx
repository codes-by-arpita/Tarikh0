import {
  ArrowRight,
  Clock,
  Database,
  Gavel,
  Languages,
  Lock,
  Scale,
  ShieldCheck,
  UserCheck,
  WifiOff,
} from "lucide-react";
import { Link } from "react-router-dom";

const IMPACT_STATS = [
  {
    value: "80.4%",
    label: "Reduced Waiting Time",
    detail: "115.5 min down to 22.6 min average litigant wait",
  },
  {
    value: "25.2%",
    label: "More Effective Hearings",
    detail: "145.7 up to 182.4 completed hearings per day",
  },
  {
    value: "0.0",
    label: "Planned Lawyer Clashes",
    detail: "Eliminated from 42.1 daily cross-court conflicts",
  },
] as const;

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Ingest & Gate Readiness",
    description:
      "Reads CIS cause-lists without writing back. Holds back unserved NSTEP summons, BNSS Sec 35 notice bars, and uncured e-Filing defects before waves are built.",
  },
  {
    step: "02",
    title: "Optimize Waves & Triage Intake",
    description:
      "Schedules 6 daily arrival waves (10:30–16:00) with rural morning locks and Jail-VC caps, while routing Odia/Santali legal aid intakes through 5 signed statutory gates.",
  },
  {
    step: "03",
    title: "Adapt Live in the Courtyard",
    description:
      "Moharirs log party presence even offline. When a courtroom finishes early, benches pull standby cases in milliseconds and update bilingual corridor boards.",
  },
] as const;

const SAFEGUARDS = [
  {
    icon: Lock,
    title: "Privacy Protection (0-Byte Egress)",
    description:
      "Local Presidio masking redacts POCSO survivor identities, Odisha Mouzas, and school names in memory—blocking external cloud egress completely.",
  },
  {
    icon: WifiOff,
    title: "Offline-First Resilience",
    description:
      "IndexedDB snapshots and Service Worker caching keep courtroom wave boards and Moharir check-ins operational through taluka Wi-Fi drops.",
  },
  {
    icon: Database,
    title: "Zero-Write Architecture",
    description:
      "Operates strictly as an auxiliary sidecar. Never alters NIC CIS, eCourts, or NSTEP databases.",
  },
  {
    icon: UserCheck,
    title: "Human-Controlled Decisions",
    description:
      "Advisory prompts, scrutiny committee referrals, and PLA Sec 22E consents leave every judicial and legal aid decision with human officers.",
  },
] as const;

export function LandingPage() {
  return (
    <div className="min-h-screen bg-[#fafaf9] text-slate-900">
      {/* Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-[#fafaf9]/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3.5">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-[#0f4c5c] text-amber-300">
              <Scale className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <span className="block text-base font-bold tracking-tight text-slate-950">
                NyayaTarang
              </span>
              <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-500">
                Odisha District Courts
              </span>
            </div>
          </Link>

          <nav className="flex items-center gap-6 text-sm font-medium text-slate-700" aria-label="Primary">
            <a href="#about" className="hidden hover:text-[#0f4c5c] sm:inline">
              About
            </a>
            <a href="#how-it-works" className="hidden hover:text-[#0f4c5c] sm:inline">
              How It Works
            </a>
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0f4c5c] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0a3642]"
            >
              Access Portal
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </nav>
        </div>
      </header>

      <main>
        {/* Hero Section */}
        <section className="border-b border-slate-200 bg-white">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 lg:grid-cols-12 lg:items-center lg:py-20">
            <div className="lg:col-span-7 space-y-5">
              <div className="inline-flex items-center gap-2 rounded border border-amber-300/80 bg-amber-50/70 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-amber-900">
                <span>Judicial Operations &amp; Legal Aid Sidecar</span>
              </div>

              <h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-5xl sm:leading-[1.12]">
                Less Waiting. Better Access to Justice.
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-slate-600">
                NyayaTarang helps Odisha&apos;s district courts replace chaotic morning call-overs
                with structured arrival waves, while guiding DLSA front offices through vernacular,
                privacy-preserving legal aid triage.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 rounded-md bg-[#0f4c5c] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0a3642]"
                >
                  Open Operational Portal
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a
                  href="#how-it-works"
                  className="inline-flex items-center rounded-md border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50"
                >
                  How It Works
                </a>
              </div>
            </div>

            {/* Subtle Institutional Visual */}
            <div className="lg:col-span-5">
              <div className="rounded-lg border border-slate-200 bg-[#fafaf9] p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#0f4c5c]">
                    <Clock className="h-4 w-4 text-amber-600" />
                    Daily 6-Wave Courtroom Rhythm
                  </div>
                  <span className="font-mono text-[11px] text-slate-500">10:30 – 16:00</span>
                </div>

                <div className="grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                  {["10:30", "11:30", "12:30", "14:00", "15:00", "16:00"].map((wave, idx) => (
                    <div
                      key={wave}
                      className="rounded border border-slate-200 bg-white px-3 py-2"
                    >
                      <div className="font-bold text-[#0f4c5c]">{wave}</div>
                      <div className="mt-0.5 text-[10px] text-slate-500">
                        {idx < 3 ? "Rural Locked" : "Adaptive Wave"}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-xs text-slate-600">
                  <span>Odia &amp; Santali DLSA 5-Gate Triage</span>
                  <span className="font-semibold text-emerald-700">0-Byte Cloud Egress</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Solutions (#about) */}
        <section id="about" className="mx-auto max-w-6xl px-5 py-16">
          <div className="max-w-2xl">
            <h2 className="text-xs font-bold uppercase tracking-wider text-amber-700">
              Core Capabilities
            </h2>
            <p className="mt-2 text-2xl font-bold tracking-tight text-slate-950">
              Built for District Courtrooms and Front-Office Desks
            </p>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <article className="rounded-lg border border-slate-200 bg-white p-6 space-y-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#0f4c5c]/10 text-[#0f4c5c]">
                <Gavel className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-bold text-slate-950">Smart Wave Scheduling</h3>
              <p className="text-sm leading-relaxed text-slate-600">
                Groups ready cases into six predictable 66-minute arrival waves using Bailey-Welch
                optimization. Respects rural morning arrival locks, caps Jail-VC booth demand,
                prevents cross-court advocate clashes, and lets clerks pull Moharir-checked standby
                cases when a wave finishes early.
              </p>
              <ul className="space-y-1.5 pt-1 text-xs text-slate-700">
                <li>• Readiness gate filters unserved NSTEP summons &amp; BNSS Sec 35 bars</li>
                <li>• Private bench prompts track CPC Order XVII &amp; BNSS Sec 346(2) caps</li>
                <li>• Printable cause-lists &amp; bilingual Odia/English corridor display</li>
              </ul>
            </article>

            <article className="rounded-lg border border-slate-200 bg-white p-6 space-y-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-md bg-amber-500/10 text-amber-800">
                <Languages className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-bold text-slate-950">Vernacular Legal Aid</h3>
              <p className="text-sm leading-relaxed text-slate-600">
                Assists DLSA front-office staff with Odia and Santali intake verification. Links
                extracted facts directly to 5-second audio clips, flags Odia OCR ambiguities, and
                evaluates five deterministic statutory gates backed by a SHA-256 signed rule bundle.
              </p>
              <ul className="space-y-1.5 pt-1 text-xs text-slate-700">
                <li>• Sec 12 + Odisha Rule 16(2) scrutiny routing (never auto-rejected)</li>
                <li>• Explicit Odia/English PLA Sec 22E non-appealability consent</li>
                <li>• Orissa e-Filing Rules 2024 PDF &amp; Kruti Dev font pre-check</li>
              </ul>
            </article>
          </div>
        </section>

        {/* How It Works (#how-it-works) */}
        <section id="how-it-works" className="border-y border-slate-200 bg-white">
          <div className="mx-auto max-w-6xl px-5 py-16">
            <div className="max-w-2xl">
              <h2 className="text-xs font-bold uppercase tracking-wider text-amber-700">
                How It Works
              </h2>
              <p className="mt-2 text-2xl font-bold tracking-tight text-slate-950">
                Three Steps from Morning Cause-List to Corridor Board
              </p>
            </div>

            <div className="mt-8 grid gap-8 md:grid-cols-3">
              {WORKFLOW_STEPS.map((item) => (
                <div key={item.step} className="space-y-2 border-t-2 border-[#0f4c5c] pt-4">
                  <span className="font-mono text-xs font-bold text-amber-700">{item.step}</span>
                  <h3 className="text-base font-bold text-slate-950">{item.title}</h3>
                  <p className="text-sm leading-relaxed text-slate-600">{item.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Impact Statistics (Simulation Results) */}
        <section className="bg-[#0b3945] text-white">
          <div className="mx-auto max-w-6xl px-5 py-14">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-teal-800 pb-4">
              <h2 className="text-lg font-bold tracking-tight">Measured Scheduling Impact</h2>
              <span className="rounded border border-amber-400/50 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                Simulation Results · 300-Case District Court Complex Model
              </span>
            </div>

            <div className="mt-8 grid gap-8 sm:grid-cols-3">
              {IMPACT_STATS.map((stat) => (
                <div key={stat.label} className="space-y-1">
                  <div className="font-mono text-4xl font-bold tracking-tight text-amber-300 tabular-nums">
                    {stat.value}
                  </div>
                  <div className="text-sm font-semibold text-white">{stat.label}</div>
                  <p className="text-xs text-teal-100/80">{stat.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Safeguards: Privacy, Offline, Zero-Write, Human Control */}
        <section className="mx-auto max-w-6xl px-5 py-16">
          <div className="max-w-2xl">
            <h2 className="text-xs font-bold uppercase tracking-wider text-amber-700">
              Institutional Safeguards
            </h2>
            <p className="mt-2 text-2xl font-bold tracking-tight text-slate-950">
              Designed for Legacy Hardware and Statutory Accountability
            </p>
          </div>

          <div className="mt-8 grid gap-6 sm:grid-cols-2">
            {SAFEGUARDS.map(({ icon: Icon, title, description }) => (
              <div
                key={title}
                className="flex items-start gap-3.5 rounded-lg border border-slate-200 bg-white p-5"
              >
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-slate-100 text-[#0f4c5c]">
                  <Icon className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-950">{title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{description}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Prominent CTA */}
        <section className="border-t border-slate-200 bg-white">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-5 py-12">
            <div className="space-y-1">
              <h2 className="text-xl font-bold text-slate-950">
                Ready to inspect the live courtroom console?
              </h2>
              <p className="text-sm text-slate-600">
                Launch the Wave Control Room, DLSA 5-Gate Inspector, Moharir Desk, or Corridor
                Display Board.
              </p>
            </div>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-md bg-[#0f4c5c] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0a3642]"
            >
              <ShieldCheck className="h-4 w-4 text-amber-300" />
              Access NyayaTarang Portal
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-[#fafaf9]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-6 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <Scale className="h-3.5 w-3.5 text-[#0f4c5c]" />
            <span className="font-semibold text-slate-900">NyayaTarang</span>
            <span>· Odisha District Court Operations &amp; Legal Aid Sidecar</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/court/scheduler" className="hover:text-[#0f4c5c]">
              Wave Scheduler
            </Link>
            <Link to="/court/intake" className="hover:text-[#0f4c5c]">
              DLSA Intake
            </Link>
            <Link to="/moharir" className="hover:text-[#0f4c5c]">
              Moharir Console
            </Link>
            <Link to="/display" className="hover:text-[#0f4c5c]">
              Corridor Board
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
