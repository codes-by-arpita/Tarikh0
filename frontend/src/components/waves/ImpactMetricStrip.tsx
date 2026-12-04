import { useState } from "react";
import type { WaveScheduleResponse } from "../../types/contracts";

interface ImpactMetricStripProps {
  schedule: WaveScheduleResponse;
  totalImported: number;
  unscheduledReadyCount: number;
  passoverCount: number;
  advocateClashCount: number;
  advocateCourtShifts: number;
  isOffline: boolean;
}

export function ImpactMetricStrip({
  schedule,
  totalImported,
  unscheduledReadyCount,
  passoverCount,
  advocateClashCount,
  advocateCourtShifts,
  isOffline,
}: ImpactMetricStripProps) {
  const [showBenchmarks, setShowBenchmarks] = useState(false);

  const scheduledCount = schedule.waves.length;
  const displayedClashes = Math.round(
    schedule.sourceMode === "LIVE_ENGINE" ? schedule.clashesAfter : advocateClashCount
  );
  const displayedShifts = Math.round(
    schedule.sourceMode === "LIVE_ENGINE" ? schedule.blocksAfter : advocateCourtShifts
  );
  const displayedThroughput = Math.round(
    schedule.sourceMode === "LIVE_ENGINE" ? schedule.effectiveHearingsAfter : scheduledCount
  );

  const blockReduction =
    schedule.blocksBefore > 0
      ? Math.round(((schedule.blocksBefore - displayedShifts) / schedule.blocksBefore) * 1000) / 10
      : 0;
  const hearingGain =
    schedule.effectiveHearingsBefore > 0
      ? Math.round(
          ((displayedThroughput - schedule.effectiveHearingsBefore) /
            schedule.effectiveHearingsBefore) *
            1000
        ) / 10
      : 0;
  const waitReduction =
    schedule.waitBeforeMin > 0
      ? Math.round(((schedule.waitBeforeMin - schedule.waitAfterMin) / schedule.waitBeforeMin) * 1000) /
        10
      : 0;

  const isSandbox = isOffline || schedule.sourceMode !== "LIVE_ENGINE";

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between px-0.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Schedule Summary
        </span>
        <button
          type="button"
          onClick={() => setShowBenchmarks((p) => !p)}
          className="text-xs font-medium text-[#0f4c5c] hover:underline"
        >
          {showBenchmarks ? "Hide baseline comparison" : "Compare vs static baseline"}
        </button>
      </div>

      {/* Clean Unified Statistics Strip */}
      <div className="grid grid-cols-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white sm:grid-cols-3 lg:grid-cols-5 lg:divide-x lg:divide-y-0">
        <div className="px-3.5 py-2.5">
          <div className="text-xs font-medium text-slate-500 whitespace-nowrap">Scheduled</div>
          <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
            <span className="text-xl font-semibold text-slate-950">{scheduledCount}</span>
            <span className="text-xs text-slate-500 whitespace-nowrap">of {totalImported} cases</span>
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <div className="text-xs font-medium text-slate-500 whitespace-nowrap">Not Scheduled</div>
          <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
            <span className="text-xl font-semibold text-amber-700">{unscheduledReadyCount}</span>
            <span className="text-xs text-slate-500 whitespace-nowrap">
              unplaced · {passoverCount} held
            </span>
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <div className="text-xs font-medium text-slate-500 whitespace-nowrap">Advocate Clashes</div>
          <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
            <span
              className={`text-xl font-semibold ${
                displayedClashes === 0 ? "text-emerald-700" : "text-rose-700"
              }`}
            >
              {displayedClashes}
            </span>
            <span className="text-xs text-slate-500 whitespace-nowrap">
              {displayedClashes === 0 ? "none detected" : "clashes remain"}
            </span>
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <div className="text-xs font-medium text-slate-500 whitespace-nowrap">Avg Wait Time</div>
          <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
            <span className="text-xl font-semibold text-slate-950">
              {schedule.waitAfterMin.toFixed(1)}m
            </span>
            <span className="text-xs text-slate-500 whitespace-nowrap">
              vs {schedule.waitBeforeMin.toFixed(1)}m static
            </span>
          </div>
        </div>

        <div className="col-span-2 px-3.5 py-2.5 sm:col-span-1">
          <div className="text-xs font-medium text-slate-500 whitespace-nowrap">Court Shifts</div>
          <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
            <span className="text-xl font-semibold text-slate-950">{displayedShifts}</span>
            <span className="text-xs text-slate-500 whitespace-nowrap">
              {isSandbox ? "advocate moves" : `${schedule.solveTimeMs}ms solve`}
            </span>
          </div>
        </div>
      </div>

      {showBenchmarks && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600 tabular-nums">
          <span className="font-medium text-slate-700">
            Pre-Optimization Baseline ({isSandbox ? "Static Reference" : "Docket Baseline"}):
          </span>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            <span>
              Clashes: {schedule.clashesBefore.toFixed(1)} → {displayedClashes}
            </span>
            <span>
              Shifts: {schedule.blocksBefore} → {displayedShifts} (−{blockReduction}%)
            </span>
            <span>
              Throughput: {schedule.effectiveHearingsBefore.toFixed(1)} → {displayedThroughput} (+
              {hearingGain}%)
            </span>
            <span>
              Wait: {schedule.waitBeforeMin.toFixed(1)}m → {schedule.waitAfterMin.toFixed(1)}m (−
              {waitReduction}%)
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
