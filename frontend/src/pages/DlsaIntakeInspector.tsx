import { useState } from "react";
import { HonestyLedgerBadge } from "../components/HonestyLedgerBadge";
import { MOCK_INTAKE_EVAL } from "../mocks/contractMocks";
import { evaluateIntake } from "../services/apiClient";
import type { IntakeEvaluationResponse } from "../types/contracts";

export function DlsaIntakeInspector() {
  const [result, setResult] = useState<IntakeEvaluationResponse>(MOCK_INTAKE_EVAL);
  const [notes, setNotes] = useState("POCSO survivor from Mouza Gopalpur near Kendrapara High School");
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function runSampleTriage() {
    setErrorMsg(null);
    try {
      const res = await evaluateIntake({
        channel: "FRONT_OFFICE",
        language: "or",
        text: notes,
        age: 64,
        annualIncome: 450000,
        offenceFlags: ["POCSO"],
      });
      setResult(res.data);
      setOfflineFallback(res.offlineFallback);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Intake evaluation failed");
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">DLSA Intake &amp; 5-Gate Rule Inspector</h2>
          <p className="text-sm text-slate-600">
            Fail-closed Presidio proxy + Signed YAML Rules (
            <code className="font-mono text-xs">{result.ruleBundleHash.slice(0, 12)}...</code>)
          </p>
        </div>
        <HonestyLedgerBadge mode={result.sourceMode} />
      </div>

      {offlineFallback && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900">
          Gateway (:8080) unreachable — displaying offline contract mock snapshot.
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-medium text-rose-900">
          {errorMsg}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <label className="block text-sm font-medium text-slate-700" htmlFor="intake-text">
          Intake Narrative (Odia / English)
        </label>
        <textarea
          id="intake-text"
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full rounded-lg border border-slate-300 p-2.5 text-sm"
        />
        <button
          type="button"
          onClick={runSampleTriage}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          Run Nipun-Safe Redaction &amp; 5-Gate Check
        </button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-slate-900">Live Proxy Egress Trace</h3>
            <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">
              {result.egressBytes} bytes outbound {result.egressBlocked ? "(BLOCKED)" : ""}
            </span>
          </div>
          <p className="text-xs text-slate-600">
            Sealed-Cover Mode: {result.sealedCover ? "ACTIVE" : "OFF"} · Entities Masked: {result.entitiesMaskedCount}
          </p>
          <p className="rounded bg-slate-50 p-2 font-mono text-xs text-slate-800">{result.redactedSummary}</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
          <h3 className="font-semibold text-slate-900">Deterministic Statutory Gates</h3>
          {result.gateResults.map((g) => (
            <div key={g.ruleId} className="rounded-lg border border-slate-200 p-2.5 text-xs">
              <div className="font-semibold text-slate-900">
                {g.gateName} ({g.ruleId}) — {g.status}
              </div>
              <p className="mt-1 text-slate-600">{g.message}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
