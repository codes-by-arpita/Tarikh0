import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  RefreshCw,
  Scale,
} from "lucide-react";
import { useState } from "react";
import type { LegalAidApplication } from "../../mocks/intakeMocks";
import type { IntakeEvaluationResponse } from "../../types/contracts";

interface StatutoryRuleInspectorTabProps {
  application: LegalAidApplication;
  evalResult: IntakeEvaluationResponse;
  busy: boolean;
  lastVerifiedDate: string | null;
  onReloadRules: () => void;
  onOpenPlaConsent: () => void;
  onFlagForScrutiny: (ruleId: string) => void;
}

export function StatutoryRuleInspectorTab({
  application,
  evalResult,
  busy,
  lastVerifiedDate,
  onReloadRules,
  onOpenPlaConsent,
  onFlagForScrutiny,
}: StatutoryRuleInspectorTabProps) {
  const [expandedRuleIds, setExpandedRuleIds] = useState<Set<string>>(() => new Set());
  const [reviewedRuleIds, setReviewedRuleIds] = useState<Set<string>>(() => new Set());

  function toggleExpand(ruleId: string) {
    setExpandedRuleIds((prev) => {
      const next = new Set(prev);
      if (next.has(ruleId)) next.delete(ruleId);
      else next.add(ruleId);
      return next;
    });
  }

  function toggleReviewed(ruleId: string) {
    setReviewedRuleIds((prev) => {
      const next = new Set(prev);
      if (next.has(ruleId)) next.delete(ruleId);
      else next.add(ruleId);
      return next;
    });
  }

  return (
    <div className="space-y-4">
      {/* Rule Bundle Metadata & Expired Rule Warning */}
      {evalResult.ttlExpired && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-amber-400 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
            <span>
              <strong>Expired Rule Bundle:</strong> Statutory YAML bundle TTL has expired. Reload
              the signed bundle before relying on gate outputs.
            </span>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onReloadRules}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reload Signed YAML Bundle
          </button>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-[#0f4c5c]" />
            <h3 className="text-sm font-bold text-slate-950">
              5-Gate Statutory Rule Inspector — {application.id}
            </h3>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onReloadRules}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className="h-3 w-3" />
            Verify Rule Bundle
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
          <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
            <div className="text-[10px] font-semibold uppercase text-slate-500">Rule Hash</div>
            <div className="mt-0.5 font-mono text-[11px] font-semibold text-slate-900">
              {evalResult.ruleBundleHash.slice(0, 12)}...
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
            <div className="text-[10px] font-semibold uppercase text-slate-500">
              Bundle Freshness
            </div>
            <div
              className={
                evalResult.ttlExpired
                  ? "mt-0.5 font-semibold text-amber-800"
                  : "mt-0.5 font-semibold text-emerald-700"
              }
            >
              {evalResult.ttlExpired ? "EXPIRED" : "VALID (Signed)"}
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
            <div className="text-[10px] font-semibold uppercase text-slate-500">
              Verified Date
            </div>
            <div className="mt-0.5 font-mono text-[11px] font-semibold text-slate-900">
              {lastVerifiedDate ?? "Session Active"}
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
            <div className="text-[10px] font-semibold uppercase text-slate-500">
              Custody Deadline
            </div>
            <div className="mt-0.5 flex items-center gap-1 font-semibold text-slate-900">
              <Clock className="h-3 w-3 text-[#0f4c5c]" />
              {application.request.inCustody
                ? `Active (FIR ${application.request.firDate ?? "N/A"})`
                : "Not in Custody"}
            </div>
          </div>
        </div>
      </div>

      {/* 5 Deterministic Gate Cards */}
      {busy ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
          Evaluating statutory gates against backend rule engine...
        </div>
      ) : evalResult.gateResults.length === 0 ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center text-xs text-amber-900">
          Evaluation incomplete: no statutory gate verdicts returned for this application.
        </div>
      ) : (
        <div className="space-y-2.5">
          {evalResult.gateResults.map((gate) => {
            const expanded = expandedRuleIds.has(gate.ruleId);
            const reviewed = reviewedRuleIds.has(gate.ruleId);
            const isPlaGate = gate.ruleId.includes("PLA");

            return (
              <div
                key={gate.ruleId}
                className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-950">{gate.gateName}</span>
                      <span className="rounded border border-teal-200 bg-teal-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#0f4c5c]">
                        {gate.status}
                      </span>
                      {reviewed && (
                        <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" /> Officer Reviewed
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-slate-700">{gate.message}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleExpand(gate.ruleId)}
                    className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                  >
                    {expanded ? "Hide Details" : "Inspect Rule"}
                    {expanded ? (
                      <ChevronUp className="h-3 w-3" />
                    ) : (
                      <ChevronDown className="h-3 w-3" />
                    )}
                  </button>
                </div>

                {expanded && (
                  <div className="space-y-2.5 border-t border-slate-100 pt-2.5">
                    <div className="text-[11px] text-slate-600">
                      <strong>Rule ID:</strong>{" "}
                      <span className="font-mono text-slate-800">{gate.ruleId}</span>
                    </div>
                    <div className="text-[11px] text-[#0f4c5c] font-medium">
                      <strong>Required Human Action:</strong> {gate.nextStep}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {gate.citations.map((cit) => (
                        <span
                          key={cit}
                          className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-700"
                        >
                          {cit}
                        </span>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => toggleReviewed(gate.ruleId)}
                        className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100"
                      >
                        {reviewed ? "Undo Human Review" : "Mark Gate Reviewed"}
                      </button>

                      <button
                        type="button"
                        onClick={() => onFlagForScrutiny(gate.ruleId)}
                        className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                      >
                        Refer to Scrutiny Committee
                      </button>

                      {isPlaGate && (
                        <button
                          type="button"
                          onClick={onOpenPlaConsent}
                          className="rounded-lg bg-[#0f4c5c] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#0a3642]"
                        >
                          Open PLA Sec 22E Consent
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
