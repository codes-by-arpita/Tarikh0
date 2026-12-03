import { Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import type { IntakeEvaluationResponse } from "../../types/contracts";

interface NipunProxyTraceProps {
  originalText: string;
  result: IntakeEvaluationResponse;
}

export function NipunProxyTrace({ originalText, result }: NipunProxyTraceProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {result.sealedCover ? (
            <ShieldAlert className="h-4 w-4 text-rose-600" />
          ) : (
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
          )}
          <h3 className="text-sm font-semibold text-slate-900">
            Nipun-Safe Privacy Proxy Trace
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {result.sealedCover && (
            <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-800">
              <Lock className="h-3 w-3" />
              SEALED COVER MODE ACTIVE
            </span>
          )}
          <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-800 tabular-nums">
            External Cloud Egress: {result.egressBytes} bytes{" "}
            {result.egressBlocked ? "(BLOCKED)" : ""}
          </span>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Raw Front-Office Input (Local Memory Only)
          </div>
          <p className="mt-1.5 text-xs text-slate-700 leading-relaxed">{originalText}</p>
        </div>

        <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-3">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#0f4c5c]">
            Locally Scrubbed Summary ({result.entitiesMaskedCount} entities masked)
          </div>
          <p className="mt-1.5 font-mono text-xs text-slate-900 leading-relaxed">
            {result.redactedSummary}
          </p>
        </div>
      </div>

      {result.maskedEntities.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {result.maskedEntities.map((ent, idx) => (
            <span
              key={`${ent.entityType}-${idx}`}
              className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-700"
            >
              {ent.entityType} → <strong>{ent.replacementToken}</strong>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
