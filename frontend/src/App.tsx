import { useCallback, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import {
  DashboardSidebar,
  getBreadcrumbForPath,
} from "./components/layout/DashboardSidebar";
import { HonestyLedgerModal } from "./components/layout/HonestyLedgerModal";
import { countPendingCheckins } from "./lib/indexedDb";
import { reportBrowserOnline, useGatewayStatus } from "./lib/gatewayStatus";
import { CauseListManagementPage } from "./pages/CauseListManagementPage";
import { CorridorDisplayBoard } from "./pages/CorridorDisplayBoard";
import { DlsaIntakeInspector } from "./pages/DlsaIntakeInspector";
import { JudgeOverviewDashboard } from "./pages/JudgeOverviewDashboard";
import { LandingPage } from "./pages/LandingPage";
import { LegalAidIntakePage } from "./pages/LegalAidIntakePage";
import { LiveCourtOperationsPage } from "./pages/LiveCourtOperationsPage";
import { MoharirConsole } from "./pages/MoharirConsole";
import { WaveSchedulerPage } from "./pages/WaveSchedulerPage";
import { WorkspaceAccessPage } from "./pages/WorkspaceAccessPage";
import { flushPendingCheckins, probeGatewayHealth } from "./services/apiClient";

function AppShell() {
  const location = useLocation();
  const gateway = useGatewayStatus();
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [ledgerOpen, setLedgerOpen] = useState(false);

  const isStandalone =
    location.pathname === "/" ||
    location.pathname === "/login" ||
    location.pathname === "/display";

  const syncNow = useCallback(async () => {
    const reachable = await probeGatewayHealth();
    if (navigator.onLine && reachable) {
      await flushPendingCheckins();
    }
    setPendingSyncCount(await countPendingCheckins());
  }, []);

  useEffect(() => {
    void syncNow();

    const onOnline = () => {
      reportBrowserOnline(true);
      void syncNow();
    };
    const onOffline = () => {
      reportBrowserOnline(false);
      void countPendingCheckins().then(setPendingSyncCount);
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [syncNow]);

  if (isStandalone) {
    return (
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<WorkspaceAccessPage />} />
        <Route path="/display" element={<CorridorDisplayBoard />} />
      </Routes>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#1A262B] lg:flex-row">
      <DashboardSidebar
        isOnline={gateway.browserOnline && gateway.gatewayReachable}
        gatewayStatusLabel={
          !gateway.browserOnline
            ? "Offline snapshot"
            : gateway.gatewayReachable
              ? "Gateway connected"
              : "Gateway unreachable"
        }
        pendingSyncCount={pendingSyncCount}
        onSyncPending={() => void syncNow()}
        onOpenLedger={() => setLedgerOpen(true)}
      />

      <div className="flex min-w-0 flex-1 flex-col bg-white lg:pl-60">
        <div className="hidden border-b border-slate-200 px-8 py-3 text-xs font-medium text-slate-500 lg:flex lg:items-center lg:justify-between">
          <span>{getBreadcrumbForPath(location.pathname)}</span>
          <span className="text-slate-400">Odisha District Courts</span>
        </div>

        <main className="mx-auto w-full max-w-[1160px] flex-1 px-5 py-6 sm:px-8">
          <Routes>
            <Route path="/court" element={<JudgeOverviewDashboard />} />
            <Route path="/court/overview" element={<JudgeOverviewDashboard />} />
            <Route path="/court/cause-list" element={<CauseListManagementPage />} />
            <Route path="/court/scheduler" element={<WaveSchedulerPage />} />
            <Route path="/court/live-operations" element={<LiveCourtOperationsPage />} />
            <Route path="/legal-aid" element={<LegalAidIntakePage />} />
            <Route path="/moharir" element={<MoharirConsole />} />
            <Route path="/court/waves" element={<Navigate to="/court/scheduler" replace />} />
            <Route path="/court/intake" element={<DlsaIntakeInspector />} />
            <Route path="/court/moharir" element={<Navigate to="/moharir" replace />} />
            <Route path="/court/display" element={<Navigate to="/display" replace />} />
            <Route path="/waves" element={<Navigate to="/court/scheduler" replace />} />
            <Route path="/intake" element={<Navigate to="/court/intake" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>

      <HonestyLedgerModal open={ledgerOpen} onClose={() => setLedgerOpen(false)} />
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}

export default App;
