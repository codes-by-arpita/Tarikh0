import {
  Activity,
  FileCheck2,
  FileSpreadsheet,
  Gavel,
  LayoutDashboard,
  Menu,
  Monitor,
  RefreshCw,
  Scale,
  ShieldCheck,
  X,
} from "lucide-react";
import { useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";

interface DashboardSidebarProps {
  isOnline: boolean;
  gatewayStatusLabel?: string;
  pendingSyncCount: number;
  onSyncPending: () => void;
  onOpenLedger: () => void;
}

const COURT_ITEMS = [
  { to: "/court", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/court/cause-list", label: "Cause list", icon: FileSpreadsheet, end: false },
  { to: "/court/scheduler", label: "Wave scheduler", icon: Gavel, end: false },
  { to: "/court/live-operations", label: "Live operations", icon: Activity, end: false },
] as const;

const LEGAL_AID_ITEMS = [
  { to: "/legal-aid", label: "Legal aid", icon: ShieldCheck },
  { to: "/court/intake", label: "Rule inspector", icon: Scale },
  { to: "/moharir", label: "Moharir", icon: FileCheck2 },
] as const;

export function getBreadcrumbForPath(pathname: string): string {
  if (pathname === "/court" || pathname === "/court/overview") return "Court operations / Overview";
  if (pathname === "/court/cause-list") return "Court operations / Cause list";
  if (pathname === "/court/scheduler") return "Court operations / Wave scheduler";
  if (pathname === "/court/live-operations") return "Court operations / Live operations";
  if (pathname === "/legal-aid") return "Legal assistance / Legal aid";
  if (pathname === "/court/intake") return "Legal assistance / Rule inspector";
  if (pathname === "/moharir") return "Legal assistance / Moharir";
  return "Tarikh'0' Workspace";
}

export function DashboardSidebar({
  isOnline,
  gatewayStatusLabel,
  pendingSyncCount,
  onSyncPending,
  onOpenLedger,
}: DashboardSidebarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  const navContent = (
    <div className="flex h-full flex-col bg-[#0D3B44] text-slate-100">
      {/* Brand */}
      <div className="flex items-center justify-between px-5 py-5">
        <Link
          to="/"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2.5 text-white hover:opacity-90"
        >
          <Scale className="h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
          <div className="leading-tight">
            <span className="block font-serif text-lg font-bold tracking-tight">Tarikh'0'</span>
            <span className="block text-xs font-medium text-teal-200/80">
              Odisha District Courts
            </span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded p-1 text-teal-200 hover:bg-white/10 lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-2" aria-label="Workspace Navigation">
        <div>
          <div className="px-3 pb-2 text-[13px] font-semibold uppercase tracking-wider text-teal-200/70">
            Court Operations
          </div>
          <div className="space-y-1">
            {COURT_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  isActive || (to === "/court" && location.pathname === "/court/overview")
                    ? "flex items-center gap-3 rounded-md bg-white/15 px-3 py-2 text-sm font-semibold text-white"
                    : "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-teal-100/85 hover:bg-white/8 hover:text-white"
                }
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            ))}
          </div>
        </div>

        <div>
          <div className="px-3 pb-2 text-[13px] font-semibold uppercase tracking-wider text-teal-200/70">
            Legal Assistance
          </div>
          <div className="space-y-1">
            {LEGAL_AID_ITEMS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  isActive
                    ? "flex items-center gap-3 rounded-md bg-white/15 px-3 py-2 text-sm font-semibold text-white"
                    : "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-teal-100/85 hover:bg-white/8 hover:text-white"
                }
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            ))}
          </div>
        </div>

        <div className="border-t border-teal-800/70 pt-4">
          <NavLink
            to="/display"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-teal-100/85 hover:bg-white/8 hover:text-white"
          >
            <Monitor className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Corridor display</span>
          </NavLink>
        </div>
      </nav>

      {/* Bottom Gateway & Honesty Ledger */}
      <div className="border-t border-teal-800/70 px-4 py-4 space-y-2.5 text-xs">
        {pendingSyncCount > 0 && (
          <button
            type="button"
            onClick={onSyncPending}
            disabled={!isOnline}
            className="flex w-full items-center justify-between rounded bg-amber-500/20 px-2.5 py-1.5 font-medium text-amber-200 hover:bg-amber-500/30 disabled:opacity-60"
          >
            <span className="inline-flex items-center gap-1.5">
              <RefreshCw className="h-3.5 w-3.5" />
              Sync {pendingSyncCount} queued
            </span>
          </button>
        )}

        <div className="flex items-center gap-2 text-teal-100/90">
          <span
            className={
              isOnline ? "h-2 w-2 rounded-full bg-emerald-400" : "h-2 w-2 rounded-full bg-amber-400"
            }
          />
          <span>{gatewayStatusLabel ?? (isOnline ? "Gateway connected" : "Offline snapshot")}</span>
        </div>

        <button
          type="button"
          onClick={onOpenLedger}
          className="block w-full text-left text-sm font-medium text-white hover:text-amber-200"
        >
          Honesty Ledger
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Header Trigger */}
      <div className="flex items-center justify-between border-b border-slate-200 bg-[#0D3B44] px-4 py-3 text-white lg:hidden">
        <Link to="/" className="flex items-center gap-2">
          <Scale className="h-5 w-5 text-amber-300" />
          <span className="font-serif text-lg font-bold">Tarikh'0'</span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="rounded p-1.5 text-teal-100 hover:bg-white/10"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>
      </div>

      {/* Desktop Static Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-60 lg:overflow-y-auto">
        {navContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 shadow-xl">{navContent}</div>
          <div
            className="flex-1 bg-slate-950/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}
    </>
  );
}
