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
      "Manage cause lists, optimize hearing waves, approve schedules and handle courtroom disruptions.",
    to: "/court",
    actionLabel: "Enter Judge Overview",
    icon: Gavel,
  },
  {
    title: "DLSA Officer",
    roleTag: "Legal Aid & Triage",
    description:
      "Review legal aid applications, verify voice transcripts, inspect statutory rules and privacy compliance.",
    to: "/legal-aid",
    actionLabel: "Enter DLSA Legal Aid",
    icon: ShieldCheck,
  },
  {
    title: "Moharir",
    roleTag: "Courtyard & Filing",
    description:
      "Manage litigant and witness attendance, standby availability and PDF filing validation.",
    to: "/moharir",
    actionLabel: "Enter Moharir Console",
    icon: FileCheck2,
  },
  {
    title: "Corridor Display",
    roleTag: "Public Board",
    description:
      "Launch the public-facing, real-time court hearing information board.",
    to: "/display",
    actionLabel: "Open Corridor Board",
    icon: Monitor,
  },
] as const;

export function WorkspaceAccessPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#fafaf9] text-slate-900">
      {/* Minimal Institutional Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-3.5">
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

          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Home
          </Link>
        </div>
      </header>

      {/* Main Workspace Selector */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-5 py-12">
        <div className="max-w-2xl space-y-2">
          <div className="inline-flex items-center rounded border border-amber-300/80 bg-amber-50/70 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-amber-900">
            Demo Workspace Selector
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            Select a Courtroom or Legal Aid Workspace
          </h1>
          <p className="text-sm leading-relaxed text-slate-600">
            Choose an operational role below to open the corresponding NyayaTarang console. No
            credentials are required in this demonstration environment.
          </p>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {WORKSPACES.map(({ title, roleTag, description, to, actionLabel, icon: Icon }) => (
            <div
              key={to}
              className="group flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-6 transition-colors hover:border-[#0f4c5c] hover:bg-slate-50/40"
            >
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-md bg-[#0f4c5c]/10 text-[#0f4c5c]">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">
                    {roleTag}
                  </span>
                </div>

                <h2 className="mt-4 text-base font-bold text-slate-950">{title}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{description}</p>
              </div>

              <div className="mt-6 pt-3 border-t border-slate-100">
                <Link
                  to={to}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0f4c5c] transition-colors group-hover:text-[#0a3642]"
                >
                  {actionLabel}
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      </main>

      {/* Discreet Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-4 text-xs text-slate-500">
          <span>NyayaTarang · Zero-Write Judicial Sidecar</span>
          <span>Odisha District Courts · Demonstration Access</span>
        </div>
      </footer>
    </div>
  );
}
