import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Lock,
  Save,
  Scale,
  Search,
  ShieldCheck,
  UserCheck,
  VolumeX,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { AudioAnchorPlayer } from "../components/intake/AudioAnchorPlayer";
import { PlaConsentModal } from "../components/intake/PlaConsentModal";
import {
  PrivacyAuditTab,
  type PrivacyAuditEvent,
} from "../components/intake/PrivacyAuditTab";
import { StatutoryRuleInspectorTab } from "../components/intake/StatutoryRuleInspectorTab";
import { HonestyLedgerBadge } from "../components/layout/HonestyLedgerBadge";
import { StatusBanners } from "../components/layout/StatusBanners";
import {
  LEGAL_AID_APPLICATIONS,
  MOCK_INTAKE_EVAL,
  type LegalAidApplication,
} from "../mocks/contractMocks";
import { evaluateIntake, reloadRules } from "../services/apiClient";
import type { IntakeEvaluationResponse } from "../types/contracts";

type ReviewTab = "review" | "rules" | "privacy";

const LANG_LABEL: Record<"or" | "sat" | "en", string> = {
  or: "ଓଡ଼ିଆ · Odia",
  sat: "ᱥᱟᱱᱛᱟᱲᱤ · Santali",
  en: "English",
};

const APP_STATUS_BADGE: Record<LegalAidApplication["status"], string> = {
  NEW: "bg-amber-50 text-amber-900 border-amber-200",
  PENDING_VERIFICATION: "bg-slate-100 text-slate-800 border-slate-300",
  VERIFIED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  REFERRED_TO_COUNSEL: "bg-teal-50 text-[#0f4c5c] border-teal-200",
};

