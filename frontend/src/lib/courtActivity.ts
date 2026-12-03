import type { SourceMode } from "../types/contracts";

export interface CourtActivityItem {
  id: string;
  type: "IMPORT" | "OPTIMIZE" | "DISRUPT" | "CHECKIN";
  title: string;
  detail: string;
  timestamp: string;
  sourceMode: SourceMode;
}

const STORAGE_KEY = "nyayatarang_court_activity_v1";
const MAX_ITEMS = 12;

export function loadCourtActivity(): CourtActivityItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CourtActivityItem[]) : [];
  } catch {
    return [];
  }
}

export function recordCourtActivity(
  entry: Omit<CourtActivityItem, "id" | "timestamp">
): CourtActivityItem[] {
  const nextItem: CourtActivityItem = {
    ...entry,
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
  };
  const updated = [nextItem, ...loadCourtActivity()].slice(0, MAX_ITEMS);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors in restricted browsers
  }
  return updated;
}
