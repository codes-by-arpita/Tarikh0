import {
  Activity,
  FileCheck2,
  FileSpreadsheet,
  Gavel,
  LayoutDashboard,
  Monitor,
  RefreshCw,
  Scale,
  ShieldCheck,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Link, NavLink } from "react-router-dom";

interface TopNavProps {
  isOnline: boolean;
  pendingSyncCount: number;
  onSyncPending: () => void;
  onOpenLedger: () => void;
}

const NAV_ITEMS = [
  { to: "/court/overview", label: "Court Overview", icon: LayoutDashboard },
  { to: "/court/cause-list", label: "Cause List", icon: FileSpreadsheet },
  { to: "/court/scheduler", label: "Wave Scheduler", icon: Gavel },
  { to: "/court/live-operations", label: "Live Ops", icon: Activity },
  { to: "/legal-aid", label: "Legal Aid", icon: ShieldCheck },
  { to: "/court/intake", label: "Rule Inspector", icon: ShieldCheck },
  { to: "/moharir", label: "Moharir Console", icon: FileCheck2 },
  { to: "/display", label: "Corridor Board", icon: Monitor },
] as const;

export function TopNav({
  isOnline,
  pendingSyncCount,
  onSyncPending,
  onOpenLedger,
}: TopNavProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0b3945] text-white shadow-sm">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <Link to="/" className="flex items-center gap-3 hover:opacity-95">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-teal-400/30 bg-[#0f4c5c] shadow-inner">
            <Scale className="h-5 w-5 text-amber-300" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-white">NyayaTarang</h1>
              <span className="rounded bg-teal-950/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-teal-200 border border-teal-700/60">
                SIDECAR v2026.12
              </span>
            </div>
            <p className="text-[11px] text-teal-100/80">
              Odisha District Courts · Zero-Write Wave &amp; Legal Aid Console
            </p>
          </div>
        </Link>

        <nav className="flex flex-wrap items-center gap-1" aria-label="Role Switcher">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                isActive
                  ? "inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-[#0b3945] shadow-sm"
                  : "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-teal-100 hover:bg-white/10 hover:text-white"
              }
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          {pendingSyncCount > 0 && (
            <button
              type="button"
              onClick={onSyncPending}
              disabled={!isOnline}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/30 disabled:opacity-60"
              title="Pending offline Moharir check-ins waiting to sync"
            >
              <RefreshCw className="h-3 w-3" />
              {pendingSyncCount} Queued
            </button>
          )}

          <span
            className={
              isOnline
                ? "inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200"
                : "inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-200"
            }
          >
            {isOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            {isOnline ? "Gateway Ready" : "Offline Snapshot"}
          </span>

          <button
            type="button"
            onClick={onOpenLedger}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300/30 bg-[#0f4c5c] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
            Honesty Ledger
          </button>
        </div>
      </div>
    </header>
  );
}
