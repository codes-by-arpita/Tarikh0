import { History, Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import type { LegalAidApplication } from "../../mocks/intakeMocks";
import type { IntakeEvaluationResponse } from "../../types/contracts";

export interface PrivacyAuditEvent {
  id: string;
  applicationId: string;
  timestamp: string;
  action?: string;
  sealedCover: boolean;
  egressBytes: number;
  egressBlocked: boolean;
  entitiesMaskedCount: number;
  sourceMode: IntakeEvaluationResponse["sourceMode"];
}

interface PrivacyAuditTabProps {
  application: LegalAidApplication;
  evalResult: IntakeEvaluationResponse;
  auditLog: PrivacyAuditEvent[];
}

export function PrivacyAuditTab({
  application,
  evalResult,
  auditLog,
}: PrivacyAuditTabProps) {
  return (
    <div className="space-y-4">
      {/* Nipun-Safe Status & Egress Metrics */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {evalResult.sealedCover ? (
              <ShieldAlert className="h-4 w-4 text-rose-600" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-emerald-700" />
            )}
            <h3 className="text-sm font-bold text-slate-950">
              Nipun-Safe Privacy Audit — {application.id}
            </h3>
          </div>

          <span
            className={
              evalResult.egressBlocked
                ? "rounded border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-bold uppercase text-rose-800"
                : "rounded border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold uppercase text-emerald-800"
            }
          >
            {evalResult.egressBlocked
              ? "External Processing BLOCKED (Local Only)"
              : "External Processing Permitted"}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="text-xs font-semibold uppercase text-slate-500">
              Sealed-Cover Mode
            </div>
            <div className="mt-0.5 flex items-center gap-1 font-bold text-slate-950">
              {evalResult.sealedCover && <Lock className="h-3.5 w-3.5 text-rose-600" />}
              {evalResult.sealedCover ? "ACTIVE" : "STANDARD"}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="text-xs font-semibold uppercase text-slate-500">
              External Data Transfer
            </div>
            <div className="mt-0.5 font-mono font-bold text-emerald-700 tabular-nums">
              {evalResult.egressBytes} bytes
            </div>
          </div>

          <div className="col-span-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:col-span-1">
            <div className="text-xs font-semibold uppercase text-slate-500">
              Identifiers Masked
            </div>
            <div className="mt-0.5 font-mono font-bold text-[#0f4c5c] tabular-nums">
              {evalResult.entitiesMaskedCount} entities
            </div>
          </div>
        </div>
      </div>

      {/* Secure Redaction Preview (never exposes confidential unmasked text when sealedCover is active) */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
          Secure Redaction Preview
        </h4>

        <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-3 text-xs">
          <div className="text-xs font-bold uppercase tracking-wider text-[#0f4c5c]">
            Redacted Summary Returned by Privacy Proxy
          </div>
          <p className="mt-1.5 font-mono text-slate-900 leading-relaxed">
            {evalResult.redactedSummary || "No redacted summary available."}
          </p>
        </div>

        {evalResult.maskedEntities.length === 0 ? (
          <p className="text-xs text-slate-500">
            No direct or indirect identifiers were flagged for masking in this evaluation.
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {evalResult.maskedEntities.map((ent, idx) => (
              <span
                key={`${ent.entityType}-${idx}`}
                className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-800"
              >
                {ent.entityType} → <strong>{ent.replacementToken}</strong>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Chronological Privacy Audit Log */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-[#0f4c5c]" />
          <h4 className="text-sm font-semibold text-slate-900">
            Chronological Privacy Audit Log
          </h4>
        </div>

        {auditLog.length === 0 ? (
          <p className="py-3 text-xs text-slate-500">
            No privacy audit events recorded in this session yet.
          </p>
        ) : (
          <div className="max-h-52 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
            {auditLog.map((ev) => (
              <div
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-mono font-semibold text-slate-900">
                    {ev.applicationId}
                  </span>{" "}
                  {ev.action ? `· ${ev.action} ` : ""}
                  · {ev.entitiesMaskedCount} masked ·{" "}
                  <span className="font-mono">{ev.egressBytes}B</span>{" "}
                  {ev.egressBlocked ? "(Blocked)" : "(Permitted)"}
                </div>
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {new Date(ev.timestamp).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
