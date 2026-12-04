import {
  AlertTriangle,
  Maximize2,
  Scale,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  computeSessionPhase,
  getLatestElapsedWaveOrder,
  isRestrictedCase,
  resolvePublicStatus,
  sortPublicEntries,
  toIstIsoDate,
  type PublicHearingStatus,
} from "../lib/corridorSchedule";
import { reportBrowserOnline, useGatewayStatus } from "../lib/gatewayStatus";
import {
  loadCachedDocketUpload,
  loadCachedWaveSchedule,
  subscribeCorridorSync,
} from "../lib/indexedDb";
import { MOCK_DOCKET_UPLOAD, MOCK_WAVE_SCHEDULE } from "../mocks/contractMocks";
import { probeGatewayHealth } from "../services/apiClient";
import type {
  DocketUploadResponse,
  WaveScheduleResponse,
} from "../types/contracts";

type BoardLang = "BILINGUAL" | "EN" | "OR";
type DataOrigin = "LIVE" | "CACHED" | "STALE" | "SANDBOX";

const STATUS_META: Record<
  PublicHearingStatus,
  { odia: string; badgeClass: string }
> = {
  "Please Proceed": {
    odia: "ଦୟାକରି ପ୍ରବେଶ କରନ୍ତୁ",
    badgeClass: "bg-amber-400/25 text-amber-200 border-amber-300/60",
  },
  "In Hearing": {
    odia: "ଶୁଣାଣି ଚାଲିଛି",
    badgeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-400/50",
  },
  Waiting: {
    odia: "ଅପେକ୍ଷାରତ",
    badgeClass: "bg-teal-500/20 text-teal-200 border-teal-400/40",
  },
  Delayed: {
    odia: "ବିଳମ୍ବିତ",
    badgeClass: "bg-rose-500/25 text-rose-200 border-rose-400/50",
  },
  "Status Pending": {
    odia: "ଅଦ୍ୟତନ ଅପେକ୍ଷାରତ",
    badgeClass: "bg-amber-500/15 text-amber-200 border-amber-400/40",
  },
  Upcoming: {
    odia: "ଆଗାମୀ",
    badgeClass: "bg-slate-800 text-slate-200 border-slate-600",
  },
  Completed: {
    odia: "ସମାପ୍ତ",
    badgeClass: "bg-slate-700/60 text-slate-300 border-slate-500/50",
  },
  Adjourned: {
    odia: "ସ୍ଥଗିତ",
    badgeClass: "bg-slate-700/60 text-slate-300 border-slate-500/50",
  },
};

const PAGE_SIZE = 8;
const STALE_SYNC_THRESHOLD_MS = 5 * 60 * 1000;

function t(lang: BoardLang, en: string, orText: string): string {
  if (lang === "EN") return en;
  if (lang === "OR") return orText;
  return `${en} · ${orText}`;
}

