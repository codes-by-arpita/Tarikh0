import {
  AlertTriangle,
  Maximize2,
  Minimize2,
  Scale,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { loadCachedDocketUpload, loadCachedWaveSchedule } from "../lib/indexedDb";
import { MOCK_DOCKET_UPLOAD, MOCK_WAVE_SCHEDULE } from "../mocks/contractMocks";
import type {
  DocketUploadResponse,
  WaveLabel,
  WaveScheduleResponse,
  WaveSlot,
} from "../types/contracts";

type BoardLang = "BILINGUAL" | "EN" | "OR";

type PublicHearingStatus =
  | "In Hearing"
  | "Please Proceed"
  | "Waiting"
  | "Delayed"
  | "Completed"
  | "Upcoming";

const WAVE_WINDOWS: Array<{ label: WaveLabel; windowText: string; odia: string }> = [
  { label: "10:30", windowText: "10:30 – 11:30 AM", odia: "ସକାଳ ୧୦:୩୦ – ୧୧:୩୦" },
  { label: "11:30", windowText: "11:30 – 12:30 PM", odia: "ପୂର୍ବାହ୍ନ ୧୧:୩୦ – ୧୨:୩୦" },
  { label: "12:30", windowText: "12:30 – 01:30 PM", odia: "ମଧ୍ୟାହ୍ନ ୧୨:୩୦ – ୦୧:୩୦" },
  { label: "14:00", windowText: "02:00 – 03:00 PM", odia: "ଅପରାହ୍ନ ୦୨:୦୦ – ୦୩:୦୦" },
  { label: "15:00", windowText: "03:00 – 04:00 PM", odia: "ଅପରାହ୍ନ ୦୩:୦୦ – ୦୪:୦୦" },
  { label: "16:00", windowText: "04:00 – 05:00 PM", odia: "ସନ୍ଧ୍ୟା ୦୪:୦୦ – ୦୫:୦୦" },
];

const STATUS_META: Record<
  PublicHearingStatus,
  { odia: string; badgeClass: string }
> = {
  "In Hearing": {
    odia: "ଶୁଣାଣି ଚାଲିଛି",
    badgeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-400/50",
  },
  "Please Proceed": {
    odia: "ଦୟାକରି ପ୍ରବେଶ କରନ୍ତୁ",
    badgeClass: "bg-amber-400/25 text-amber-200 border-amber-300/60",
  },
  Waiting: {
    odia: "ଅପେକ୍ଷାରତ",
    badgeClass: "bg-teal-500/20 text-teal-200 border-teal-400/40",
  },
  Delayed: {
    odia: "ବିଳମ୍ବିତ",
    badgeClass: "bg-rose-500/25 text-rose-200 border-rose-400/50",
  },
  Completed: {
    odia: "ସମାପ୍ତ",
    badgeClass: "bg-slate-700/60 text-slate-300 border-slate-500/50",
  },
  Upcoming: {
    odia: "ଆଗାମୀ",
    badgeClass: "bg-slate-800 text-slate-200 border-slate-600",
  },
};

const PAGE_SIZE = 8;

function resolvePublicStatus(
  slot: WaveSlot,
  idx: number,
  activeWave: WaveLabel,
  pulledStandbyCnr: string | null
): PublicHearingStatus {
  if (slot.status === "HEARD") return "Completed";
  if (pulledStandbyCnr && slot.cnr === pulledStandbyCnr) return "Please Proceed";
  if (slot.status === "OVERFLOW") return "Delayed";
  if (slot.status === "STANDBY") return "Waiting";
  if (slot.waveLabel === activeWave) {
    return idx % 4 === 0 ? "In Hearing" : "Please Proceed";
  }
  return "Upcoming";
}

export function CorridorDisplayBoard() {
  const [docket, setDocket] = useState<DocketUploadResponse>(MOCK_DOCKET_UPLOAD);
  const [schedule, setSchedule] = useState<WaveScheduleResponse>(MOCK_WAVE_SCHEDULE);
  const [lang, setLang] = useState<BoardLang>("BILINGUAL");
  const [selectedCourt, setSelectedCourt] = useState<string>("ALL");
  const [now, setNow] = useState<Date>(() => new Date());
  const [lastUpdated, setLastUpdated] = useState<Date>(() => new Date());
  const [isOnline, setIsOnline] = useState<boolean>(() => navigator.onLine);
  const [page, setPage] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Live 1-second clock
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Online/Offline & Fullscreen listeners
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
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

  // Auto-refresh from IndexedDB snapshot every 5 seconds
  useEffect(() => {
    const refresh = () => {
      void Promise.all([loadCachedDocketUpload(), loadCachedWaveSchedule()]).then(
        ([cachedDocket, cachedSchedule]) => {
          if (cachedDocket) setDocket(cachedDocket);
          if (cachedSchedule) setSchedule(cachedSchedule);
          setLastUpdated(new Date());
        }
      );
    };
    refresh();
    const id = window.setInterval(refresh, 5000);
    return () => window.clearInterval(id);
  }, []);

  const activeWaveInfo = useMemo(() => {
    const mins = now.getHours() * 60 + now.getMinutes();
    if (mins < 11 * 60 + 30) return { current: WAVE_WINDOWS[0], next: WAVE_WINDOWS[1] };
    if (mins < 12 * 60 + 30) return { current: WAVE_WINDOWS[1], next: WAVE_WINDOWS[2] };
    if (mins < 14 * 60) return { current: WAVE_WINDOWS[2], next: WAVE_WINDOWS[3] };
    if (mins < 15 * 60) return { current: WAVE_WINDOWS[3], next: WAVE_WINDOWS[4] };
    if (mins < 16 * 60) return { current: WAVE_WINDOWS[4], next: WAVE_WINDOWS[5] };
    return { current: WAVE_WINDOWS[5], next: null };
  }, [now]);

  // Filter out any confidential / POCSO-flagged cases from public display
  const publicSlots = useMemo(() => {
    const restrictedCnrs = new Set(
      docket.cases
        .filter((c) => c.caseType.toUpperCase().includes("POCSO"))
        .map((c) => c.cnr)
    );
    return schedule.waves.filter((w) => {
      if (restrictedCnrs.has(w.cnr)) return false;
      return selectedCourt === "ALL" || w.courtId === selectedCourt;
    });
  }, [schedule.waves, docket.cases, selectedCourt]);

  const totalPages = Math.max(1, Math.ceil(publicSlots.length / PAGE_SIZE));

  // Automatic pagination every 8 seconds for large case lists
  useEffect(() => {
    setPage(0);
  }, [selectedCourt, publicSlots.length]);

  useEffect(() => {
    if (totalPages <= 1) return;
    const id = window.setInterval(() => {
      setPage((prev) => (prev + 1) % totalPages);
    }, 8000);
    return () => window.clearInterval(id);
  }, [totalPages]);

  const safePage = Math.min(page, totalPages - 1);
  const visibleSlots = useMemo(() => {
    const start = safePage * PAGE_SIZE;
    return publicSlots.slice(start, start + PAGE_SIZE);
  }, [publicSlots, safePage]);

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
                  ? `${docket.districtName} ଜିଲ୍ଲା ଅଦାଲତ · ନ୍ୟାୟତରଙ୍ଗ`
                  : lang === "EN"
                    ? `${docket.districtName} District Court Complex · NyayaTarang`
                    : `${docket.districtName} District Court · ଓଡ଼ିଶା ଅଦାଲତ ପ୍ରଦର୍ଶନ ବୋର୍ଡ`}
              </h1>
              <p className="text-xs text-teal-100/80">
                Public Corridor Hearing Board · Arrival Wave Schedule ({schedule.scheduleDate})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="text-right">
              <div className="font-mono text-2xl font-bold text-amber-300 tabular-nums">
                {now.toLocaleTimeString()}
              </div>
              <div className="text-[11px] text-teal-100/80 tabular-nums">
                {now.toLocaleDateString(undefined, {
                  weekday: "short",
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                })}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={selectedCourt}
                onChange={(e) => setSelectedCourt(e.target.value)}
                aria-label="Filter Courtroom"
                className="rounded-md border border-teal-700 bg-[#071f26] px-2.5 py-1.5 text-xs font-semibold text-white"
              >
                <option value="ALL">All Courts</option>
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
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
                Fullscreen
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Current & Upcoming Wave Strip */}
      <div className="border-b border-teal-900 bg-[#092b34] px-6 py-3">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-6">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                Active Wave · ବର୍ତ୍ତମାନର ଶୁଣାଣି
              </span>
              <div className="font-mono text-lg font-bold text-white">
                Wave {activeWaveInfo.current.label} ({activeWaveInfo.current.windowText})
              </div>
            </div>
            {activeWaveInfo.next && (
              <div className="border-l border-teal-800 pl-6">
                <span className="text-[11px] font-bold uppercase tracking-wider text-teal-300">
                  Upcoming Wave · ପରବର୍ତ୍ତୀ ପର୍ଯ୍ୟାୟ
                </span>
                <div className="font-mono text-base font-semibold text-teal-100">
                  Wave {activeWaveInfo.next.label} ({activeWaveInfo.next.windowText})
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 text-xs">
            <span
              className={
                isOnline
                  ? "inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 font-semibold text-emerald-200"
                  : "inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-500/20 px-3 py-1 font-semibold text-amber-200"
              }
            >
              {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              {isOnline ? "Live Sync Active" : "Offline Snapshot (Stale Warning)"}
            </span>
            <span className="font-mono text-[11px] text-teal-200/80 tabular-nums">
              Last Updated: {lastUpdated.toLocaleTimeString()}
            </span>
          </div>
        </div>
      </div>

      {/* Public Announcements */}
      {(!isOnline || schedule.pulledStandbyCnr) && (
        <div className="border-b border-amber-500/30 bg-amber-500/15 px-6 py-2.5">
          <div className="mx-auto flex max-w-[1440px] items-center gap-3 text-sm font-semibold text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
            {schedule.pulledStandbyCnr ? (
              <span>
                PUBLIC ANNOUNCEMENT: Standby Case{" "}
                <strong className="font-mono text-white">{schedule.pulledStandbyCnr}</strong> —
                Please Proceed to Courtroom · ଦୟାକରି ଅଦାଲତ କକ୍ଷକୁ ପ୍ରବେଶ କରନ୍ତୁ ।
              </span>
            ) : (
              <span>
                CONNECTIVITY NOTICE: Live gateway updates paused — displaying cached arrival
                schedule.
              </span>
            )}
          </div>
        </div>
      )}

      {/* Main Departure Board Table */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-6 py-5">
        {publicSlots.length === 0 ? (
          <div className="rounded-xl border border-teal-800 bg-[#0b2e37] p-12 text-center text-base text-teal-200">
            No public hearing waves scheduled for display at this time.
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-teal-800/80 bg-[#0b2e37] shadow-xl">
            <table className="w-full border-collapse text-left">
              <thead className="border-b border-teal-800 bg-[#09242b] text-xs font-bold uppercase tracking-wider text-teal-300">
                <tr>
                  <th className="px-5 py-3.5">
                    {lang === "OR" ? "ଅଦାଲତ କକ୍ଷ" : "Courtroom"}
                  </th>
                  <th className="px-5 py-3.5">
                    {lang === "OR" ? "ମାମଲା ନମ୍ବର (CNR)" : "Case Reference (CNR)"}
                  </th>
                  <th className="px-5 py-3.5">
                    {lang === "OR" ? "ନିର୍ଦ୍ଧାରିତ ସମୟ" : "Assigned Wave"}
                  </th>
                  <th className="px-5 py-3.5">
                    {lang === "OR" ? "ସ୍ଥିତି" : "Hearing Status"}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-teal-900/70">
                {visibleSlots.map((slot, idx) => {
                  const status = resolvePublicStatus(
                    slot,
                    idx,
                    activeWaveInfo.current.label,
                    schedule.pulledStandbyCnr
                  );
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
            NyayaTarang Public Corridor Display · Confidential &amp; juvenile matters excluded
          </span>
          <div className="flex items-center gap-4">
            <span className="font-mono tabular-nums">
              Page {safePage + 1} / {totalPages} ({publicSlots.length} items)
            </span>
            <Link to="/login" className="text-teal-300 hover:text-white hover:underline">
              Portal Access
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
