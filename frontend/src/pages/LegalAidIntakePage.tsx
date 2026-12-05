import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileText,
  Lock,
  Play,
  Save,
  ShieldCheck,
  UserCheck,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { AudioAnchorPlayer } from "../components/intake/AudioAnchorPlayer";
import { IntakeQueueSidebar } from "../components/intake/IntakeQueueSidebar";
import { IntakeStatutoryTab } from "../components/intake/IntakeStatutoryTab";
import { PlaConsentModal } from "../components/intake/PlaConsentModal";
import {
  PrivacyAuditTab,
  type PrivacyAuditEvent,
} from "../components/intake/PrivacyAuditTab";
import { HonestyLedgerBadge } from "../components/layout/HonestyLedgerBadge";
import { StatusBanners } from "../components/layout/StatusBanners";
import { formatChannel } from "../lib/formatters";
import {
  LEGAL_AID_APPLICATIONS,
  MOCK_INTAKE_EVAL,
  type LegalAidApplication,
} from "../mocks/contractMocks";
import { evaluateIntake, reloadRules, resolveApiUrl } from "../services/apiClient";
import type { IntakeEvaluationResponse, SourceMode } from "../types/contracts";

type DetailTab = "details" | "voice" | "statutory" | "privacy";

const LANG_LABEL: Record<"or" | "sat" | "en", string> = {
  or: "ଓଡ଼ିଆ · Odia",
  sat: "ᱥᱟᱱᱛᱟᱲᱤ · Santali",
  en: "English",
};

