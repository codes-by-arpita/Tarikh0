import { ChevronDown, ChevronUp, RefreshCw } from "lucide-react";
import { formatGateStatus, formatNextStep } from "../../lib/formatters";
import type { IntakeEvaluationResponse } from "../../types/contracts";

interface IntakeStatutoryTabProps {
  evalResult: IntakeEvaluationResponse;
  busy: boolean;
  lastVerifiedDate: string | null;
  offlineFallback: boolean;
  plaConsentLogged: boolean;
  expandedGateIds: Record<string, boolean>;
  onToggleGate: (ruleId: string) => void;
  onReloadRules: () => void;
  onOpenPlaConsent: () => void;
  onFlagForScrutiny: (ruleId: string) => void;
}

export function IntakeStatutoryTab({
  evalResult,
  busy,
  lastVerifiedDate,
  offlineFallback,
  plaConsentLogged,
  expandedGateIds,
  onToggleGate,
  onReloadRules,
  onOpenPlaConsent,
  onFlagForScrutiny,
}: IntakeStatutoryTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-slate-600">
          Rule bundle{" "}
          <span className="font-mono text-slate-800">
            {evalResult.ruleBundleHash.slice(0, 12)}...
          </span>
          {lastVerifiedDate ? ` · Verified ${lastVerifiedDate}` : ""}
          {offlineFallback ? " · Offline snapshot (not live-verified)" : ""}
        </span>
        <button
          type="button"
          disabled={busy}
          onClick={onReloadRules}
          className="inline-flex items-center gap-1.5 font-semibold text-[#0f4c5c] hover:underline disabled:opacity-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Verify Rule Bundle
        </button>
      </div>

      {busy ? (
        <p className="py-4 text-sm text-slate-500">Evaluating statutory gates...</p>
      ) : (
        <div className="divide-y divide-slate-200 border-y border-slate-200">
          {evalResult.gateResults.map((g) => {
            const expanded = Boolean(expandedGateIds[g.ruleId]);
            return (
              <div key={g.ruleId} className="py-3.5 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="font-semibold text-slate-900">{g.gateName}</div>
                    <p className="text-xs text-slate-600">{g.message}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="rounded bg-teal-50 px-2 py-0.5 text-xs font-semibold text-[#0f4c5c]">
                      {formatGateStatus(g.status)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onToggleGate(g.ruleId)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      {expanded ? (
                        <>
                          Hide
                          <ChevronUp className="h-3.5 w-3.5" />
                        </>
                      ) : (
                        <>
                          Details
                          <ChevronDown className="h-3.5 w-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div className="mt-2.5 space-y-2 border-l-2 border-slate-200 pl-3 text-xs text-slate-700">
                    <div>
                      <span className="font-semibold text-slate-900">Next step:</span>{" "}
                      {formatNextStep(g.nextStep)}
                    </div>
                    {g.citations.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-slate-900">Citations:</span>
                        {g.citations.map((cit) => (
                          <span
                            key={cit}
                            className="rounded bg-slate-100 px-2 py-0.5 text-slate-700"
                          >
                            {cit}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-4 pt-0.5">
                      {g.ruleId === "GATE_2_PLA_22E_CONSENT" && !plaConsentLogged && (
                        <button
                          type="button"
                          onClick={onOpenPlaConsent}
                          className="font-semibold text-[#0f4c5c] hover:underline"
                        >
                          Log Sec 22E Informed Consent
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onFlagForScrutiny(g.ruleId)}
                        className="font-medium text-slate-600 hover:text-slate-900 hover:underline"
                      >
                        Flag for Scrutiny Committee
                      </button>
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
