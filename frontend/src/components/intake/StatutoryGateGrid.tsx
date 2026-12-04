import { formatGateStatus, formatNextStep } from "../../lib/formatters";
import type { IntakeEvaluationResponse } from "../../types/contracts";

interface StatutoryGateGridProps {
  gateResults: IntakeEvaluationResponse["gateResults"];
}

export function StatutoryGateGrid({ gateResults }: StatutoryGateGridProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
      <h3 className="text-sm font-semibold text-slate-900">
        5 Deterministic Statutory Gate Verdicts
      </h3>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {gateResults.map((g) => (
          <div
            key={g.ruleId}
            className="flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/50 p-3 text-xs"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold text-slate-900">{g.gateName}</span>
                <span className="shrink-0 rounded bg-teal-50 px-1.5 py-0.5 text-xs font-bold text-[#0f4c5c] border border-teal-200">
                  {formatGateStatus(g.status)}
                </span>
              </div>
              <p className="mt-1.5 text-slate-700 leading-relaxed">{g.message}</p>
              <p className="mt-1.5 text-[13px] font-medium text-[#0f4c5c]">
                Next: {formatNextStep(g.nextStep)}
              </p>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1 border-t border-slate-200 pt-2">
              {g.citations.map((cit) => (
                <span
                  key={cit}
                  className="rounded bg-white px-1.5 py-0.5 text-xs font-medium text-slate-600 border border-slate-200"
                >
                  {cit}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
