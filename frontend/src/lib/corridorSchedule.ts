import type { WaveLabel, WaveSlot } from "../types/contracts";

export type PublicHearingStatus =
  | "Please Proceed"
  | "In Hearing"
  | "Waiting"
  | "Delayed"
  | "Status Pending"
  | "Upcoming"
  | "Completed"
  | "Adjourned";

export interface WaveWindow {
  label: WaveLabel;
  startMins: number;
  endMins: number;
  windowText: string;
  odia: string;
}

export const WAVE_WINDOWS: WaveWindow[] = [
  { label: "10:30", startMins: 10 * 60 + 30, endMins: 11 * 60 + 30, windowText: "10:30 – 11:30 AM", odia: "ସକାଳ ୧୦:୩୦ – ୧୧:୩୦" },
  { label: "11:30", startMins: 11 * 60 + 30, endMins: 12 * 60 + 30, windowText: "11:30 – 12:30 PM", odia: "ପୂର୍ବାହ୍ନ ୧୧:୩୦ – ୧୨:୩୦" },
  { label: "12:30", startMins: 12 * 60 + 30, endMins: 13 * 60 + 30, windowText: "12:30 – 01:30 PM", odia: "ମଧ୍ୟାହ୍ନ ୧୨:୩୦ – ୦୧:୩୦" },
  { label: "14:00", startMins: 14 * 60, endMins: 15 * 60, windowText: "02:00 – 03:00 PM", odia: "ଅପରାହ୍ନ ୦୨:୦୦ – ୦୩:୦୦" },
  { label: "15:00", startMins: 15 * 60, endMins: 16 * 60, windowText: "03:00 – 04:00 PM", odia: "ଅପରାହ୍ନ ୦୩:୦୦ – ୦୪:୦୦" },
  { label: "16:00", startMins: 16 * 60, endMins: 17 * 60, windowText: "04:00 – 05:00 PM", odia: "ସନ୍ଧ୍ୟା ୦୪:୦୦ – ୦୫:୦୦" },
];

export const WAVE_ORDER: Record<WaveLabel, number> = {
  "10:30": 0,
  "11:30": 1,
  "12:30": 2,
  "14:00": 3,
  "15:00": 4,
  "16:00": 5,
};

export const STATUS_PRIORITY: Record<PublicHearingStatus, number> = {
  "Please Proceed": 0,
  "In Hearing": 1,
  Waiting: 2,
  Delayed: 3,
  "Status Pending": 4,
  Upcoming: 5,
  Completed: 6,
  Adjourned: 7,
};

export type SessionPhase =
  | { kind: "PRE_OPENING"; current: null; next: WaveWindow }
  | { kind: "ACTIVE_WAVE"; current: WaveWindow; next: WaveWindow | null }
  | { kind: "LUNCH_RECESS"; current: null; next: WaveWindow }
  | { kind: "EXTENDED"; current: null; next: null }
  | { kind: "CLOSED"; current: null; next: null };

const IST_DATE_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const IST_PARTS_FMT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function toIstIsoDate(date: Date): string {
  return IST_DATE_FMT.format(date);
}

export function getIstMinutesOfDay(date: Date): number {
  const parts = IST_PARTS_FMT.formatToParts(date);
  const hh = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const mm = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return (hh % 24) * 60 + mm;
}

export function computeSessionPhase(now: Date, waves: WaveSlot[]): SessionPhase {
  const mins = getIstMinutesOfDay(now);
  if (mins < WAVE_WINDOWS[0].startMins) {
    return { kind: "PRE_OPENING", current: null, next: WAVE_WINDOWS[0] };
  }
  if (mins >= 13 * 60 + 30 && mins < 14 * 60) {
    return { kind: "LUNCH_RECESS", current: null, next: WAVE_WINDOWS[3] };
  }
  for (let i = 0; i < WAVE_WINDOWS.length; i++) {
    const win = WAVE_WINDOWS[i];
    if (mins >= win.startMins && mins < win.endMins) {
      return {
        kind: "ACTIVE_WAVE",
        current: win,
        next: i + 1 < WAVE_WINDOWS.length ? WAVE_WINDOWS[i + 1] : null,
      };
    }
  }
  const hasRemainingActive = waves.some(
    (w) => w.status === "SCHEDULED" || w.status === "STANDBY"
  );
  if (hasRemainingActive) {
    return { kind: "EXTENDED", current: null, next: null };
  }
  return { kind: "CLOSED", current: null, next: null };
}

export function getLatestElapsedWaveOrder(now: Date): number {
  const mins = getIstMinutesOfDay(now);
  let order = -1;
  for (let i = 0; i < WAVE_WINDOWS.length; i++) {
    if (mins >= WAVE_WINDOWS[i].endMins) {
      order = i;
    }
  }
  return order;
}

export function resolvePublicStatus(
  slot: WaveSlot,
  phase: SessionPhase,
  elapsedWaveOrder: number,
  pulledStandbyCnr: string | null,
  isHistoricalSchedule: boolean
): PublicHearingStatus {
  if (slot.status === "HEARD") return "Completed";
  if (slot.status === "ADJOURNED") return "Adjourned";
  if (slot.status === "OVERFLOW") return "Delayed";

  // "Please Proceed" is shown only when a case has actually been called.
  if (pulledStandbyCnr && slot.cnr === pulledStandbyCnr) return "Please Proceed";

  if (slot.status === "STANDBY") return "Waiting";

  if (isHistoricalSchedule) {
    return "Status Pending";
  }

  const slotOrder = WAVE_ORDER[slot.waveLabel];
  if (phase.kind === "ACTIVE_WAVE" && phase.current.label === slot.waveLabel) {
    return "Waiting";
  }
  if (slotOrder <= elapsedWaveOrder || phase.kind === "EXTENDED" || phase.kind === "CLOSED") {
    return "Status Pending";
  }
  return "Upcoming";
}

export function isRestrictedCase(
  caseType: string,
  passoverReason: string | null,
  summonsSource: string
): boolean {
  const haystack = `${caseType} ${passoverReason ?? ""} ${summonsSource}`.toUpperCase();
  return (
    haystack.includes("POCSO") ||
    haystack.includes("JUVENILE") ||
    haystack.includes("JJ_ACT") ||
    haystack.includes("SEALED") ||
    haystack.includes("MATRIMONIAL")
  );
}

export function sortPublicEntries<T extends { slot: WaveSlot; status: PublicHearingStatus; isCurrentWave: boolean }>(
  entries: T[]
): T[] {
  return [...entries].sort((a, b) => {
    const prioDiff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
    if (prioDiff !== 0) return prioDiff;
    if (a.isCurrentWave !== b.isCurrentWave) return a.isCurrentWave ? -1 : 1;
    return WAVE_ORDER[a.slot.waveLabel] - WAVE_ORDER[b.slot.waveLabel];
  });
}
