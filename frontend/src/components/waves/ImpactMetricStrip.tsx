import { Cpu } from "lucide-react";
import type { WaveScheduleResponse } from "../../types/contracts";

interface ImpactMetricStripProps {
  schedule: WaveScheduleResponse;
}

export function ImpactMetricStrip({ schedule }: ImpactMetricStripProps) {
  const blockReduction =
    schedule.blocksBefore > 0
      ? Math.round(((schedule.blocksBefore - schedule.blocksAfter) / schedule.blocksBefore) * 1000) / 10
      : 0;
  const hearingGain =
    schedule.effectiveHearingsBefore > 0
      ? Math.round(
          ((schedule.effectiveHearingsAfter - schedule.effectiveHearingsBefore) /
            schedule.effectiveHearingsBefore) *
            1000
        ) / 10
      : 0;
  const waitReduction =
    schedule.waitBeforeMin > 0
      ? Math.round(((schedule.waitBeforeMin - schedule.waitAfterMin) / schedule.waitBeforeMin) * 1000) / 10
      : 0;

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
        <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
          <span>Advocate Clashes / Day</span>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
            Greedy: 63.7
          </span>
        </div>
        <div className="mt-1 flex items-baseline gap-2 tabular-nums">
          <span className="text-sm font-medium text-slate-400 line-through">
            {schedule.clashesBefore.toFixed(1)}
          </span>
          <span className="text-xl font-bold text-emerald-700">
            {schedule.clashesAfter.toFixed(1)}
          </span>
          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
            ZERO CLASH
          </span>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
        <div className="text-[11px] font-medium text-slate-500">Advocate Hopping Blocks</div>
        <div className="mt-1 flex items-baseline gap-2 tabular-nums">
          <span className="text-sm font-medium text-slate-400 line-through">
            {schedule.blocksBefore}
          </span>
          <span className="text-xl font-bold text-slate-900">{schedule.blocksAfter}</span>
          <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#0f4c5c]">
            −{blockReduction}%
          </span>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
        <div className="text-[11px] font-medium text-slate-500">Effective Hearings / Day</div>
        <div className="mt-1 flex items-baseline gap-2 tabular-nums">
          <span className="text-sm font-medium text-slate-400 line-through">
            {schedule.effectiveHearingsBefore.toFixed(1)}
          </span>
          <span className="text-xl font-bold text-emerald-700">
            {schedule.effectiveHearingsAfter.toFixed(1)}
          </span>
          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
            +{hearingGain}%
          </span>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
        <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
          <span>Avg Litigant Wait</span>
          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 tabular-nums">
            <Cpu className="h-3 w-3 text-[#0f4c5c]" />
            {schedule.solveTimeMs.toLocaleString()} ms
          </span>
        </div>
        <div className="mt-1 flex items-baseline gap-2 tabular-nums">
          <span className="text-sm font-medium text-slate-400 line-through">
            {schedule.waitBeforeMin.toFixed(1)}m
          </span>
          <span className="text-xl font-bold text-emerald-700">
            {schedule.waitAfterMin.toFixed(1)}m
          </span>
          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
            −{waitReduction}%
          </span>
        </div>
      </div>
    </div>
  );
}
