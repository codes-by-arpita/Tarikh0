interface OverviewKpiStripProps {
  totalCases: number;
  readyCount: number;
  unreadyCount: number;
  urgentCount: number;
  clashesAfter: number;
}

export function OverviewKpiStrip({
  totalCases,
  readyCount,
  unreadyCount,
  urgentCount,
  clashesAfter,
}: OverviewKpiStripProps) {
  return (
    <div className="grid grid-cols-2 gap-6 border-y border-slate-200 py-5 sm:grid-cols-3 lg:grid-cols-5">
      <div>
        <div className="text-3xl font-semibold tracking-tight text-slate-950 tabular-nums">
          {totalCases}
        </div>
        <div className="mt-1 text-sm text-slate-600">Total cases</div>
      </div>

      <div>
        <div className="text-3xl font-semibold tracking-tight text-emerald-700 tabular-nums">
          {readyCount}
        </div>
        <div className="mt-1 text-sm text-slate-600">Ready</div>
      </div>

      <div>
        <div className="text-3xl font-semibold tracking-tight text-amber-700 tabular-nums">
          {unreadyCount}
        </div>
        <div className="mt-1 text-sm text-slate-600">Held back</div>
      </div>

      <div>
        <div className="text-3xl font-semibold tracking-tight text-rose-700 tabular-nums">
          {urgentCount}
        </div>
        <div className="mt-1 text-sm text-slate-600">Urgent</div>
      </div>

      <div>
        <div className="text-3xl font-semibold tracking-tight text-slate-950 tabular-nums">
          {Number.isInteger(clashesAfter) ? clashesAfter : clashesAfter.toFixed(1)}
        </div>
        <div className="mt-1 text-sm text-slate-600">Conflicts</div>
      </div>
    </div>
  );
}
