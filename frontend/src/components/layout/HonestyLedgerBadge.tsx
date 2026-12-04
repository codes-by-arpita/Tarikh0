import type { SourceMode } from "../../types/contracts";

interface HonestyLedgerBadgeProps {
  mode: SourceMode;
  label?: string;
  liveText?: string;
  sandboxText?: string;
}

export function HonestyLedgerBadge({
  mode,
  label,
  liveText = "LIVE ENGINE",
  sandboxText = "Sandbox Schema v2026.12",
}: HonestyLedgerBadgeProps) {
  const isLive = mode === "LIVE_ENGINE";
  return (
    <span
      className={
        isLive
          ? "inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[13px] font-semibold tracking-wide text-emerald-800"
          : "inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[13px] font-semibold tracking-wide text-amber-900"
      }
    >
      <span
        className={
          isLive ? "h-1.5 w-1.5 rounded-full bg-emerald-600" : "h-1.5 w-1.5 rounded-full bg-amber-600"
        }
      />
      {label ? `${label}: ` : ""}
      {isLive ? liveText : sandboxText}
    </span>
  );
}
