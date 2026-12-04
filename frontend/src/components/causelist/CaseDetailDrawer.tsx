import { AlertTriangle, Lock, Video, X } from "lucide-react";
import { useEffect } from "react";
import {
  formatAdvocateName,
  formatCaseStage,
  formatCaseType,
  formatReadinessStatus,
  formatSummonsSource,
} from "../../lib/formatters";
import type { CaseRecord } from "../../types/contracts";

interface CaseDetailDrawerProps {
  record: CaseRecord | null;
  onClose: () => void;
}

export function CaseDetailDrawer({ record, onClose }: CaseDetailDrawerProps) {
  useEffect(() => {
    if (!record) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [record, onClose]);

  if (!record) return null;

  const isReady = record.readinessStatus === "READY" || record.readinessStatus === "IVR_CONFIRMED";

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="case-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#0b3945] px-5 py-4 text-white">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-teal-200">
              CIS Case Inspection
            </div>
            <h3 id="case-drawer-title" className="font-mono text-base font-bold">
              {record.cnr}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-teal-100 hover:bg-white/10 hover:text-white"
            aria-label="Close Case Detail Drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs font-semibold uppercase text-slate-500">Courtroom</div>
              <div className="mt-0.5 font-semibold text-slate-900">
                {record.courtId.replace("_", " ")}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs font-semibold uppercase text-slate-500">Case Type</div>
              <div className="mt-0.5 font-semibold text-slate-900">
                {formatCaseType(record.caseType)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs font-semibold uppercase text-slate-500">Hearing Stage</div>
              <div className="mt-0.5 font-semibold text-slate-900">
                {formatCaseStage(record.stage, record.caseType)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs font-semibold uppercase text-slate-500">Advocate</div>
              <div className="mt-0.5 font-semibold text-slate-900">
                {formatAdvocateName(record.advocateId)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs font-semibold uppercase text-slate-500">Priority Tier</div>
              <div className="mt-0.5 font-semibold text-slate-900">Tier {record.urgencyTier}</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs font-semibold uppercase text-slate-500">Est. Duration</div>
              <div className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums">
                {record.estMins} min
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold uppercase text-slate-500">
                Readiness Gate Verdict
              </span>
              <span
                className={
                  isReady
                    ? "rounded bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-800 border border-emerald-200"
                    : "rounded bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-900 border border-amber-200"
                }
              >
                {formatReadinessStatus(record.readinessStatus)}
              </span>
            </div>
            <div className="text-slate-700">
              Summons / Source:{" "}
              <span className="font-semibold text-slate-900">
                {formatSummonsSource(record.summonsSource)}
              </span>
            </div>
            {record.passoverReason && (
              <div className="flex items-start gap-2 rounded border border-amber-200 bg-amber-50 p-2.5 text-amber-950">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                <span>{record.passoverReason}</span>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-slate-200 p-3.5 space-y-2">
            <div className="text-[13px] font-semibold uppercase text-slate-500">
              Scheduling &amp; Bench Constraints
            </div>
            <div className="flex flex-wrap gap-2">
              {record.needsJailVc && (
                <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-1 text-[13px] font-semibold text-indigo-800">
                  <Video className="h-3.5 w-3.5" />
                  Requires Jail VC Booth
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-[13px] font-medium text-slate-700">
                <Lock className="h-3.5 w-3.5" />
                Adjournments Used: {record.adjournmentsUsed} / 3
              </span>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-200 bg-slate-50 px-5 py-3 text-right">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