export function LegalAidIntakePage() {
  const [applications, setApplications] = useState<LegalAidApplication[]>(LEGAL_AID_APPLICATIONS);
  const [selectedId, setSelectedId] = useState<string>(LEGAL_AID_APPLICATIONS[0].id);

  const [searchQuery, setSearchQuery] = useState("");
  const [langFilter, setLangFilter] = useState("ALL");
  const [channelFilter, setChannelFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const [detailTab, setDetailTab] = useState<DetailTab>("details");
  const [plaModalOpen, setPlaModalOpen] = useState(false);
  const [showUnredacted, setShowUnredacted] = useState(false);
  const [pendingUnlockAuth, setPendingUnlockAuth] = useState(false);
  const [expandedGateIds, setExpandedGateIds] = useState<Record<string, boolean>>({});
  const [lastVerifiedDate, setLastVerifiedDate] = useState<string | null>(null);
  const [privacyAuditLog, setPrivacyAuditLog] = useState<PrivacyAuditEvent[]>([]);
  const [evalResult, setEvalResult] = useState<IntakeEvaluationResponse>(MOCK_INTAKE_EVAL);
  const [busy, setBusy] = useState(false);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedApp = useMemo(
    () => applications.find((a) => a.id === selectedId) ?? applications[0],
    [applications, selectedId]
  );

  const [draftText, setDraftText] = useState(selectedApp.request.text);
  const [draftAge, setDraftAge] = useState<number | undefined>(selectedApp.request.age);
  const [draftIncome, setDraftIncome] = useState<number | undefined>(
    selectedApp.request.annualIncome
  );
  const [draftCustody, setDraftCustody] = useState<boolean>(
    Boolean(selectedApp.request.inCustody)
  );

  useEffect(() => {
    setDraftText(selectedApp.request.text);
    setDraftAge(selectedApp.request.age);
    setDraftIncome(selectedApp.request.annualIncome);
    setDraftCustody(Boolean(selectedApp.request.inCustody));
    setShowUnredacted(false);
    setPendingUnlockAuth(false);
    setExpandedGateIds({});
    setSuccessMsg(null);
    setErrorMsg(null);

    let cancelled = false;
    setBusy(true);
    void evaluateIntake(selectedApp.request)
      .then((res) => {
        if (cancelled) return;
        setEvalResult(res.data);
        setOfflineFallback(res.offlineFallback);
        setPrivacyAuditLog((prev) => [
          {
            id: crypto.randomUUID(),
            applicationId: selectedApp.id,
            timestamp: new Date().toISOString(),
            action: res.offlineFallback ? "Offline snapshot evaluated" : "Live engine evaluated",
            sealedCover: res.data.sealedCover,
            egressBytes: res.data.egressBytes,
            egressBlocked: res.data.egressBlocked,
            entitiesMaskedCount: res.data.entitiesMaskedCount,
            sourceMode: res.offlineFallback ? "SANDBOX_ADAPTER_v2026.12" : res.data.sourceMode,
          },
          ...prev,
        ].slice(0, 20));
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(err instanceof Error ? err.message : "Failed to evaluate legal aid intake");
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedApp.id]);

  async function handleReloadRules() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await reloadRules();
      setLastVerifiedDate(res.data.lastVerified);
      setEvalResult((prev) => ({
        ...prev,
        ttlExpired: res.data.ttlExpired,
        ruleBundleHash: res.data.bundleHash,
      }));
      setSuccessMsg(
        res.offlineFallback
          ? `Offline snapshot rule bundle (${res.data.bundleHash.slice(0, 12)}...) — gateway unreachable.`
          : `Signed YAML rule bundle verified (${res.data.bundleHash.slice(0, 12)}...).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to reload signed YAML bundle");
    } finally {
      setBusy(false);
    }
  }

  const metrics = useMemo(() => {
    let newCount = 0;
    let pendingCount = 0;
    let verifiedCount = 0;
    let urgentCustodyCount = 0;
    for (const app of applications) {
      if (app.status === "NEW") newCount++;
      if (app.status === "PENDING_VERIFICATION") pendingCount++;
      if (app.status === "VERIFIED" || app.status === "REFERRED_TO_COUNSEL") verifiedCount++;
      if (app.priority === "URGENT_CUSTODY") urgentCustodyCount++;
    }
    return { newCount, pendingCount, verifiedCount, urgentCustodyCount };
  }, [applications]);

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return applications.filter((a) => {
      const qMatch =
        !q ||
        a.id.toLowerCase().includes(q) ||
        a.applicantName.toLowerCase().includes(q) ||
        a.district.toLowerCase().includes(q);
      const lMatch = langFilter === "ALL" || a.language === langFilter;
      const cMatch = channelFilter === "ALL" || a.channel === channelFilter;
      const pMatch = priorityFilter === "ALL" || a.priority === priorityFilter;
      const sMatch = statusFilter === "ALL" || a.status === statusFilter;
      return qMatch && lMatch && cMatch && pMatch && sMatch;
    });
  }, [applications, searchQuery, langFilter, channelFilter, priorityFilter, statusFilter]);

  async function handleSaveCorrections() {
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    const updatedReq = {
      ...selectedApp.request,
      text: draftText,
      age: draftAge,
      annualIncome: draftIncome,
      inCustody: draftCustody,
    };
    setApplications((prev) =>
      prev.map((a) => (a.id === selectedApp.id ? { ...a, request: updatedReq } : a))
    );
    try {
      const res = await evaluateIntake(updatedReq);
      setEvalResult(res.data);
      setOfflineFallback(res.offlineFallback);
      setShowUnredacted(false);
      setPendingUnlockAuth(false);
      setSuccessMsg(
        res.offlineFallback
          ? `Corrections saved locally for ${selectedApp.id} (gateway offline — live re-evaluation pending).`
          : `Saved corrections for ${selectedApp.id} and re-evaluated via live engine.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save & re-evaluate");
    } finally {
      setBusy(false);
    }
  }

  function updateApplicationStatus(
    status: LegalAidApplication["status"],
    humanVerified: boolean,
    message: string
  ) {
    setApplications((prev) =>
      prev.map((a) => (a.id === selectedApp.id ? { ...a, status, humanVerified } : a))
    );
    setSuccessMsg(
      offlineFallback ? `${message} (recorded locally — gateway offline)` : message
    );
  }

  function toggleGateExpanded(ruleId: string) {
    setExpandedGateIds((prev) => ({ ...prev, [ruleId]: !prev[ruleId] }));
  }

  function authorizeUnredactedView() {
    setShowUnredacted(true);
    setPendingUnlockAuth(false);
    setPrivacyAuditLog((prev) => [
      {
        id: crypto.randomUUID(),
        applicationId: selectedApp.id,
        timestamp: new Date().toISOString(),
        action: "Unredacted local view authorized",
        sealedCover: true,
        egressBytes: 0,
        egressBlocked: true,
        entitiesMaskedCount: evalResult.entitiesMaskedCount,
        sourceMode: offlineFallback ? "SANDBOX_ADAPTER_v2026.12" : evalResult.sourceMode,
      },
      ...prev,
    ].slice(0, 20));
  }

  const isSealedCover = Boolean(selectedApp.sealedCover || evalResult.sealedCover);
  const effectiveSourceMode: SourceMode = offlineFallback
    ? "SANDBOX_ADAPTER_v2026.12"
    : evalResult.sourceMode;

  return (
    <section className="space-y-5">
      {/* Clean Editorial Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-950">
              DLSA Legal Aid Intake
            </h2>
            <HonestyLedgerBadge mode={effectiveSourceMode} label="Presidio + YAML" />
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Review rural citizen applications, verify audio &amp; privacy redactions, and route to
            duty counsel.
          </p>
        </div>
      </div>

      <StatusBanners
        offlineFallback={offlineFallback}
        offlineMessage="Gateway (:8080) unreachable — displaying offline intake evaluation snapshot."
        successMessage={successMsg}
        errorMessage={errorMsg}
      />

      {/* Summary Metrics (Single Horizontal Strip) */}
      <div className="grid grid-cols-2 divide-y divide-slate-200 border-y border-slate-200 py-3 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="px-3 py-1 first:pl-0">
          <div className="text-[13px] font-medium text-slate-500">New Applications</div>
          <div className="mt-0.5 text-2xl font-bold text-amber-700 tabular-nums">
            {metrics.newCount}
          </div>
        </div>
        <div className="px-3 py-1 sm:px-5">
          <div className="text-[13px] font-medium text-slate-500">Pending Verification</div>
          <div className="mt-0.5 text-2xl font-bold text-slate-900 tabular-nums">
            {metrics.pendingCount}
          </div>
        </div>
        <div className="px-3 py-1 sm:px-5">
          <div className="text-[13px] font-medium text-slate-500">Verified / Referred</div>
          <div className="mt-0.5 text-2xl font-bold text-emerald-700 tabular-nums">
            {metrics.verifiedCount}
          </div>
        </div>
        <div className="px-3 py-1 sm:px-5">
          <div className="text-[13px] font-medium text-slate-500">Urgent Custody Matters</div>
          <div className="mt-0.5 text-2xl font-bold text-rose-700 tabular-nums">
            {metrics.urgentCustodyCount}
          </div>
        </div>
      </div>

      {/* Split-Panel Layout: Queue (Left) + Detailed Review (Right) */}
      <div className="grid gap-6 lg:grid-cols-12">
        <IntakeQueueSidebar
          applications={filteredApps}
          selectedId={selectedApp.id}
          searchQuery={searchQuery}
          statusFilter={statusFilter}
          langFilter={langFilter}
          channelFilter={channelFilter}
          priorityFilter={priorityFilter}
          langLabels={LANG_LABEL}
          onSelect={setSelectedId}
          onSearchChange={setSearchQuery}
          onStatusChange={setStatusFilter}
          onLangChange={setLangFilter}
          onChannelChange={setChannelFilter}
          onPriorityChange={setPriorityFilter}
        />

        {/* Right Panel: Focused Master-Detail Workstation */}
        <div className="lg:col-span-8">
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
            {/* Simplified Selected Application Header */}
            <div className="px-6 pt-5 pb-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-xl font-semibold tracking-tight text-slate-950">
                    {selectedApp.applicantName}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-600">
                    <span className="font-mono text-slate-800">{selectedApp.id}</span> ·{" "}
                    {selectedApp.district} · {LANG_LABEL[selectedApp.language]} ·{" "}
                    {formatChannel(selectedApp.channel)} · {selectedApp.submittedAt}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {selectedApp.humanVerified ? (
                    <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Human-Verified
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-medium text-amber-800">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Needs Officer Verification
                    </span>
                  )}

                  {isSealedCover && (
                    <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-2 py-0.5 font-semibold text-rose-800">
                      <Lock className="h-3 w-3" />
                      Sealed Cover ({evalResult.egressBytes}B Egress)
                    </span>
                  )}
                </div>
              </div>

              {/* Contextual Workstation Tabs */}
              <div
                className="flex flex-wrap items-center gap-6 border-b border-slate-200 pt-1"
                role="tablist"
                aria-label="Application review sections"
              >
                {(
                  [
                    { id: "details", label: "Applicant Details" },
                    { id: "voice", label: "Voice Verification" },
                    { id: "statutory", label: "Statutory Review" },
                    { id: "privacy", label: "Privacy" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={detailTab === t.id}
                    onClick={() => setDetailTab(t.id)}
                    className={
                      detailTab === t.id
                        ? "border-b-2 border-[#0f4c5c] pb-2.5 text-sm font-semibold text-[#0f4c5c]"
                        : "border-b-2 border-transparent pb-2.5 text-sm font-medium text-slate-600 hover:text-slate-900"
                    }
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Active Tab Body */}
            <div className="px-6 py-5">
              {detailTab === "details" && (
                <div className="space-y-5">
                  {/* Extracted Fields with Direct Audio Anchor Association */}
                  <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-3">
                    <div>
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <label className="font-medium text-slate-700" htmlFor="la-age">
                          Extracted Age
                        </label>
                        {selectedApp.hasAudioRecording && evalResult.audioAnchors[0] && (
                          <button
                            type="button"
                            onClick={() => setDetailTab("voice")}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#0f4c5c] hover:underline"
                          >
                            <Play className="h-3 w-3" />
                            {evalResult.audioAnchors[0].startSec}s–{evalResult.audioAnchors[0].endSec}s
                          </button>
                        )}
                      </div>
                      <input
                        id="la-age"
                        type="number"
                        value={draftAge ?? ""}
                        onChange={(e) => {
                        const raw = e.target.value;
                        const num = raw === "" ? undefined : Number(raw);
                        setDraftAge(num !== undefined && !Number.isNaN(num) ? num : undefined);
                      }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-[#0f4c5c] focus:outline-none"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <label className="font-medium text-slate-700" htmlFor="la-income">
                          Annual Income (₹)
                        </label>
                        {selectedApp.hasAudioRecording &&
                          (evalResult.audioAnchors[1] ?? evalResult.audioAnchors[0]) && (
                            <button
                              type="button"
                              onClick={() => setDetailTab("voice")}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#0f4c5c] hover:underline"
                            >
                              <Play className="h-3 w-3" />
                              {(evalResult.audioAnchors[1] ?? evalResult.audioAnchors[0]).startSec}s–
                              {(evalResult.audioAnchors[1] ?? evalResult.audioAnchors[0]).endSec}s
                            </button>
                          )}
                      </div>
                      <input
                        id="la-income"
                        type="number"
                        value={draftIncome ?? ""}
                        onChange={(e) => {
                        const raw = e.target.value;
                        const num = raw === "" ? undefined : Number(raw);
                        setDraftIncome(num !== undefined && !Number.isNaN(num) ? num : undefined);
                      }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-[#0f4c5c] focus:outline-none"
                      />
                    </div>

                    <div className="flex items-end">
                      <label className="inline-flex w-full items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 text-sm font-medium text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draftCustody}
                          onChange={(e) => setDraftCustody(e.target.checked)}
                          className="h-4 w-4 accent-[#0f4c5c]"
                        />
                        In Judicial Custody
                      </label>
                    </div>
                  </div>

                  {/* Transcript / Privacy-Protected Case Description */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <label className="text-sm font-medium text-slate-800" htmlFor="la-text">
                          Transcript / Case Description
                        </label>
                        {selectedApp.hasAudioRecording && (
                          <button
                            type="button"
                            onClick={() => setDetailTab("voice")}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#0f4c5c] hover:underline"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                            Verify against audio
                          </button>
                        )}
                      </div>

                      {isSealedCover && (
                        <button
                          type="button"
                          onClick={() => {
                            if (showUnredacted) {
                              setShowUnredacted(false);
                              setPendingUnlockAuth(false);
                            } else {
                              setPendingUnlockAuth((prev) => !prev);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0f4c5c] hover:underline"
                        >
                          {showUnredacted ? (
                            <>
                              <EyeOff className="h-3.5 w-3.5" />
                              Re-lock Sealed View
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5" />
                              Request Unredacted Access
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {isSealedCover && pendingUnlockAuth && !showUnredacted && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950">
                        <span>
                          Confirm authorized DLSA/Judicial Officer review to view unredacted
                          sealed-cover text locally. Access is audit-logged.
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPendingUnlockAuth(false)}
                            className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={authorizeUnredactedView}
                            className="rounded bg-[#0f4c5c] px-2.5 py-1 font-semibold text-white hover:bg-[#0a3642]"
                          >
                            Authorize &amp; Unlock
                          </button>
                        </div>
                      </div>
                    )}

                    {isSealedCover && !showUnredacted ? (
                      <div className="rounded-lg border border-rose-200 bg-rose-50/35 p-3.5 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-rose-900">
                          <Lock className="h-3.5 w-3.5" />
                          Redacted View ({evalResult.entitiesMaskedCount} identifiers masked
                          locally · {evalResult.egressBytes}B egress)
                        </div>
                        <p className="text-sm leading-relaxed text-slate-900">
                          {evalResult.redactedSummary}
                        </p>
                      </div>
                    ) : (
                      <textarea
                        id="la-text"
                        rows={3}
                        value={draftText}
                        onChange={(e) => setDraftText(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 p-3 text-sm leading-relaxed focus:border-[#0f4c5c] focus:outline-none"
                      />
                    )}
                  </div>

                  {/* Supporting Documents */}
                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 text-xs">
                    <span className="font-medium text-slate-600">Supporting Documents:</span>
                    {selectedApp.supportingDocuments.length === 0 ? (
                      <span className="text-amber-800">
                        None attached yet (request citizen upload or front-office scan).
                      </span>
                    ) : (
                      selectedApp.supportingDocuments.map((doc) => (
                        <span
                          key={doc}
                          className="inline-flex items-center gap-1.5 rounded bg-slate-100 px-2.5 py-1 font-mono text-xs text-slate-800"
                        >
                          <FileText className="h-3.5 w-3.5 text-[#0f4c5c]" />
                          {doc}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              )}

              {detailTab === "voice" && (
                <div className="space-y-4">
                  {selectedApp.hasAudioRecording ? (
                    <AudioAnchorPlayer
                      audioAnchors={evalResult.audioAnchors}
                      glyphWarnings={evalResult.glyphWarnings}
                      embedded
                      sealedCover={isSealedCover}
                    />
                  ) : (
                    <div className="flex items-center gap-2.5 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
                      <VolumeX className="h-4 w-4 text-slate-400" />
                      <span>
                        No voice recording attached to this application (submitted as text / paper
                        scan).
                      </span>
                    </div>
                  )}
                </div>
              )}

              {detailTab === "statutory" && (
                <IntakeStatutoryTab
                  evalResult={evalResult}
                  busy={busy}
                  lastVerifiedDate={lastVerifiedDate}
                  offlineFallback={offlineFallback}
                  plaConsentLogged={Boolean(selectedApp.request.plaConsentLogged)}
                  expandedGateIds={expandedGateIds}
                  onToggleGate={toggleGateExpanded}
                  onReloadRules={() => void handleReloadRules()}
                  onOpenPlaConsent={() => setPlaModalOpen(true)}
                  onFlagForScrutiny={(ruleId) =>
                    updateApplicationStatus(
                      "PENDING_VERIFICATION",
                      true,
                      `${selectedApp.id} flagged for Scrutiny Committee review (${ruleId}).`
                    )
                  }
                />
              )}

              {detailTab === "privacy" && (
                <PrivacyAuditTab
                  application={selectedApp}
                  evalResult={
                    offlineFallback
                      ? { ...evalResult, sourceMode: "SANDBOX_ADAPTER_v2026.12" }
                      : evalResult
                  }
                  auditLog={privacyAuditLog}
                />
              )}
            </div>

            {/* Persistent Bottom Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-6 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveCorrections()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5 text-[#0f4c5c]" />
                  Save Corrections
                </button>

                <button
                  type="button"
                  onClick={() =>
                    updateApplicationStatus(
                      "VERIFIED",
                      true,
                      `${selectedApp.id} marked as Human-Verified.`
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                  Mark Verified
                </button>

                {!offlineFallback && evalResult.lsmsPacketUrl ? (
                  <a
                    href={resolveApiUrl(evalResult.lsmsPacketUrl)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-[#0f4c5c] hover:underline"
                  >
                    <Download className="h-3.5 w-3.5" />
                    NALSA LSMS Packet
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs text-slate-400">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    LSMS Packet requires live gateway
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() =>
                  updateApplicationStatus(
                    "REFERRED_TO_COUNSEL",
                    true,
                    `${selectedApp.id} referred to Duty Legal Counsel.`
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c5c] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0a3642]"
              >
                <UserCheck className="h-3.5 w-3.5" />
                Refer to Legal Counsel
              </button>
            </div>
          </div>
        </div>
      </div>

      <PlaConsentModal
        open={plaModalOpen}
        onClose={() => setPlaModalOpen(false)}
        onConfirmConsent={() => {
          const updatedReq = { ...selectedApp.request, plaConsentLogged: true };
          setApplications((prev) =>
            prev.map((a) => (a.id === selectedApp.id ? { ...a, request: updatedReq } : a))
          );
          setSuccessMsg(`PLA Sec 22E informed consent logged for ${selectedApp.id}.`);
          void evaluateIntake(updatedReq).then((res) => {
            setEvalResult(res.data);
            setOfflineFallback(res.offlineFallback);
          }).catch(() => undefined);
        }}
      />
    </section>
  );
}