export function CorridorDisplayBoard() {
  const gateway = useGatewayStatus();
  const [docket, setDocket] = useState<DocketUploadResponse>(MOCK_DOCKET_UPLOAD);
  const [schedule, setSchedule] = useState<WaveScheduleResponse>(MOCK_WAVE_SCHEDULE);
  const [hasCachedSchedule, setHasCachedSchedule] = useState(false);
  const [lang, setLang] = useState<BoardLang>("BILINGUAL");
  const [selectedCourt, setSelectedCourt] = useState<string>("ALL");
  const [now, setNow] = useState<Date>(() => new Date());
  const prevTodayRef = useRef<string>(toIstIsoDate(now));
  const [selectedDate, setSelectedDate] = useState<string>(() => toIstIsoDate(new Date()));
  const [page, setPage] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const todayIso = toIstIsoDate(now);

  // Live 1-second clock + automatic Asia/Kolkata midnight date rollover
  useEffect(() => {
    const id = window.setInterval(() => {
      const nextNow = new Date();
      setNow(nextNow);
      const nextToday = toIstIsoDate(nextNow);
      if (nextToday !== prevTodayRef.current) {
        const oldToday = prevTodayRef.current;
        prevTodayRef.current = nextToday;
        setSelectedDate((prev) => (prev === oldToday ? nextToday : prev));
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Authoritative online/offline, health probe, and fullscreen listeners
  useEffect(() => {
    void probeGatewayHealth();
    const onOnline = () => {
      reportBrowserOnline(true);
      void probeGatewayHealth();
    };
    const onOffline = () => reportBrowserOnline(false);
    const onFullscreenChange = () => setIsFullscreen(Boolean(document.fullscreenElement));

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
    };
  }, []);

  // Synchronize from IndexedDB, cross-tab BroadcastChannel/storage events & gateway health
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void Promise.all([loadCachedDocketUpload(), loadCachedWaveSchedule()]).then(
        ([cachedDocket, cachedSchedule]) => {
          if (!active) return;
          if (cachedDocket) setDocket(cachedDocket);
          if (cachedSchedule) {
            setSchedule(cachedSchedule);
            setHasCachedSchedule(true);
          } else {
            setHasCachedSchedule(false);
          }
        }
      );
      if (navigator.onLine) {
        void probeGatewayHealth();
      }
    };
    refresh();
    const unsubscribeSync = subscribeCorridorSync(refresh);
    const id = window.setInterval(refresh, 10000);
    return () => {
      active = false;
      unsubscribeSync();
      window.clearInterval(id);
    };
  }, []);

  const isHistoricalSchedule = schedule.scheduleDate !== todayIso;
  const matchesSelectedDate = schedule.scheduleDate === selectedDate;

  const dataOrigin: DataOrigin = useMemo(() => {
    if (!hasCachedSchedule || schedule.sourceMode !== "LIVE_ENGINE") {
      return "SANDBOX";
    }
    if (!gateway.browserOnline || !gateway.gatewayReachable) {
      return "CACHED";
    }
    const syncAgeMs = gateway.lastSuccessfulSyncAt
      ? now.getTime() - new Date(gateway.lastSuccessfulSyncAt).getTime()
      : Number.POSITIVE_INFINITY;
    if (isHistoricalSchedule || syncAgeMs > STALE_SYNC_THRESHOLD_MS) {
      return "STALE";
    }
    return "LIVE";
  }, [
    hasCachedSchedule,
    schedule.sourceMode,
    gateway.browserOnline,
    gateway.gatewayReachable,
    gateway.lastSuccessfulSyncAt,
    isHistoricalSchedule,
    now,
  ]);

  const phase = useMemo(
    () => computeSessionPhase(now, matchesSelectedDate ? schedule.waves : []),
    [now, matchesSelectedDate, schedule.waves]
  );

  const elapsedWaveOrder = useMemo(() => getLatestElapsedWaveOrder(now), [now]);

  // Filter restricted cases, match selected date, resolve status, and prioritize display order
  const publicEntries = useMemo(() => {
    if (!matchesSelectedDate) return [];

    const restrictedCnrs = new Set(
      docket.cases
        .filter((c) => isRestrictedCase(c.caseType, c.passoverReason, c.summonsSource))
        .map((c) => c.cnr)
    );

    const activeWaveLabel = phase.kind === "ACTIVE_WAVE" ? phase.current.label : null;

    const mapped = schedule.waves
      .filter((w) => {
        if (restrictedCnrs.has(w.cnr)) return false;
        return selectedCourt === "ALL" || w.courtId === selectedCourt;
      })
      .map((slot) => {
        const status = resolvePublicStatus(
          slot,
          phase,
          elapsedWaveOrder,
          schedule.pulledStandbyCnr,
          isHistoricalSchedule
        );
        const isCurrentWave = activeWaveLabel !== null && slot.waveLabel === activeWaveLabel;
        return { slot, status, isCurrentWave };
      });

    return sortPublicEntries(mapped);
  }, [
    matchesSelectedDate,
    docket.cases,
    schedule.waves,
    schedule.pulledStandbyCnr,
    selectedCourt,
    phase,
    elapsedWaveOrder,
    isHistoricalSchedule,
  ]);

  const totalPages = Math.max(1, Math.ceil(publicEntries.length / PAGE_SIZE));

  useEffect(() => {
    setPage(0);
  }, [selectedCourt, selectedDate, publicEntries.length]);

  // Automatic pagination every 8 seconds for large schedules
  useEffect(() => {
    if (totalPages <= 1) return;
    const id = window.setInterval(() => {
      setPage((prev) => (prev + 1) % totalPages);
    }, 8000);
    return () => window.clearInterval(id);
  }, [totalPages]);

  const safePage = Math.min(page, totalPages - 1);
  const visibleEntries = useMemo(() => {
    const start = safePage * PAGE_SIZE;
    return publicEntries.slice(start, start + PAGE_SIZE);
  }, [publicEntries, safePage]);

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      setIsFullscreen((p) => !p);
    }
  }

  const originBadge = useMemo(() => {
    switch (dataOrigin) {
      case "LIVE":
        return {
          text: t(lang, "Live Approved Schedule", "ଲାଇଭ୍ ଅନୁମୋଦିତ ସୂଚୀ"),
          className: "border-emerald-400/40 bg-emerald-500/15 text-emerald-200",
          online: true,
        };
      case "CACHED":
        return {
          text: t(lang, "Cached Schedule (Gateway Offline)", "ସଂରକ୍ଷିତ ସୂଚୀ (ଅଫଲାଇନ୍)"),
          className: "border-amber-400/50 bg-amber-500/20 text-amber-200",
          online: false,
        };
      case "STALE":
        return {
          text: t(
            lang,
            isHistoricalSchedule
              ? `Historical Schedule (${schedule.scheduleDate})`
              : "Stale Schedule (Sync Delayed)",
            isHistoricalSchedule
              ? `ପୁରୁଣା ସୂଚୀ (${schedule.scheduleDate})`
              : "ପୁରୁଣା ସିଙ୍କ୍ ସୂଚୀ"
          ),
          className: "border-amber-400/50 bg-amber-500/20 text-amber-200",
          online: gateway.browserOnline && gateway.gatewayReachable,
        };
      case "SANDBOX":
        return {
          text: t(lang, `Sandbox Demo (${schedule.scheduleDate})`, `ନମୁନା ସୂଚୀ (${schedule.scheduleDate})`),
          className: "border-amber-400/50 bg-amber-500/20 text-amber-200",
          online: false,
        };
    }
  }, [
    dataOrigin,
    isHistoricalSchedule,
    lang,
    schedule.scheduleDate,
    gateway.browserOnline,
    gateway.gatewayReachable,
  ]);

  const phaseDisplay = useMemo(() => {
    switch (phase.kind) {
      case "PRE_OPENING":
        return {
          label: t(lang, "Pre-Opening Hours", "ଅଦାଲତ ଖୋଲିବା ପୂର୍ବରୁ"),
          detail: t(lang, "Court opens at 10:30 AM IST", "ସକାଳ ୧୦:୩୦ ରେ ଶୁଣାଣି ଆରମ୍ଭ"),
          nextText: `${t(lang, "Next Wave", "ପରବର୍ତ୍ତୀ ପର୍ଯ୍ୟାୟ")}: ${phase.next.label} (${lang === "OR" ? phase.next.odia : phase.next.windowText})`,
        };
      case "ACTIVE_WAVE":
        return {
          label: t(lang, "Active Wave", "ବର୍ତ୍ତମାନର ପର୍ଯ୍ୟାୟ"),
          detail: `${t(lang, "Wave", "ପର୍ଯ୍ୟାୟ")} ${phase.current.label} (${lang === "OR" ? phase.current.odia : phase.current.windowText})`,
          nextText: phase.next
            ? `${t(lang, "Upcoming Wave", "ପରବର୍ତ୍ତୀ ପର୍ଯ୍ୟାୟ")}: ${phase.next.label} (${lang === "OR" ? phase.next.odia : phase.next.windowText})`
            : null,
        };
      case "LUNCH_RECESS":
        return {
          label: t(lang, "Lunch Recess", "ମଧ୍ୟାହ୍ନ ଭୋଜନ ବିରତି"),
          detail: t(lang, "01:30 – 02:00 PM IST", "ଅପରାହ୍ନ ୦୧:୩୦ – ୦୨:୦୦"),
          nextText: `${t(lang, "Resumes at", "ପୁନଃ ଆରମ୍ଭ")}: ${phase.next.label} (${lang === "OR" ? phase.next.odia : phase.next.windowText})`,
        };
      case "EXTENDED":
        return {
          label: t(lang, "Extended Proceedings", "ବର୍ଦ୍ଧିତ ଶୁଣାଣି"),
          detail: t(lang, "Post-5:00 PM IST continuation", "ସନ୍ଧ୍ୟା ୫:୦୦ ପରେ ଜାରି"),
          nextText: null,
        };
      case "CLOSED":
        return {
          label: t(lang, "Court Hours Concluded", "ଆଜିର ଅଦାଲତ ସମାପ୍ତ"),
          detail: t(lang, "No active waves remaining", "ଆଜି ପାଇଁ ଶୁଣାଣି ସମାପ୍ତ"),
          nextText: null,
        };
    }
  }, [phase, lang]);

  return (
    <div className="min-h-screen bg-[#071f26] text-slate-50 flex flex-col">
      {/* Departure-Board Header */}
      <header className="border-b border-teal-800/80 bg-[#0b3945] px-6 py-4">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-lg border border-amber-400/40 bg-[#0f4c5c] text-amber-300">
              <Scale className="h-6 w-6" />
            </span>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                {lang === "OR"
                  ? `${docket.districtName} ଜିଲ୍ଲା ଅଦାଲତ · Tarikh'0'`
                  : lang === "EN"
                    ? `${docket.districtName} District Court Complex · Tarikh'0'`
                    : `${docket.districtName} District Court · ଓଡ଼ିଶା ଅଦାଲତ ପ୍ରଦର୍ଶନ ବୋର୍ଡ`}
              </h1>
              <p className="text-xs text-teal-100/80">
                {t(
                  lang,
                  `Public Corridor Hearing Board · Schedule Date: ${selectedDate}`,
                  `ସର୍ବସାଧାରଣ ଶୁଣାଣି ସୂଚୀ · ତାରିଖ: ${selectedDate}`
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="text-right">
              <div className="font-mono text-2xl font-bold text-amber-300 tabular-nums">
                {now.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })} IST
              </div>
              <div className="text-[13px] text-teal-100/80 tabular-nums">
                {now.toLocaleDateString(lang === "OR" ? "or-IN" : "en-IN", {
                  timeZone: "Asia/Kolkata",
                  weekday: "short",
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                })}
              </div>
            </div>

            {!isFullscreen && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  aria-label="Schedule Date"
                  className="rounded-md border border-teal-700 bg-[#071f26] px-2.5 py-1.5 text-xs font-semibold text-white"
                >
                  <option value={todayIso}>
                    {t(lang, `Today (${todayIso})`, `ଆଜି (${todayIso})`)}
                  </option>
                  {schedule.scheduleDate !== todayIso && (
                    <option value={schedule.scheduleDate}>
                      {t(
                        lang,
                        `Available (${schedule.scheduleDate})`,
                        `ଉପଲବ୍ଧ (${schedule.scheduleDate})`
                      )}
                    </option>
                  )}
                </select>

                <select
                  value={selectedCourt}
                  onChange={(e) => setSelectedCourt(e.target.value)}
                  aria-label="Filter Courtroom"
                  className="rounded-md border border-teal-700 bg-[#071f26] px-2.5 py-1.5 text-xs font-semibold text-white"
                >
                  <option value="ALL">{t(lang, "All Courts", "ସମସ୍ତ ଅଦାଲତ")}</option>
                  {Array.from(
                    { length: 10 },
                    (_, i) => `COURT_${String(i + 1).padStart(2, "0")}`
                  ).map((c) => (
                    <option key={c} value={c}>
                      {c.replace("_", " ")}
                    </option>
                  ))}
                </select>

                <select
                  value={lang}
                  onChange={(e) => setLang(e.target.value as BoardLang)}
                  aria-label="Board Language"
                  className="rounded-md border border-teal-700 bg-[#071f26] px-2.5 py-1.5 text-xs font-semibold text-white"
                >
                  <option value="BILINGUAL">ଓଡ଼ିଆ + EN</option>
                  <option value="EN">English</option>
                  <option value="OR">ଓଡ଼ିଆ</option>
                </select>

                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-teal-600 bg-[#0f4c5c] px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  {lang === "OR" ? "ପୂର୍ଣ୍ଣ ପରଦା" : "Fullscreen"}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Current & Upcoming Wave Strip */}
      <div className="border-b border-teal-900 bg-[#092b34] px-6 py-3">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-6">
            <div>
              <span className="text-[13px] font-bold uppercase tracking-wider text-amber-300">
                {phaseDisplay.label}
              </span>
              <div className="font-mono text-lg font-bold text-white">{phaseDisplay.detail}</div>
            </div>
            {phaseDisplay.nextText && (
              <div className="border-l border-teal-800 pl-6">
                <span className="text-[13px] font-bold uppercase tracking-wider text-teal-300">
                  {t(lang, "Scheduled Next", "ପରବର୍ତ୍ତୀ")}
                </span>
                <div className="font-mono text-base font-semibold text-teal-100">
                  {phaseDisplay.nextText}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-semibold ${originBadge.className}`}
            >
              {originBadge.online ? (
                <Wifi className="h-3.5 w-3.5" />
              ) : (
                <WifiOff className="h-3.5 w-3.5" />
              )}
              {originBadge.text}
            </span>
            <span className="font-mono text-[13px] text-teal-200/80 tabular-nums">
              {gateway.lastSuccessfulSyncAt
                ? `${t(lang, "Last Synced", "ଶେଷ ସିଙ୍କ୍")}: ${new Date(
                    gateway.lastSuccessfulSyncAt
                  ).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })} IST`
                : t(lang, "Last Synced: Not synced", "ଶେଷ ସିଙ୍କ୍: ସିଙ୍କ୍ ହୋଇନାହିଁ")}
            </span>
          </div>
        </div>
      </div>

      {/* Public Announcements / Data & Date Notices */}
      {(schedule.pulledStandbyCnr || dataOrigin !== "LIVE" || !matchesSelectedDate) && (
        <div className="border-b border-amber-500/30 bg-amber-500/15 px-6 py-2.5">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-3 text-sm font-semibold text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
            {schedule.pulledStandbyCnr ? (
              <span>
                {t(
                  lang,
                  `PUBLIC ANNOUNCEMENT: Standby Case ${schedule.pulledStandbyCnr} — Please Proceed to Courtroom.`,
                  `ସର୍ବସାଧାରଣ ସୂଚନା: ଷ୍ଟାଣ୍ଡବାଏ ମାମଲା ${schedule.pulledStandbyCnr} — ଦୟାକରି ଅଦାଲତ କକ୍ଷକୁ ପ୍ରବେଶ କରନ୍ତୁ।`
                )}
              </span>
            ) : !matchesSelectedDate ? (
              <span>
                {t(
                  lang,
                  `No approved schedule found for ${selectedDate}. Available schedule is dated ${schedule.scheduleDate}.`,
                  `${selectedDate} ପାଇଁ କୌଣସି ଅନୁମୋଦିତ ସୂଚୀ ମିଳିଲା ନାହିଁ। ଉପଲବ୍ଧ ସୂଚୀ ତାରିଖ: ${schedule.scheduleDate}।`
                )}
              </span>
            ) : dataOrigin === "SANDBOX" ? (
              <span>
                {t(
                  lang,
                  `SANDBOX DEMO DATA (${schedule.scheduleDate}): Upload and approve today's cause list in Wave Scheduler for live courtroom display.`,
                  `ନମୁନା ଡାଟା (${schedule.scheduleDate}): ଲାଇଭ୍ ପ୍ରଦର୍ଶନ ପାଇଁ ଆଜିର କଜ୍-ଲିଷ୍ଟ୍ ଅପଲୋଡ୍ ଏବଂ ଅନୁମୋଦନ କରନ୍ତୁ।`
                )}
              </span>
            ) : (
              <span>
                {t(
                  lang,
                  "CONNECTIVITY NOTICE: Live gateway unreachable — displaying last cached schedule.",
                  "ସଂଯୋଗ ସୂଚନା: ଗେଟୱେ ଉପଲବ୍ଧ ନାହିଁ — ପୂର୍ବରୁ ସଂରକ୍ଷିତ ସୂଚୀ ପ୍ରଦର୍ଶିତ ହେଉଛି।"
                )}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Main Departure Board Table */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-6 py-5">
        {publicEntries.length === 0 ? (
          <div className="rounded-xl border border-teal-800 bg-[#0b2e37] p-12 text-center text-base text-teal-200 space-y-2">
            <p>
              {t(
                lang,
                `No approved public hearing waves scheduled for ${selectedDate}.`,
                `${selectedDate} ପାଇଁ କୌଣସି ସର୍ବସାଧାରଣ ଶୁଣାଣି ପର୍ଯ୍ୟାୟ ନିର୍ଦ୍ଧାରିତ ହୋଇନାହିଁ।`
              )}
            </p>
            {!matchesSelectedDate && !isFullscreen && (
              <button
                type="button"
                onClick={() => setSelectedDate(schedule.scheduleDate)}
                className="mt-2 inline-flex items-center rounded-md border border-amber-400/50 bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/30"
              >
                {t(
                  lang,
                  `View available schedule (${schedule.scheduleDate})`,
                  `ଉପଲବ୍ଧ ସୂଚୀ ଦେଖନ୍ତୁ (${schedule.scheduleDate})`
                )}
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-teal-800/80 bg-[#0b2e37] shadow-xl">
            <table className="w-full border-collapse text-left">
              <thead className="border-b border-teal-800 bg-[#09242b] text-xs font-bold uppercase tracking-wider text-teal-300">
                <tr>
                  <th className="px-5 py-3.5">{t(lang, "Courtroom", "ଅଦାଲତ କକ୍ଷ")}</th>
                  <th className="px-5 py-3.5">{t(lang, "Case Reference (CNR)", "ମାମଲା ନମ୍ବର (CNR)")}</th>
                  <th className="px-5 py-3.5">{t(lang, "Assigned Wave", "ନିର୍ଦ୍ଧାରିତ ସମୟ")}</th>
                  <th className="px-5 py-3.5">{t(lang, "Hearing Status", "ସ୍ଥିତି")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-teal-900/70">
                {visibleEntries.map(({ slot, status }) => {
                  const meta = STATUS_META[status];
                  return (
                    <tr key={slot.slotId} className="hover:bg-teal-950/50">
                      <td className="px-5 py-4 text-lg font-bold text-amber-300">
                        {slot.courtId.replace("_", " ")}
                      </td>
                      <td className="px-5 py-4 font-mono text-xl font-bold tracking-wide text-white tabular-nums">
                        {slot.cnr}
                      </td>
                      <td className="px-5 py-4 font-mono text-lg font-semibold text-teal-100 tabular-nums">
                        {slot.waveLabel}
                      </td>
                      <td className="px-5 py-4">
                        <span
                          className={`inline-flex items-center gap-2 rounded-md border px-3 py-1 text-sm font-bold ${meta.badgeClass}`}
                        >
                          {lang !== "OR" && <span>{status}</span>}
                          {lang === "BILINGUAL" && <span className="opacity-60">·</span>}
                          {lang !== "EN" && <span>{meta.odia}</span>}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {/* Discreet Public Footer */}
      <footer className="border-t border-teal-900 bg-[#09242b] px-6 py-3 text-xs text-teal-200/75">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3">
          <span>
            {t(
              lang,
              "Tarikh'0' Public Corridor Display · Confidential & juvenile matters excluded",
              "Tarikh'0' ସର୍ବସାଧାରଣ ପ୍ରଦର୍ଶନ ବୋର୍ଡ · ଗୋପନୀୟ ଏବଂ ଶିଶୁ ମାମଲା ବାଦ୍ ଦିଆଯାଇଛି"
            )}
          </span>
          <div className="flex items-center gap-4">
            <span className="font-mono tabular-nums">
              {t(lang, "Page", "ପୃଷ୍ଠା")} {safePage + 1} / {totalPages} ({publicEntries.length}{" "}
              {t(lang, "items", "ମାମଲା")})
            </span>
            {!isFullscreen && (
              <Link to="/login" className="text-teal-300 hover:text-white hover:underline">
                {t(lang, "Portal Access", "ପୋର୍ଟାଲ୍ ପ୍ରବେଶ")}
              </Link>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
