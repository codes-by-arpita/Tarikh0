import { Lock, Video } from "lucide-react";
import { memo } from "react";
import type { WaveSlot } from "../../types/contracts";

interface CaseCardProps {
  slot: WaveSlot;
  isSelected: boolean;
  isPulledStandby: boolean;
  onSelect: (slot: WaveSlot) => void;
}

const TIER_BADGE: Record<1 | 2 | 3, string> = {
  1: "bg-rose-50 text-rose-800 border-rose-200",
  2: "bg-amber-50 text-amber-800 border-amber-200",
  3: "bg-slate-100 text-slate-700 border-slate-200",
};

export const CaseCard = memo(function CaseCard({
  slot,
  isSelected,
  isPulledStandby,
  onSelect,
}: CaseCardProps) {
  return (
    <button
      type="button"
      onClick={() => onSelect(slot)}
      className={[
        "w-full rounded-lg border p-2 text-left transition-colors",
        isPulledStandby
          ? "border-l-4 border-l-[#0f4c5c] border-teal-300 bg-teal-50/50"
          : isSelected
            ? "border-[#0f4c5c] bg-teal-50/30 ring-1 ring-[#0f4c5c]"
            : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60",
      ].join(" ")}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="truncate font-mono text-[11px] font-semibold text-slate-900">
          {slot.cnr}
        </span>
        <span
          className={`shrink-0 rounded border px-1.5 py-0.2 text-[10px] font-bold ${TIER_BADGE[slot.urgencyTier]}`}
        >
          T{slot.urgencyTier}
        </span>
      </div>

      <div className="mt-1 flex items-center justify-between text-[11px] text-slate-600">
        <span className="truncate">
          {slot.courtId.replace("_", " ")} · {slot.advocateId}
        </span>
        <span className="font-mono text-[10px] text-slate-500 tabular-nums">{slot.estMins}m</span>
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-1">
        <div className="flex items-center gap-1.5">
          {slot.needsJailVc && (
            <span
              className="inline-flex items-center gap-0.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700"
              title="Jail Video-Conferencing Slot"
            >
              <Video className="h-2.5 w-2.5" />
              VC
            </span>
          )}
          {slot.notifiedLocked && (
            <span
              className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700"
              title="Rural Wave Locked — start time cannot move earlier"
            >
              <Lock className="h-2.5 w-2.5 text-slate-600" />
              Locked
            </span>
          )}
        </div>
        {isPulledStandby && (
          <span className="rounded bg-[#0f4c5c] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
            Standby Pull
          </span>
        )}
      </div>
    </button>
  );
});
