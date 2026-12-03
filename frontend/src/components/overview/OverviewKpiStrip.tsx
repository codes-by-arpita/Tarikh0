interface OverviewKpiStripProps {
  totalCases: number;
  readyCount: number;
  unreadyCount: number;
  urgentCount: number;
  vcCount: number;
  clashesAfter: number;
  clashesBefore: number;
}

export function OverviewKpiStrip({
  totalCases,
  readyCount,
  unreadyCount,
  urgentCount,
  vcCount,
  clashesAfter,
  clashesBefore,
}: OverviewKpiStripProps) {
  const readyPct = totalCases > 0 ? Math.round((readyCount / totalCases) * 100) : 0;

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <div className="rounded-lg border border-slate-200 bg-white p-3.5">
        <div className="text-[11px] font-medium text-slate-500">Total Listed Cases</div>
        <div className="mt-1 text-2xl font-bold text-slate-950 tabular-nums">{totalCases}</div>
        <div className="mt-0.5 text-[11px] text-slate-500">In selected scope</div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-3.5">
        <div className="text-[11px] font-medium text-slate-500">Ready for Hearing</div>
        <div className="mt-1 flex items-baseline gap-2 tabular-nums">
          <span className="text-2xl font-bold text-emerald-700">{readyCount}</span>
          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
            {readyPct}%
          </span>
        </div>
        <div className="mt-0.5 text-[11px] text-slate-500">Passed Readiness Gate</div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-3.5">
        <div className="text-[11px] font-medium text-slate-500">Unready / Held Back</div>
        <div className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">{unreadyCount}</div>
        <div className="mt-0.5 text-[11px] text-slate-500">Summons / Sec 35 / Defects</div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-3.5">
        <div className="text-[11px] font-medium text-slate-500">Urgent Matters (Tier 1)</div>
        <div className="mt-1 flex items-baseline gap-2 tabular-nums">
          <span className="text-2xl font-bold text-rose-700">{urgentCount}</span>
          <span className="text-[11px] text-slate-500">{vcCount} Jail-VC</span>
        </div>
        <div className="mt-0.5 text-[11px] text-slate-500">Custody &amp; bail priority</div>
      </div>

      <div className="col-span-2 rounded-lg border border-slate-200 bg-white p-3.5 lg:col-span-1">
        <div className="text-[11px] font-medium text-slate-500">Advocate Conflicts</div>
        <div className="mt-1 flex items-baseline gap-2 tabular-nums">
          <span className="text-2xl font-bold text-[#0f4c5c]">{clashesAfter.toFixed(1)}</span>
          <span className="text-[11px] text-slate-400 line-through">{clashesBefore.toFixed(1)}</span>
        </div>
        <div className="mt-0.5 text-[11px] text-slate-500">Post-MILP cross-court clashes</div>
      </div>
    </div>
  );
}
