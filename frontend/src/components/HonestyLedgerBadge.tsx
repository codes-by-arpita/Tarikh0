import type { SourceMode } from "../types/contracts";

interface HonestyLedgerBadgeProps {
  mode: SourceMode;
  label?: string;
}

export function HonestyLedgerBadge({ mode, label }: HonestyLedgerBadgeProps) {
  const isLive = mode === "LIVE_ENGINE";
  return (
    <span
      className={
        isLive
          ? "inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 border border-emerald-300"
          : "inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900 border border-amber-300"
      }
    >
      <span className={isLive ? "h-2 w-2 rounded-full bg-emerald-600" : "h-2 w-2 rounded-full bg-amber-600"} />
      {label ? `${label}: ` : ""}
      {isLive ? "LIVE ENGINE" : "SANDBOX ADAPTER — OFFICIAL SCHEMA v2026.12"}
    </span>
  );
}
