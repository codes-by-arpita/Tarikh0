import { Lock, Video } from "lucide-react";
import { memo } from "react";
import {
  formatAdvocateName,
  formatCompactStage,
  formatShortCaseId,
} from "../../lib/formatters";
import type { CaseRecord, WaveSlot } from "../../types/contracts";

interface CaseCardProps {
  slot: WaveSlot;
  caseRecord?: CaseRecord;
  isSelected: boolean;
  isPulledStandby: boolean;
  onSelect: (slot: WaveSlot) => void;
}

const TIER_BORDER: Record<1 | 2 | 3 | 4, string> = {
  1: "border-l-[3px] border-l-rose-600",
  2: "border-l-[3px] border-l-amber-500",
  3: "border-l-[3px] border-l-slate-400",
  4: "border-l-[3px] border-l-slate-300",
};

export const CaseCard = memo(function CaseCard({
  slot,
  caseRecord,
  isSelected,
  isPulledStandby,
  onSelect,
}: CaseCardProps) {
  const shortId = formatShortCaseId(slot.cnr, caseRecord?.caseType);
  const advName = formatAdvocateName(slot.advocateId);
  const stagePill = caseRecord
    ? formatCompactStage(caseRecord.stage, caseRecord.caseType)
    : null;

  return (
    <button
      type="button"
      onClick={() => onSelect(slot)}
      title={
        slot.scheduleReason
          ? `${slot.cnr} · ${advName} · ${slot.scheduleReason} (${slot.estMins}m)`
          : `${slot.cnr} · ${advName} · Tier ${slot.urgencyTier} (${slot.estMins}m)`
      }
      className={[
        "w-full px-2 py-1.5 text-left transition-colors",
        TIER_BORDER[slot.urgencyTier],
        isPulledStandby
          ? "bg-teal-50/80"
          : isSelected
            ? "bg-teal-50/55 ring-1 ring-inset ring-[#0f4c5c]/40"
            : "bg-white hover:bg-slate-50",
      ].join(" ")}
    >
      {/* Line 1: Case ID + Duration (never truncated) */}
      <div className="flex items-center justify-between gap-1.5">
        <span className="font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
          {shortId}
        </span>
        <span className="shrink-0 font-mono text-xs text-slate-500 tabular-nums">
          {slot.estMins}m
        </span>
      </div>

      {/* Line 2: Advocate Name */}
      <div className="mt-0.5 truncate text-xs text-slate-600">{advName}</div>
      {slot.scheduleReason && (
        <div className="mt-0.5 truncate text-[11px] text-slate-500" title={slot.scheduleReason}>
          {slot.scheduleReason}
        </div>
      )}

      {/* Line 3: Compact Stage Pill + Constraint Icons */}
      <div className="mt-1 flex items-center justify-between gap-1">
        <span className="inline-flex items-center gap-1">
          {stagePill && (
            <span className="rounded bg-slate-100 px-1.5 py-0.2 text-[11px] font-medium text-slate-600">
              {stagePill}
            </span>
          )}
          {isPulledStandby && (
            <span className="text-[11px] font-semibold text-[#0f4c5c]" title="Pulled from Standby">
              Called
            </span>
          )}
        </span>

        <span className="inline-flex shrink-0 items-center gap-1">
          {slot.needsJailVc && (
            <span title="Jail Video-Conferencing Slot">
              <Video className="h-3 w-3 text-indigo-700" aria-label="Jail Video-Conferencing" />
            </span>
          )}
          {slot.notifiedLocked && (
            <span title="Locked arrival window">
              <Lock className="h-3 w-3 text-slate-500" aria-label="Locked rural arrival window" />
            </span>
          )}
        </span>
      </div>
    </button>
  );
});
