import { ChevronDown, ChevronUp, Clock } from "lucide-react";
import { useMemo, useState } from "react";
import {
  formatAdvocateName,
  formatCaseStage,
  formatCaseType,
  formatShortCaseId,
  WAVE_LABELS,
} from "../../lib/formatters";
import type { CaseRecord, WaveLabel, WaveSlot } from "../../types/contracts";

interface UnscheduledReadyDrawerProps {
  unscheduledReadyCases: CaseRecord[];
  waves: WaveSlot[];
  vcBoothCap: number;
  onSelectCase?: (record: CaseRecord) => void;
}

type BottleneckReason = "Capacity Full" | "Advocate Clash" | "Jail-VC Limit";

function inferBottleneck(
  item: CaseRecord,
  waves: WaveSlot[],
  vcBoothCap: number
): BottleneckReason {
  const courtWaves = new Map<WaveLabel, number>();
  const vcPerWave = new Map<WaveLabel, number>();
  const advBusyWaves = new Set<WaveLabel>();

  for (const s of waves) {
    if (s.courtId === item.courtId) {
      courtWaves.set(s.waveLabel, (courtWaves.get(s.waveLabel) ?? 0) + s.estMins);
    }
    if (s.needsJailVc) {
      vcPerWave.set(s.waveLabel, (vcPerWave.get(s.waveLabel) ?? 0) + 1);
    }
    if (s.advocateId === item.advocateId && s.courtId !== item.courtId) {
      advBusyWaves.add(s.waveLabel);
    }
  }

  let hasCapacity = false;
  let blockedByVc = false;
  let blockedByAdv = false;

  for (const w of WAVE_LABELS) {
    if ((courtWaves.get(w) ?? 0) + item.estMins <= 66) {
      hasCapacity = true;
      if (item.needsJailVc && (vcPerWave.get(w) ?? 0) >= vcBoothCap) {
        blockedByVc = true;
      }
      if (advBusyWaves.has(w)) {
        blockedByAdv = true;
      }
    }
  }

  if (!hasCapacity) return "Capacity Full";
  if (blockedByVc) return "Jail-VC Limit";
  if (blockedByAdv) return "Advocate Clash";
  return "Capacity Full";
}

const BOTTLENECK_CLASS: Record<BottleneckReason, string> = {
  "Capacity Full": "bg-amber-50 text-amber-900 border-amber-200",
  "Advocate Clash": "bg-rose-50 text-rose-800 border-rose-200",
  "Jail-VC Limit": "bg-indigo-50 text-indigo-800 border-indigo-200",
};

export function UnscheduledReadyDrawer({
  unscheduledReadyCases,
  waves,
  vcBoothCap,
  onSelectCase,
}: UnscheduledReadyDrawerProps) {
  const [expanded, setExpanded] = useState(false);

  const entries = useMemo(
    () =>
      unscheduledReadyCases.map((item) => ({
        item,
        reason: inferBottleneck(item, waves, vcBoothCap),
      })),
    [unscheduledReadyCases, waves, vcBoothCap]
  );

  return (
    <div className="rounded-lg border border-slate-200 bg-white">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between px-4 py-2.5 text-left hover:bg-slate-50/70"
      >
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-[#0f4c5c]" />
          <span className="text-sm font-semibold text-slate-900">
            Unscheduled Ready Cases ({unscheduledReadyCases.length})
          </span>
          <span className="hidden text-xs text-slate-500 sm:inline">
            Ready cases unplaced due to courtroom wave capacity, advocate clashes, or Jail-VC limits
          </span>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 text-slate-500" />
        ) : (
          <ChevronDown className="h-4 w-4 text-slate-500" />
        )}
      </button>

      {expanded && (
        <div className="max-h-72 overflow-y-auto border-t border-slate-200 divide-y divide-slate-100">
          {entries.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500">
              All ready cases in this docket are assigned to a hearing wave.
            </p>
          ) : (
            entries.map(({ item, reason }) => (
              <button
                key={item.cnr}
                type="button"
                onClick={() => onSelectCase?.(item)}
                className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-2 text-left text-xs hover:bg-slate-50"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className="font-mono font-semibold text-slate-900"
                    title={item.cnr}
                  >
                    {formatShortCaseId(item.cnr, item.caseType)}
                  </span>
                  <span className="text-slate-500">{item.courtId.replace("_", " ")}</span>
                  <span className="text-slate-700">
                    {formatCaseType(item.caseType)} · {formatCaseStage(item.stage, item.caseType)}
                  </span>
                  <span className="text-slate-600">{formatAdvocateName(item.advocateId)}</span>
                </div>
                <span
                  className={`rounded border px-2 py-0.5 text-xs font-semibold ${BOTTLENECK_CLASS[reason]}`}
                >
                  {reason}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
