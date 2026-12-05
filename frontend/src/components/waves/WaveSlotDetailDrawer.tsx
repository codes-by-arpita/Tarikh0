import { EyeOff, Lock, Video, X } from "lucide-react";
import { useEffect } from "react";
import {
  formatAdvocateName,
  formatCaseStage,
  formatCaseType,
  humanizeCode,
} from "../../lib/formatters";
import type { CaseRecord, WaveSlot } from "../../types/contracts";

interface WaveSlotDetailDrawerProps {
  slot: WaveSlot | null;
  caseRecord?: CaseRecord;
  onClose: () => void;
}

export function WaveSlotDetailDrawer({
  slot,
  caseRecord,
  onClose,
}: WaveSlotDetailDrawerProps) {
  useEffect(() => {
    if (!slot) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [slot, onClose]);

  if (!slot) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wave-slot-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#0b3945] px-5 py-4 text-white">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-teal-200">
              Scheduled Wave Slot · {slot.courtId.replace("_", " ")} · {slot.waveLabel}
            </div>
            <h3 id="wave-slot-drawer-title" className="font-mono text-base font-bold">
              {slot.cnr}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-teal-100 hover:bg-white/10 hover:text-white"
            aria-label="Close Wave Slot Drawer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs font-semibold uppercase text-slate-500">Wave Status</div>
              <div className="mt-0.5 font-semibold text-[#0f4c5c]">
                {humanizeCode(slot.status)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs font-semibold uppercase text-slate-500">Advocate</div>
              <div className="mt-0.5 font-semibold text-slate-900">
                {formatAdvocateName(slot.advocateId)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs font-semibold uppercase text-slate-500">Priority Tier</div>
              <div className="mt-0.5 font-semibold text-slate-900">Tier {slot.urgencyTier}</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-xs font-semibold uppercase text-slate-500">Allocated Time</div>
              <div className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums">
                {slot.estMins} min
              </div>
            </div>
            {caseRecord && (
              <>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-xs font-semibold uppercase text-slate-500">Case Type</div>
                  <div className="mt-0.5 font-semibold text-slate-900">
                    {formatCaseType(caseRecord.caseType)}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="text-xs font-semibold uppercase text-slate-500">Stage</div>
                  <div className="mt-0.5 font-semibold text-slate-900">
                    {formatCaseStage(caseRecord.stage, caseRecord.caseType)}
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {slot.notifiedLocked && (
              <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-100 px-2.5 py-1 text-[13px] font-semibold text-slate-800">
                <Lock className="h-3.5 w-3.5" />
                Rural Morning Wave Locked
              </span>
            )}
            {slot.needsJailVc && (
              <span className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2.5 py-1 text-[13px] font-semibold text-indigo-800">
                <Video className="h-3.5 w-3.5" />
                Uses Shared Jail VC Booth
              </span>
            )}
          </div>

          {slot.scheduleReason && (
            <div className="rounded-md border border-teal-200 bg-teal-50/70 px-3 py-2 text-xs text-[#0f4c5c]">
              <span className="font-semibold">Priority Reason:</span> {slot.scheduleReason}
            </div>
          )}

          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 text-amber-950 space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold">
              <EyeOff className="h-3.5 w-3.5 text-amber-700" />
              Private Judicial Prompt — Not Shared on Public/Bar Views
            </div>
            <div className="flex flex-wrap gap-4 text-[13px] text-slate-700">
              <span>
                CPC Order XVII Rule 1:{" "}
                <strong className="tabular-nums">{Math.min(slot.adjournmentsUsed, 3)} / 3</strong>
              </span>
              <span>
                BNSS Sec 346(2):{" "}
                <strong className="tabular-nums">{Math.min(slot.adjournmentsUsed, 2)} / 2</strong>
              </span>
            </div>
            {slot.judgePrivateAdjournmentPrompt && (
              <p className="text-[13px] font-semibold text-rose-800">
                {slot.judgePrivateAdjournmentPrompt}
              </p>
            )}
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
