import { useCallback, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { HonestyLedgerModal } from "./components/layout/HonestyLedgerModal";
import { TopNav } from "./components/layout/TopNav";
import { countPendingCheckins } from "./lib/indexedDb";
import { CorridorDisplayBoard } from "./pages/CorridorDisplayBoard";
import { DlsaIntakeInspector } from "./pages/DlsaIntakeInspector";
import { JudgeWaveConsole } from "./pages/JudgeWaveConsole";
import { MoharirConsole } from "./pages/MoharirConsole";
import { flushPendingCheckins } from "./services/apiClient";

export function App() {
  const [isOnline, setIsOnline] = useState<boolean>(() => navigator.onLine);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [displayFullscreen, setDisplayFullscreen] = useState(false);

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

  return (
    <BrowserRouter>
      <div className="min-h-screen bg-slate-50 text-slate-900">
        {!displayFullscreen && (
          <TopNav
            isOnline={isOnline}
            pendingSyncCount={pendingSyncCount}
            onSyncPending={() => void syncNow()}
            onOpenLedger={() => setLedgerOpen(true)}
          />
        )}

        <main className={displayFullscreen ? "" : "mx-auto max-w-[1440px] px-4 py-5"}>
          <Routes>
            <Route path="/waves" element={<JudgeWaveConsole />} />
            <Route path="/intake" element={<DlsaIntakeInspector />} />
            <Route path="/moharir" element={<MoharirConsole />} />
            <Route
              path="/display"
              element={
                <CorridorDisplayBoard
                  fullscreen={displayFullscreen}
                  onToggleFullscreen={() => setDisplayFullscreen((p) => !p)}
                />
              }
            />
            <Route path="*" element={<Navigate to="/waves" replace />} />
          </Routes>
        </main>

        <HonestyLedgerModal open={ledgerOpen} onClose={() => setLedgerOpen(false)} />
      </div>
    </BrowserRouter>
  );
}

export default App;
