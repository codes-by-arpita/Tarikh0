import { EyeOff, Lock, Video } from "lucide-react";
import { useMemo, useState } from "react";
import type { WaveLabel, WaveSlot } from "../../types/contracts";
import { CaseCard } from "./CaseCard";

interface WaveGridProps {
  waves: WaveSlot[];
  vcBoothCap: number;
  pulledStandbyCnr: string | null;
}

const WAVE_COLUMNS: WaveLabel[] = ["10:30", "11:30", "12:30", "14:00", "15:00", "16:00"];

export function WaveGrid({ waves, vcBoothCap, pulledStandbyCnr }: WaveGridProps) {
  const [selectedSlot, setSelectedSlot] = useState<WaveSlot | null>(null);

  const groupedByWave = useMemo(() => {
    const map: Record<WaveLabel, WaveSlot[]> = {
      "10:30": [],
      "11:30": [],
      "12:30": [],
      "14:00": [],
      "15:00": [],
      "16:00": [],
    };
    for (const slot of waves) {
      if (map[slot.waveLabel]) {
        map[slot.waveLabel].push(slot);
      }
    }
    return map;
  }, [waves]);

  return (
    <div className="space-y-3">
      {selectedSlot && (
        <div className="rounded-xl border border-teal-200 bg-white p-3.5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-bold text-slate-900">
                  {selectedSlot.cnr}
                </span>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                  {selectedSlot.courtId.replace("_", " ")} · Wave {selectedSlot.waveLabel}
                </span>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">
                  Advocate {selectedSlot.advocateId}
                </span>
                {selectedSlot.notifiedLocked && (
                  <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                    <Lock className="h-3 w-3" /> Rural Morning Lock
                  </span>
                )}
              </div>

              <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
                <div className="flex items-center gap-1.5 font-semibold">
                  <EyeOff className="h-3.5 w-3.5 text-amber-700" />
                  Private Judicial Prompt — Not Shared on Public/Bar Views
                </div>
                <div className="mt-1 flex flex-wrap gap-4 text-[11px] text-slate-700">
                  <span>
                    CPC Order XVII Rule 1:{" "}
                    <strong className="tabular-nums">
                      {Math.min(selectedSlot.adjournmentsUsed, 3)} / 3
                    </strong>{" "}
                    adjournments used
                  </span>
                  <span>
                    BNSS Sec 346(2):{" "}
                    <strong className="tabular-nums">
                      {Math.min(selectedSlot.adjournmentsUsed, 2)} / 2
                    </strong>{" "}
                    criminal trial adjournments
                  </span>
                  {selectedSlot.judgePrivateAdjournmentPrompt && (
                    <span className="font-semibold text-rose-800">
                      Alert: {selectedSlot.judgePrivateAdjournmentPrompt}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedSlot(null)}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-6">
        {WAVE_COLUMNS.map((label) => {
          const colSlots = groupedByWave[label];
          const totalMins = colSlots.reduce((sum, s) => sum + s.estMins, 0);
          const vcCount = colSlots.filter((s) => s.needsJailVc).length;
          const isOverBuffer = totalMins > 66;

          return (
            <div
              key={label}
              className="flex flex-col rounded-xl border border-slate-200 bg-slate-100/70"
            >
              <div className="border-b border-slate-200 bg-white px-3 py-2.5 rounded-t-xl">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-sm font-bold text-[#0f4c5c]">{label}</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 tabular-nums">
                    {colSlots.length} cases
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] tabular-nums">
                  <span className={isOverBuffer ? "font-semibold text-amber-700" : "text-slate-600"}>
                    {totalMins} / 66 min
                  </span>
                  <span className="inline-flex items-center gap-1 text-indigo-700 font-medium">
                    <Video className="h-3 w-3" />
                    {vcCount} / {vcBoothCap}
                  </span>
                </div>
              </div>

              <div className="max-h-[420px] space-y-2 overflow-y-auto p-2">
                {colSlots.length === 0 ? (
                  <div className="py-6 text-center text-[11px] text-slate-400">
                    No slots in filter
                  </div>
                ) : (
                  colSlots.map((slot) => (
                    <CaseCard
                      key={slot.slotId}
                      slot={slot}
                      isSelected={selectedSlot?.slotId === slot.slotId}
                      isPulledStandby={pulledStandbyCnr === slot.cnr}
                      onSelect={setSelectedSlot}
                    />
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
