import { AlertTriangle, Lock, Video } from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";
import {
  formatAdvocateName,
  formatCompactStage,
  formatShortCaseId,
} from "../../lib/formatters";
import type { CaseRecord, WaveLabel, WaveSlot } from "../../types/contracts";
import { CaseCard } from "./CaseCard";

interface WaveMatrixGridProps {
  waves: WaveSlot[];
  allWaves: WaveSlot[];
  caseByCnr: Map<string, CaseRecord>;
  vcBoothCap: number;
  pulledStandbyCnr: string | null;
  selectedSlotId: string | null;
  onSelectSlot: (slot: WaveSlot) => void;
}

type MatrixViewMode = "overview" | "detailed";

const WAVE_COLUMNS: WaveLabel[] = ["10:30", "11:30", "12:30", "14:00", "15:00", "16:00"];
const WAVE_CAPACITY_MIN = 66;

const TIER_BORDER: Record<1 | 2 | 3 | 4, string> = {
  1: "border-l-[3px] border-l-rose-600",
  2: "border-l-[3px] border-l-amber-500",
  3: "border-l-[3px] border-l-slate-400",
  4: "border-l-[3px] border-l-slate-300",
};

export function WaveMatrixGrid({
  waves,
  allWaves,
  caseByCnr,
  vcBoothCap,
  pulledStandbyCnr,
  selectedSlotId,
  onSelectSlot,
}: WaveMatrixGridProps) {
  const [viewMode, setViewMode] = useState<MatrixViewMode>("overview");
  const [selectedCell, setSelectedCell] = useState<{ courtId: string; wave: WaveLabel } | null>(
    null
  );

  const { courts, cellMap, complexVcCounts } = useMemo(() => {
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
    }

    for (const slot of allWaves) {
      if (slot.needsJailVc && vcCounts[slot.waveLabel] !== undefined) {
        vcCounts[slot.waveLabel]++;
      }
    }

    return {
      courts: Array.from(courtSet).sort(),
      cellMap: map,
      complexVcCounts: vcCounts,
    };
  }, [waves, allWaves]);

  // Keep selectedCell valid when filters change
  useEffect(() => {
    if (courts.length === 0) {
      setSelectedCell(null);
      return;
    }
    if (!selectedCell || !courts.includes(selectedCell.courtId)) {
      const firstPopulatedWave =
        WAVE_COLUMNS.find((w) => (cellMap.get(`${courts[0]}::${w}`)?.length ?? 0) > 0) ??
        "10:30";
      setSelectedCell({ courtId: courts[0], wave: firstPopulatedWave });
    }
  }, [courts, cellMap, selectedCell]);

  if (courts.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
        No scheduled wave slots match the current courtroom, priority, or search filters.
      </div>
    );
  }

  const activeCell = selectedCell ?? { courtId: courts[0], wave: "10:30" as WaveLabel };
  const activeSlots = cellMap.get(`${activeCell.courtId}::${activeCell.wave}`) ?? [];
  const activeMins = activeSlots.reduce((sum, s) => sum + s.estMins, 0);
  const activeRemaining = WAVE_CAPACITY_MIN - activeMins;
  const activePct = Math.round((activeMins / WAVE_CAPACITY_MIN) * 100);

  return (
    <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      {/* Matrix Header Bar with Overview / Detailed Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
          <span className="font-semibold text-slate-900">Courtroom Schedule</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#0f4c5c]" />
            Available
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-amber-600" />
            Near / Over capacity
          </span>
          <span className="inline-flex items-center gap-1">
            <Lock className="h-3 w-3 text-slate-500" />
            Locked arrival
          </span>
        </div>

        <div
          className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs"
          role="group"
          aria-label="Schedule viewing mode"
        >
          <button
            type="button"
            onClick={() => setViewMode("overview")}
            className={
              viewMode === "overview"
                ? "rounded-md bg-white px-3 py-1 font-semibold text-slate-900 shadow-xs"
                : "rounded-md px-3 py-1 font-medium text-slate-600 hover:text-slate-900"
            }
          >
            Overview
          </button>
          <button
            type="button"
            onClick={() => setViewMode("detailed")}
            className={
              viewMode === "detailed"
                ? "rounded-md bg-white px-3 py-1 font-semibold text-slate-900 shadow-xs"
                : "rounded-md px-3 py-1 font-medium text-slate-600 hover:text-slate-900"
            }
          >
            Detailed
          </button>
        </div>
      </div>

      {/* Wave Matrix Table */}
      <div className={viewMode === "detailed" ? "max-h-[600px] overflow-auto" : "overflow-x-auto"}>
        <table className="w-full min-w-[860px] table-fixed border-collapse text-left">
          <thead className="sticky top-0 z-20 bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="sticky left-0 z-30 w-24 bg-slate-50 px-3 py-2 text-xs font-bold uppercase tracking-wider text-slate-600 border-r border-slate-200">
                Court
              </th>
              {WAVE_COLUMNS.map((wave) => {
                const vcUsed = complexVcCounts[wave];
                const vcOver = vcUsed > vcBoothCap;
                return (
                  <Fragment key={wave}>
                    {wave === "14:00" && (
                      <th
                        className="w-6 bg-amber-50/70 px-0.5 py-2 text-center align-middle border-r border-slate-200"
                        title="Lunch Recess: 1:30–2:00 PM"
                      >
                        <span className="text-[10px] font-bold uppercase text-amber-800">PM</span>
                      </th>
                    )}
                    <th className="px-2.5 py-2 text-xs font-semibold text-slate-700 border-r border-slate-200 last:border-r-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-sm font-bold text-[#0f4c5c]">{wave}</span>
                        <span
                          className={
                            vcOver
                              ? "inline-flex items-center gap-1 font-mono text-xs font-bold text-rose-700"
                              : "inline-flex items-center gap-1 font-mono text-xs font-medium text-slate-600"
                          }
                          title={`Complex-wide Jail VC usage across all 10 courts: ${vcUsed}/${vcBoothCap}`}
                        >
                          <Video className="h-3 w-3 text-indigo-700" />
                          {vcUsed}/{vcBoothCap} VC
                        </span>
                      </div>
                    </th>
                  </Fragment>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-200">
            {courts.map((courtId) => (
              <tr key={courtId} className="align-top">
                <th className="sticky left-0 z-10 bg-slate-50 px-3 py-3 text-xs font-bold text-slate-900 border-r border-slate-200 whitespace-nowrap">
                  {courtId.replace("_", " ")}
                </th>

                {WAVE_COLUMNS.map((wave) => {
                  const slots = cellMap.get(`${courtId}::${wave}`) ?? [];
                  const cellMins = slots.reduce((sum, s) => sum + s.estMins, 0);
                  const overloaded = cellMins > WAVE_CAPACITY_MIN;
                  const nearCap = cellMins >= 55;
                  const fillPct = Math.min(100, Math.round((cellMins / WAVE_CAPACITY_MIN) * 100));
                  const hasLocked = slots.some((s) => s.notifiedLocked);
                  const isCellSelected =
                    viewMode === "overview" &&
                    activeCell.courtId === courtId &&
                    activeCell.wave === wave;

                  return (
                    <Fragment key={`${courtId}-${wave}`}>
                      {wave === "14:00" && (
                        <td
                          className="bg-amber-50/40 border-r border-slate-200 text-center align-middle"
                          title="1:30–2:00 PM Lunch Recess"
                        >
                          {viewMode === "detailed" && (
                            <span className="inline-block [writing-mode:vertical-rl] rotate-180 text-[10px] font-semibold uppercase tracking-wider text-amber-800/75">
                              1:30–2:00 Recess
                            </span>
                          )}
                        </td>
                      )}

                      {viewMode === "overview" ? (
                        <td className="p-1.5 border-r border-slate-200 last:border-r-0">
                          <button
                            type="button"
                            onClick={() => setSelectedCell({ courtId, wave })}
                            className={[
                              "w-full rounded-md px-2.5 py-2 text-center transition-colors",
                              isCellSelected
                                ? "bg-teal-50/90 ring-1 ring-[#0f4c5c]"
                                : "hover:bg-slate-50",
                            ].join(" ")}
                          >
                            <div className="flex items-center justify-center gap-1 text-xs font-semibold text-slate-900">
                              <span>
                                {slots.length} {slots.length === 1 ? "case" : "cases"}
                              </span>
                              {hasLocked && (
                                <Lock className="h-3 w-3 text-slate-400" aria-label="Has locked arrival" />
                              )}
                            </div>
                            <div className="mx-auto my-1.5 h-1.5 w-full max-w-[96px] overflow-hidden rounded-full bg-slate-100">
                              <div
                                className={
                                  overloaded || nearCap
                                    ? "h-full bg-amber-600"
                                    : "h-full bg-[#0f4c5c]"
                                }
                                style={{ width: `${fillPct}%` }}
                              />
                            </div>
                            <div
                              className={
                                overloaded
                                  ? "font-mono text-xs font-semibold text-amber-800 tabular-nums"
                                  : "font-mono text-xs text-slate-500 tabular-nums"
                              }
                            >
                              {cellMins}/{WAVE_CAPACITY_MIN}m
                            </div>
                          </button>
                        </td>
                      ) : (
                        <td
                          className={
                            overloaded
                              ? "bg-amber-50/35 p-2 border-r border-slate-200 last:border-r-0"
                              : "p-2 border-r border-slate-200 last:border-r-0"
                          }
                        >
                          <div className="mb-1.5 space-y-1">
                            <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                              <span
                                className={
                                  overloaded
                                    ? "font-bold text-amber-800 inline-flex items-center gap-1"
                                    : "text-slate-600"
                                }
                              >
                                {overloaded && <AlertTriangle className="h-3 w-3 text-amber-700" />}
                                {cellMins}/{WAVE_CAPACITY_MIN}m
                              </span>
                              <span className="text-slate-400">
                                {slots.length} {slots.length === 1 ? "case" : "cases"}
                              </span>
                            </div>
                            <div className="h-1 w-full overflow-hidden bg-slate-100">
                              <div
                                className={
                                  overloaded ? "h-full bg-amber-600" : "h-full bg-[#0f4c5c]/75"
                                }
                                style={{ width: `${fillPct}%` }}
                              />
                            </div>
                          </div>

                          <div className="divide-y divide-slate-200/70">
                            {slots.length === 0 ? (
                              <div className="py-3 text-center text-xs text-slate-400">Open</div>
                            ) : (
                              slots.map((slot) => (
                                <CaseCard
                                  key={slot.slotId}
                                  slot={slot}
                                  caseRecord={caseByCnr.get(slot.cnr)}
                                  isSelected={selectedSlotId === slot.slotId}
                                  isPulledStandby={pulledStandbyCnr === slot.cnr}
                                  onSelect={onSelectSlot}
                                />
                              ))
                            )}
                          </div>
                        </td>
                      )}
                    </Fragment>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Selected Wave Cell Inspector (Overview Mode) */}
      {viewMode === "overview" && (
        <div className="border-t border-slate-200 bg-slate-50/40 px-5 py-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-950">
                {activeCell.courtId.replace("_", " ")} · {activeCell.wave} wave
              </h3>
              <p className="text-xs text-slate-600 tabular-nums">
                {activeSlots.length} {activeSlots.length === 1 ? "case" : "cases"} assigned ·{" "}
                {activeRemaining >= 0
                  ? `${activeRemaining} minutes capacity remaining`
                  : `${Math.abs(activeRemaining)} minutes over wave capacity`}
              </p>
            </div>
            <span
              className={`font-mono text-base font-bold tabular-nums ${
                activePct > 100 ? "text-amber-700" : "text-[#0f4c5c]"
              }`}
            >
              {activePct}%
            </span>
          </div>

          {activeSlots.length === 0 ? (
            <p className="py-3 text-xs text-slate-500">
              No cases assigned to this courtroom wave.
            </p>
          ) : (
            <div className="divide-y divide-slate-200/80 rounded-md border border-slate-200 bg-white">
              {activeSlots.map((slot) => {
                const record = caseByCnr.get(slot.cnr);
                const shortId = formatShortCaseId(slot.cnr, record?.caseType);
                const advName = formatAdvocateName(slot.advocateId);
                const stage = record
                  ? formatCompactStage(record.stage, record.caseType)
                  : null;
                const isPulled = pulledStandbyCnr === slot.cnr;

                return (
                  <button
                    key={slot.slotId}
                    type="button"
                    onClick={() => onSelectSlot(slot)}
                    title={slot.cnr}
                    className={[
                      "flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-slate-50",
                      TIER_BORDER[slot.urgencyTier],
                      selectedSlotId === slot.slotId ? "bg-teal-50/50" : "",
                    ].join(" ")}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-slate-900">
                          {shortId}
                        </span>
                        <span className="font-mono text-xs text-slate-400">{slot.cnr}</span>
                        {isPulled && (
                          <span className="rounded bg-teal-50 px-1.5 py-0.5 text-xs font-semibold text-[#0f4c5c]">
                            Called
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-600">
                        {advName}
                        {stage ? ` · ${stage}` : ""} · {slot.estMins}m
                      </div>
                      {slot.scheduleReason && (
                        <div className="text-[11px] text-slate-500 truncate" title={slot.scheduleReason}>
                          {slot.scheduleReason}
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2 text-slate-500">
                      {slot.needsJailVc && (
                        <span title="Jail Video-Conferencing Slot">
                          <Video className="h-4 w-4 text-indigo-700" />
                        </span>
                      )}
                      {slot.notifiedLocked && (
                        <span title="Locked arrival window">
                          <Lock className="h-4 w-4 text-slate-500" />
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
