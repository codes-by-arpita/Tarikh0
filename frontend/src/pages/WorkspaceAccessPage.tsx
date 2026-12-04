import {
  ArrowLeft,
  ArrowRight,
  FileCheck2,
  Gavel,
  Monitor,
  Scale,
  ShieldCheck,
} from "lucide-react";
import { Link } from "react-router-dom";

const WORKSPACES = [
  {
    title: "Judge & Bench Clerk",
    roleTag: "Courtroom Control",
    description:
      "Manage cause lists, optimize hearing waves, approve schedules, and handle courtroom disruptions.",
    to: "/court",
    actionLabel: "Enter Judge Overview",
    icon: Gavel,
  },
  {
    title: "DLSA Officer",
    roleTag: "Legal Aid & Triage",
    description:
      "Review legal aid applications, verify voice transcripts, inspect statutory rules, and audit privacy compliance.",
    to: "/legal-aid",
    actionLabel: "Enter DLSA Legal Aid",
    icon: ShieldCheck,
  },
  {
    title: "Moharir",
    roleTag: "Courtyard & Filing",
    description:
      "Manage litigant and witness attendance, standby availability, and Orissa e-Filing PDF validation.",
    to: "/moharir",
    actionLabel: "Enter Moharir Console",
    icon: FileCheck2,
  },
  {
    title: "Corridor Display",
    roleTag: "Public Board",
    description:
      "Launch the public-facing, real-time bilingual court hearing information board.",
    to: "/display",
    actionLabel: "Open Corridor Board",
    icon: Monitor,
  },
] as const;

export function WorkspaceAccessPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#F2EFE9] text-[#1A262B]">
      {/* Minimal Institutional Header */}
      <header className="border-b border-[#D6D3CD] bg-[#FAF9F6]">
        <div className="mx-auto flex min-h-[64px] max-w-[980px] items-center justify-between gap-4 px-5 py-3 sm:px-8">
          <Link
            to="/"
            className="flex items-center gap-2.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#104B55]"
          >
            <Scale className="h-5 w-5 text-[#104B55]" aria-hidden="true" />
            <div className="leading-tight">
              <span className="block font-serif text-lg font-bold tracking-tight text-[#1A262B]">
                Tarikh0
              </span>
              <span className="block text-xs font-semibold uppercase tracking-wider text-[#4A5961]">
                Odisha District Courts
              </span>
            </div>
          </Link>

          <Link
            to="/"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded border border-[#D6D3CD] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#243338] transition-colors hover:border-[#104B55] hover:text-[#104B55] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#104B55]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Home
          </Link>
        </div>
      </header>

      {/* Main Workspace Selector */}
      <main className="mx-auto flex w-full max-w-[980px] flex-1 flex-col justify-center px-5 py-12 sm:px-8">
        <div className="max-w-2xl space-y-2.5">
          <p className="text-sm font-semibold tracking-wide text-[#8A6528]">
            Demo Workspace Selector
          </p>
          <h1 className="font-serif text-3xl font-bold tracking-tight text-[#1A262B] sm:text-4xl">
            Select a Courtroom or Legal Aid Workspace
          </h1>
          <p className="text-[15px] leading-relaxed text-[#334155] sm:text-base">
            Choose an operational role below to open the corresponding Tarikh0 console. No
            credentials are required in this demonstration environment.
          </p>
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2">
          {WORKSPACES.map(({ title, roleTag, description, to, actionLabel, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className="group flex flex-col justify-between rounded-md border border-[#D6D3CD] border-t-2 border-t-[#104B55]/75 bg-white p-6 transition-colors hover:border-[#104B55] hover:border-t-[#104B55] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#104B55]"
            >
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded bg-[#104B55]/10 text-[#104B55] transition-colors group-hover:bg-[#104B55] group-hover:text-white">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="text-[13px] font-bold uppercase tracking-wider text-[#8A6528]">
                    {roleTag}
                  </span>
                </div>

                <h2 className="mt-4 font-serif text-xl font-bold text-[#1A262B]">{title}</h2>
                <p className="mt-2 text-[15px] leading-relaxed text-[#334155]">{description}</p>
              </div>

              <div className="mt-6 border-t border-[#E2E8E5] pt-4">
                <span className="inline-flex items-center gap-2 rounded border border-[#104B55]/30 bg-[#104B55]/5 px-3.5 py-2 text-sm font-semibold text-[#104B55] transition-colors group-hover:border-[#104B55] group-hover:bg-[#104B55] group-hover:text-white">
                  {actionLabel}
                  <ArrowRight
                    className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </main>

      {/* Discreet Footer */}
      <footer className="border-t border-[#D6D3CD] bg-[#FAF9F6]">
        <div className="mx-auto flex max-w-[980px] flex-wrap items-center justify-between gap-3 px-5 py-4 text-xs font-medium text-[#4A5961] sm:px-8">
          <span>Tarikh0 · Zero-Write Judicial Sidecar</span>
          <span>Odisha District Courts · Demonstration Access</span>
        </div>
      </footer>
    </div>
  );
}
