import { useCallback, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { HonestyLedgerModal } from "./components/layout/HonestyLedgerModal";
import { TopNav } from "./components/layout/TopNav";
import { countPendingCheckins } from "./lib/indexedDb";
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
import { flushPendingCheckins } from "./services/apiClient";

function AppShell() {
  const location = useLocation();
  const [isOnline, setIsOnline] = useState<boolean>(() => navigator.onLine);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [ledgerOpen, setLedgerOpen] = useState(false);

  const isStandalone =
    location.pathname === "/" ||
    location.pathname === "/login" ||
    location.pathname === "/display";

  const syncNow = useCallback(async () => {
    if (navigator.onLine) {
      await flushPendingCheckins();
    }
    setPendingSyncCount(await countPendingCheckins());
  }, []);

  useEffect(() => {
    void syncNow();

    const onOnline = () => {
      setIsOnline(true);
      void syncNow();
    };
    const onOffline = () => {
      setIsOnline(false);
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
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <TopNav
        isOnline={isOnline}
        pendingSyncCount={pendingSyncCount}
        onSyncPending={() => void syncNow()}
        onOpenLedger={() => setLedgerOpen(true)}
      />

      <main className="mx-auto max-w-[1440px] px-4 py-5">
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
