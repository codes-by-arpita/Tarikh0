import { AlertTriangle, Video } from "lucide-react";
import { useMemo } from "react";
import type { WaveLabel, WaveSlot } from "../../types/contracts";
import { CaseCard } from "./CaseCard";

interface WaveMatrixGridProps {
  waves: WaveSlot[];
  vcBoothCap: number;
  pulledStandbyCnr: string | null;
  selectedSlotId: string | null;
  onSelectSlot: (slot: WaveSlot) => void;
}

const WAVE_COLUMNS: WaveLabel[] = ["10:30", "11:30", "12:30", "14:00", "15:00", "16:00"];
const WAVE_CAPACITY_MIN = 66;

export function WaveMatrixGrid({
  waves,
  vcBoothCap,
  pulledStandbyCnr,
  selectedSlotId,
  onSelectSlot,
}: WaveMatrixGridProps) {
  const { courts, cellMap, waveVcCounts } = useMemo(() => {
    const courtSet = new Set<string>();
    const map = new Map<string, WaveSlot[]>();
    const vcCounts: Record<WaveLabel, number> = {
      "10:30": 0,
      "11:30": 0,
      "12:30": 0,
      "14:00": 0,
      "15:00": 0,
      "16:00": 0,
    };

    for (const slot of waves) {
      courtSet.add(slot.courtId);
      const key = `${slot.courtId}::${slot.waveLabel}`;
      const list = map.get(key) ?? [];
      list.push(slot);
      map.set(key, list);
      if (slot.needsJailVc && vcCounts[slot.waveLabel] !== undefined) {
        vcCounts[slot.waveLabel]++;
      }
    }

    return {
      courts: Array.from(courtSet).sort(),
      cellMap: map,
      waveVcCounts: vcCounts,
    };
  }, [waves]);

  if (courts.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
        No scheduled wave slots match the current courtroom, priority, or search filters.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full min-w-[1040px] border-collapse text-left">
        <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200">
          <tr>
            <th className="w-32 px-3 py-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-600 border-r border-slate-200">
              Courtroom
            </th>
            {WAVE_COLUMNS.map((wave) => {
              const vcUsed = waveVcCounts[wave];
              const vcOver = vcUsed > vcBoothCap;
              return (
                <th
                  key={wave}
                  className="px-2.5 py-2 text-[11px] font-semibold text-slate-700 border-r border-slate-200 last:border-r-0"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-sm font-bold text-[#0f4c5c]">{wave}</span>
                    <span
                      className={
                        vcOver
                          ? "inline-flex items-center gap-1 rounded bg-rose-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-800 border border-rose-200"
                          : "inline-flex items-center gap-1 rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-800"
                      }
                      title="Shared Jail VC Booth usage across courtrooms in this wave"
                    >
                      <Video className="h-3 w-3" />
                      {vcUsed}/{vcBoothCap}
                    </span>
                  </div>
                </th>
              );
            })}
          </tr>
        </thead>

        <tbody className="divide-y divide-slate-200">
          {courts.map((courtId) => (
            <tr key={courtId} className="align-top">
              <th className="bg-slate-50/70 px-3 py-3 text-xs font-bold text-slate-900 border-r border-slate-200 whitespace-nowrap">
                {courtId.replace("_", " ")}
              </th>

              {WAVE_COLUMNS.map((wave) => {
                const slots = cellMap.get(`${courtId}::${wave}`) ?? [];
                const cellMins = slots.reduce((sum, s) => sum + s.estMins, 0);
                const overloaded = cellMins > WAVE_CAPACITY_MIN;
                const remainingMins = WAVE_CAPACITY_MIN - cellMins;

                return (
                  <td
                    key={`${courtId}-${wave}`}
                    className={
                      overloaded
                        ? "bg-amber-50/40 p-2 border-r border-slate-200 last:border-r-0 min-w-[168px]"
                        : "p-2 border-r border-slate-200 last:border-r-0 min-w-[168px]"
                    }
                  >
                    <div className="mb-1.5 flex items-center justify-between text-[10px] font-mono tabular-nums">
                      <span
                        className={
                          overloaded ? "font-bold text-amber-800 inline-flex items-center gap-1" : "text-slate-500"
                        }
                      >
                        {overloaded && <AlertTriangle className="h-3 w-3 text-amber-700" />}
                        {cellMins}/{WAVE_CAPACITY_MIN}m
                      </span>
                      <span className={remainingMins < 0 ? "text-rose-700 font-semibold" : "text-slate-400"}>
                        {remainingMins >= 0 ? `${remainingMins}m free` : `${Math.abs(remainingMins)}m over`}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {slots.length === 0 ? (
                        <div className="rounded border border-dashed border-slate-200 py-3 text-center text-[10px] text-slate-400">
                          Open
                        </div>
                      ) : (
                        slots.map((slot) => (
                          <CaseCard
                            key={slot.slotId}
                            slot={slot}
                            isSelected={selectedSlotId === slot.slotId}
                            isPulledStandby={pulledStandbyCnr === slot.cnr}
                            onSelect={onSelectSlot}
                          />
                        ))
                      )}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
