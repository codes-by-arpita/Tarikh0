import { CheckCircle2, ShieldCheck, TriangleAlert, X } from "lucide-react";
import { useEffect } from "react";

interface HonestyLedgerModalProps {
  open: boolean;
  onClose: () => void;
}

const LEDGER_ROWS = [
  {
    subsystem: "Bailey-Welch 6-Wave MILP Solver",
    engine: "HiGHS Linear / MILP Optimizer (:8000 via :8080)",
    status: "LIVE_ENGINE",
    note: "Deterministic optimization with rural morning wave lock & VC booth cap.",
  },
  {
    subsystem: "5-Gate Statutory Rule Engine",
    engine: "SHA-256 Signed YAML Bundle (v2026.12)",
    status: "LIVE_ENGINE",
    note: "Sec 12, PLA Sec 22E, Vicky Kumar vs BNSS 479(2), IPC/BNS cutoff, LSMS.",
  },
  {
    subsystem: "Nipun-Safe Privacy Proxy",
    engine: "Local Presidio NER + Odisha Mouza/School Rules",
    status: "LIVE_ENGINE",
    note: "Fail-closed 0-byte external cloud egress for POCSO & juvenile intakes.",
  },
  {
    subsystem: "Orissa e-Filing PDF Validator",
    engine: "Apache PDFBox 3.0",
    status: "LIVE_ENGINE",
    note: "Checks <=45 char filename, forbidden symbols, Kruti Dev legacy fonts, pagination.",
  },
  {
    subsystem: "CIS / NSTEP / HRMS Police Feed",
    engine: "NIC-Gated Judicial & Police Data Bus",
    status: "SANDBOX",
    note: "Zero-Write sidecar mode; simulates official NIC schema v2026.12.",
  },
  {
    subsystem: "Odia / Santali Feature-Phone IVR",
    engine: "Twilio Voice / DTMF Webhook Adapter",
    status: "SANDBOX",
    note: "Runs in local sandbox when Twilio credentials are absent.",
  },
] as const;

export function HonestyLedgerModal({ open, onClose }: HonestyLedgerModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="honesty-ledger-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#0f4c5c] px-5 py-3.5 text-white">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-teal-200" />
            <div>
              <h2 id="honesty-ledger-title" className="text-sm font-semibold tracking-wide">
                Tarikh&apos;0&apos; Honesty Ledger — Live Engines vs. Sandbox Adapters
              </h2>
              <p className="text-[13px] text-teal-100">
                Single-Gateway (:8080) Institutional Provenance &amp; Zero-Write Transparency
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-teal-100 hover:bg-white/10 hover:text-white"
            aria-label="Close Honesty Ledger"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto p-5">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[13px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2 pr-3">Subsystem</th>
                <th className="py-2 pr-3">Execution Engine</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Institutional Scope</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {LEDGER_ROWS.map((row) => {
                const isLive = row.status === "LIVE_ENGINE";
                return (
                  <tr key={row.subsystem} className="align-top">
                    <td className="py-2.5 pr-3 font-semibold text-slate-900">{row.subsystem}</td>
                    <td className="py-2.5 pr-3 font-mono text-[13px] text-slate-700">{row.engine}</td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      {isLive ? (
                        <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
                          LIVE ENGINE
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-900">
                          <TriangleAlert className="h-3 w-3" />
                          SANDBOX v2026.12
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 text-slate-600">{row.note}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs text-slate-600">
          <span>All frontend requests route exclusively through Spring Boot (:8080).</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
