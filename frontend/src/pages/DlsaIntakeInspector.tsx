import { AlertTriangle, Download, RefreshCw, Sparkles } from "lucide-react";
import { useState } from "react";
import { AudioAnchorPlayer } from "../components/intake/AudioAnchorPlayer";
import { IntakeFormCard } from "../components/intake/IntakeFormCard";
import { NipunProxyTrace } from "../components/intake/NipunProxyTrace";
import { PlaConsentModal } from "../components/intake/PlaConsentModal";
import { StatutoryGateGrid } from "../components/intake/StatutoryGateGrid";
import { HonestyLedgerBadge } from "../components/layout/HonestyLedgerBadge";
import { StatusBanners } from "../components/layout/StatusBanners";
import { INTAKE_PRESET_FIXTURES, MOCK_INTAKE_EVAL } from "../mocks/contractMocks";
import { evaluateIntake, reloadRules, resolveApiUrl } from "../services/apiClient";
import type { IntakeEvaluationRequest, IntakeEvaluationResponse } from "../types/contracts";

export function DlsaIntakeInspector() {
  const [selectedPresetId, setSelectedPresetId] = useState<string>(INTAKE_PRESET_FIXTURES[0].id);
  const [formState, setFormState] = useState<IntakeEvaluationRequest>(
    INTAKE_PRESET_FIXTURES[0].request
  );
  const [result, setResult] = useState<IntakeEvaluationResponse>(MOCK_INTAKE_EVAL);
  const [busy, setBusy] = useState(false);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [plaModalOpen, setPlaModalOpen] = useState(false);

  async function runEvaluation(payload: IntakeEvaluationRequest) {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await evaluateIntake(payload);
      setResult(res.data);
      setOfflineFallback(res.offlineFallback);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Intake evaluation failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleReloadRules() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await reloadRules();
      setResult((prev) => ({
        ...prev,
        ttlExpired: res.data.ttlExpired,
        ruleBundleHash: res.data.bundleHash,
      }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to reload signed YAML bundle");
    } finally {
      setBusy(false);
    }
  }

  function applyPreset(presetId: string) {
    const found = INTAKE_PRESET_FIXTURES.find((p) => p.id === presetId);
    if (!found) return;
    setSelectedPresetId(found.id);
    setFormState(found.request);
    void runEvaluation(found.request);
  }

  return (
    <section className="space-y-4">
      {result.ttlExpired && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-amber-400 bg-amber-50 px-4 py-3 text-xs text-amber-950 shadow-sm">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-700" />
            <span>
              <strong>Rule Bundle TTL Expired:</strong> Statutory YAML bundle (
              <code className="font-mono">{result.ruleBundleHash.slice(0, 12)}...</code>) requires
              re-verification before issuing formal DLSA routing.
            </span>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleReloadRules}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reload Signed YAML Bundle
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            DLSA Vernacular Intake &amp; 5-Gate Rule Inspector
          </h2>
          <p className="text-xs text-slate-600">
            Fail-closed Presidio Proxy + SHA-256 Signed YAML Rules (
            <code className="font-mono text-[13px]">{result.ruleBundleHash.slice(0, 12)}...</code>)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <HonestyLedgerBadge mode={result.sourceMode} label="Presidio + YAML" />
          {!offlineFallback && result.lsmsPacketUrl && (
            <a
              href={resolveApiUrl(result.lsmsPacketUrl)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-[#0f4c5c]" />
              NALSA LSMS Packet
            </a>
          )}
        </div>
      </div>

      <StatusBanners
        offlineFallback={offlineFallback}
        offlineMessage="Gateway (:8080) unreachable — displaying offline contract mock evaluation."
        errorMessage={errorMsg}
      />

      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600">
          <Sparkles className="h-3.5 w-3.5 text-[#0f4c5c]" />
          Sample Statutory Intake Cases
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {INTAKE_PRESET_FIXTURES.map((preset) => {
            const active = selectedPresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className={
                  active
                    ? "rounded-lg border border-[#0f4c5c] bg-teal-50/60 p-2.5 text-left ring-1 ring-[#0f4c5c]"
                    : "rounded-lg border border-slate-200 bg-slate-50/50 p-2.5 text-left hover:border-slate-300 hover:bg-white"
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">{preset.label}</span>
                  <span className="rounded bg-white px-1.5 py-0.5 text-xs font-semibold text-[#0f4c5c] border border-teal-200">
                    {preset.badge}
                  </span>
                </div>
                <p className="mt-1 text-[13px] text-slate-600 line-clamp-2">{preset.description}</p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <IntakeFormCard
          formState={formState}
          busy={busy}
          onChange={setFormState}
          onOpenPlaModal={() => setPlaModalOpen(true)}
          onSubmit={() => void runEvaluation(formState)}
        />
        <div id="privacy-audit" className="lg:col-span-7 space-y-4">
          <AudioAnchorPlayer
            audioAnchors={result.audioAnchors}
            glyphWarnings={result.glyphWarnings}
          />
          <NipunProxyTrace originalText={formState.text} result={result} />
        </div>
      </div>

      <StatutoryGateGrid gateResults={result.gateResults} />

      <PlaConsentModal
        open={plaModalOpen}
        onClose={() => setPlaModalOpen(false)}
        onConfirmConsent={() => {
          const updated = { ...formState, plaConsentLogged: true };
          setFormState(updated);
          void runEvaluation(updated);
        }}
      />
    </section>
  );
}
