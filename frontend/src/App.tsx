import { useState } from "react";
import { CorridorDisplayBoard } from "./pages/CorridorDisplayBoard";
import { DlsaIntakeInspector } from "./pages/DlsaIntakeInspector";
import { JudgeWaveConsole } from "./pages/JudgeWaveConsole";
import { MoharirConsole } from "./pages/MoharirConsole";

type RoleTab = "judge" | "dlsa" | "moharir" | "corridor";

const TABS: Array<{ id: RoleTab; label: string }> = [
  { id: "judge", label: "Judge / Bench Clerk" },
  { id: "dlsa", label: "DLSA Intake" },
  { id: "moharir", label: "Moharir Console" },
  { id: "corridor", label: "Corridor Display" },
];

export function App() {
  const [activeTab, setActiveTab] = useState<RoleTab>("judge");

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-slate-900 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight">NyayaTarang</h1>
            <p className="text-xs text-slate-300">
              Zero-Write Legal Aid Triage &amp; Dynamic Wave Sidecar · Odisha District Courts
            </p>
          </div>
          <nav className="flex flex-wrap gap-1.5" aria-label="Role Switcher">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={
                  activeTab === tab.id
                    ? "rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
                    : "rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                }
              >
                {tab.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {activeTab === "judge" && <JudgeWaveConsole />}
        {activeTab === "dlsa" && <DlsaIntakeInspector />}
        {activeTab === "moharir" && <MoharirConsole />}
        {activeTab === "corridor" && <CorridorDisplayBoard />}
      </main>
    </div>
  );
}

export default App;