export function LegalAidIntakePage() {
  const [applications, setApplications] = useState<LegalAidApplication[]>(LEGAL_AID_APPLICATIONS);
  const [selectedId, setSelectedId] = useState<string>(LEGAL_AID_APPLICATIONS[0].id);

  const [searchQuery, setSearchQuery] = useState("");
  const [langFilter, setLangFilter] = useState("ALL");
  const [channelFilter, setChannelFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const [activeTab, setActiveTab] = useState<ReviewTab>("review");
  const [plaModalOpen, setPlaModalOpen] = useState(false);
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
            sealedCover: res.data.sealedCover,
            egressBytes: res.data.egressBytes,
            egressBlocked: res.data.egressBlocked,
            entitiesMaskedCount: res.data.entitiesMaskedCount,
            sourceMode: res.data.sourceMode,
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
      setSuccessMsg(`Signed YAML rule bundle verified (${res.data.bundleHash.slice(0, 12)}...).`);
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
      setSuccessMsg(`Saved transcript/field corrections for ${selectedApp.id} and re-evaluated.`);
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
    setSuccessMsg(message);
  }

  return (
    <section className="space-y-4">
      {/* Header & Inspector Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-slate-950">DLSA Legal Aid Intake</h2>
            <HonestyLedgerBadge mode={evalResult.sourceMode} label="Presidio + YAML" />
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            Verify rural citizen applications, correct ASR/OCR extractions &amp; route to duty
            counsel (AI output is advisory only — never auto-rejected)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab("review")}
            className={
              activeTab === "review"
                ? "rounded-lg bg-[#0f4c5c] px-3 py-1.5 text-xs font-semibold text-white"
                : "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            }
          >
            Application Review
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("rules")}
            className={
              activeTab === "rules"
                ? "inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c5c] px-3 py-1.5 text-xs font-semibold text-white"
                : "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            }
          >
            <Scale className="h-3.5 w-3.5" />
            Statutory Rule Inspector
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("privacy")}
            className={
              activeTab === "privacy"
                ? "inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c5c] px-3 py-1.5 text-xs font-semibold text-white"
                : "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            }
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Privacy Audit
          </button>
        </div>
      </div>

      <StatusBanners
        offlineFallback={offlineFallback}
        offlineMessage="Gateway (:8080) unreachable — displaying offline intake evaluation snapshot."
        successMessage={successMsg}
        errorMessage={errorMsg}
      />

      {/* Summary Metrics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-[11px] font-medium text-slate-500">New Applications</div>
          <div className="mt-0.5 text-xl font-bold text-amber-700 tabular-nums">
            {metrics.newCount}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-[11px] font-medium text-slate-500">Pending Verification</div>
          <div className="mt-0.5 text-xl font-bold text-slate-900 tabular-nums">
            {metrics.pendingCount}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-[11px] font-medium text-slate-500">Verified / Referred</div>
          <div className="mt-0.5 text-xl font-bold text-emerald-700 tabular-nums">
            {metrics.verifiedCount}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-[11px] font-medium text-slate-500">Urgent Custody Matters</div>
          <div className="mt-0.5 text-xl font-bold text-rose-700 tabular-nums">
            {metrics.urgentCustodyCount}
          </div>
        </div>
      </div>

      {/* Split-Panel Layout: Queue (Left) + Detailed Review (Right) */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left Panel: Searchable Application Queue */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white shadow-sm flex flex-col">
          <div className="border-b border-slate-200 p-3 space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ID, applicant, or district..."
                className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs focus:border-[#0f4c5c] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <select
                value={langFilter}
                onChange={(e) => setLangFilter(e.target.value)}
                aria-label="Filter by Language"
                className="rounded border border-slate-300 bg-white px-2 py-1"
              >
                <option value="ALL">All Languages</option>
                <option value="or">Odia (or)</option>
                <option value="sat">Santali (sat)</option>
                <option value="en">English (en)</option>
              </select>

              <select
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value)}
                aria-label="Filter by Channel"
                className="rounded border border-slate-300 bg-white px-2 py-1"
              >
                <option value="ALL">All Channels</option>
                <option value="FRONT_OFFICE">Front Office</option>
                <option value="IVR">Feature-Phone IVR</option>
                <option value="ESEWA">e-Sewa Kendra</option>
              </select>

              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                aria-label="Filter by Priority"
                className="rounded border border-slate-300 bg-white px-2 py-1"
              >
                <option value="ALL">All Priorities</option>
                <option value="URGENT_CUSTODY">Urgent Custody</option>
                <option value="HIGH">High Priority</option>
                <option value="STANDARD">Standard</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by Status"
                className="rounded border border-slate-300 bg-white px-2 py-1"
              >
                <option value="ALL">All Statuses</option>
                <option value="NEW">New</option>
                <option value="PENDING_VERIFICATION">Pending Verification</option>
                <option value="VERIFIED">Verified</option>
                <option value="REFERRED_TO_COUNSEL">Referred to Counsel</option>
              </select>
            </div>
          </div>

          <div className="max-h-[640px] divide-y divide-slate-100 overflow-y-auto">
            {filteredApps.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">
                No applications match the selected filters.
              </p>
            ) : (
              filteredApps.map((app) => {
                const active = app.id === selectedApp.id;
                return (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => setSelectedId(app.id)}
                    className={
                      active
                        ? "w-full border-l-4 border-l-[#0f4c5c] bg-teal-50/50 p-3 text-left"
                        : "w-full p-3 text-left hover:bg-slate-50"
                    }
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-slate-900">{app.id}</span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${APP_STATUS_BADGE[app.status]}`}
                      >
                        {app.status.replaceAll("_", " ")}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-semibold text-slate-800">
                      {app.applicantName}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                      <span>{app.district}</span>
                      <span>· {LANG_LABEL[app.language]}</span>
                      <span>· {app.channel}</span>
                      {app.sealedCover && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-800">
                          <Lock className="h-2.5 w-2.5" /> SEALED
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Panel: Tabbed Review, Statutory Rule Inspector & Privacy Audit */}
        <div className="lg:col-span-7 space-y-4">
          {activeTab === "rules" ? (
            <StatutoryRuleInspectorTab
              key={selectedApp.id}
              application={selectedApp}
              evalResult={evalResult}
              busy={busy}
              lastVerifiedDate={lastVerifiedDate}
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
          ) : activeTab === "privacy" ? (
            <PrivacyAuditTab
              application={selectedApp}
              evalResult={evalResult}
              auditLog={privacyAuditLog}
            />
          ) : (
            <>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-4">
            {/* Applicant Header */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold text-[#0f4c5c]">
                    {selectedApp.id}
                  </span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-800">
                    {LANG_LABEL[selectedApp.language]}
                  </span>
                  {selectedApp.humanVerified ? (
                    <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                      <CheckCircle2 className="h-3 w-3" />
                      Human-Verified by Officer
                    </span>
                  ) : (
                    <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                      AI-Extracted (Requires Officer Verification)
                    </span>
                  )}
                </div>
                <h3 className="mt-1 text-base font-bold text-slate-950">
                  {selectedApp.applicantName}
                </h3>
                <p className="text-xs text-slate-600">
                  {selectedApp.district} · Channel: {selectedApp.channel} · Submitted{" "}
                  {selectedApp.submittedAt}
                </p>
              </div>

              {(selectedApp.sealedCover || evalResult.sealedCover) && (
                <span className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-800">
                  <Lock className="h-3.5 w-3.5" />
                  SENSITIVE / SEALED COVER ({evalResult.egressBytes}B Egress)
                </span>
              )}
            </div>

            {/* Editable Extracted Fields */}
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1" htmlFor="la-age">
                    Extracted Age
                  </label>
                  <input
                    id="la-age"
                    type="number"
                    value={draftAge ?? ""}
                    onChange={(e) => setDraftAge(Number(e.target.value) || undefined)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1" htmlFor="la-income">
                    Extracted Income (₹)
                  </label>
                  <input
                    id="la-income"
                    type="number"
                    value={draftIncome ?? ""}
                    onChange={(e) => setDraftIncome(Number(e.target.value) || undefined)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 tabular-nums"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1 flex items-end">
                  <label className="inline-flex w-full items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 cursor-pointer">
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

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="la-text">
                  Transcript / Case Description (Editable for ASR/OCR Corrections)
                </label>
                <textarea
                  id="la-text"
                  rows={3}
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 p-2.5 text-xs leading-relaxed focus:border-[#0f4c5c] focus:outline-none"
                />
              </div>

              {/* Supporting Documents */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="font-semibold text-slate-800">Supporting Documents</div>
                {selectedApp.supportingDocuments.length === 0 ? (
                  <p className="mt-1 text-[11px] text-amber-800">
                    No supporting documents attached yet (application incomplete — request citizen
                    upload or front-office scan).
                  </p>
                ) : (
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {selectedApp.supportingDocuments.map((doc) => (
                      <span
                        key={doc}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px] text-slate-700"
                      >
                        <FileText className="h-3 w-3 text-[#0f4c5c]" />
                        {doc}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Officer Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveCorrections()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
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
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                  Mark Verified
                </button>

                <button
                  type="button"
                  onClick={() =>
                    updateApplicationStatus(
                      "REFERRED_TO_COUNSEL",
                      true,
                      `${selectedApp.id} referred to Duty Legal Counsel.`
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c5c] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0a3642]"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  Refer to Legal Counsel
                </button>
              </div>

              {evalResult.lsmsPacketUrl && (
                <a
                  href={evalResult.lsmsPacketUrl}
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

          {/* Audio Player with 5-sec Anchors OR Missing Recording Notice */}
          {selectedApp.hasAudioRecording ? (
            <AudioAnchorPlayer
              audioAnchors={evalResult.audioAnchors}
              glyphWarnings={evalResult.glyphWarnings}
            />
          ) : (
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600 shadow-sm">
              <VolumeX className="h-4 w-4 text-slate-400" />
              <span>
                No voice recording attached to this application (submitted as text / paper scan).
              </span>
            </div>
          )}

          {/* Preliminary Backend Statutory Eligibility & Warnings */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Preliminary Rule Engine Advisories (Human Decision Required)
              </div>
              <span className="font-mono text-[10px] text-slate-500">
                Bundle {evalResult.ruleBundleHash.slice(0, 10)}...
              </span>
            </div>

            {busy ? (
              <p className="text-xs text-slate-500">Evaluating statutory gates...</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {evalResult.gateResults.map((g) => (
                  <div
                    key={g.ruleId}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-slate-900">{g.gateName}</span>
                      <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#0f4c5c] border border-teal-200">
                        {g.status}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-700">{g.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
            </>
          )}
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
        }}
      />
    </section>
  );
}
