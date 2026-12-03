import { Clock, Radio, UserCheck, X, Zap } from "lucide-react";
import { useState } from "react";
import type { DisruptionRequest } from "../../types/contracts";

interface ChaosControlPanelProps {
  busy: boolean;
  standbyEligibleCnrs: string[];
  pulledStandbyCnr: string | null;
  solveTimeMs: number;
  onDisrupt: (request: DisruptionRequest) => void;
}

export function ChaosControlPanel({
  busy,
  standbyEligibleCnrs,
  pulledStandbyCnr,
  solveTimeMs,
  onDisrupt,
}: ChaosControlPanelProps) {
  const [standbyModalOpen, setStandbyModalOpen] = useState(false);

  return (
    <>
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-[#0f4c5c]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Mid-Day Chaos &amp; Standby Controls
              </h3>
              {pulledStandbyCnr && (
                <span className="rounded bg-teal-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#0f4c5c]">
                  Pulled {pulledStandbyCnr} in {solveTimeMs} ms
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Re-optimizes afternoon waves while keeping notified morning rural waves locked.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                onDisrupt({
                  disruptionType: "HRMS_RESCHEDULE",
                  courtId: "COURT_01",
                  deltaMin: 20,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
            >
              <Radio className="h-3.5 w-3.5" />
              Inject HRMS Police Reschedule
              <span className="rounded bg-amber-200/70 px-1 py-0.2 text-[9px] font-bold">
                SANDBOX ADAPTER
              </span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                onDisrupt({
                  disruptionType: "OVERRUN",
                  courtId: "COURT_03",
                  deltaMin: 25,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              <Clock className="h-3.5 w-3.5 text-rose-600" />
              Bail Overrun +25 min (Court 3)
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => setStandbyModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c5c] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0a3642] disabled:opacity-50"
            >
              <UserCheck className="h-3.5 w-3.5" />
              Early Wave Finish (Court 2) → Pull Standby
            </button>
          </div>
        </div>
      </div>

      {standbyModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="standby-modal-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h3 id="standby-modal-title" className="text-sm font-semibold text-slate-900">
                Select Moharir-Checked Standby Case
              </h3>
              <button
                type="button"
                onClick={() => setStandbyModalOpen(false)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4 space-y-2">
              <p className="text-xs text-slate-600">
                Only courtyard cases checked in by a Moharir with parties/witnesses present appear
                here.
              </p>
              {standbyEligibleCnrs.length === 0 ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  No Moharir courtyard check-ins logged yet. Check in cases on the Moharir Console
                  or pull the default courtyard standby slot.
                  <button
                    type="button"
                    onClick={() => {
                      setStandbyModalOpen(false);
                      onDisrupt({
                        disruptionType: "EARLY_FINISH",
                        courtId: "COURT_02",
                        deltaMin: -20,
                      });
                    }}
                    className="mt-2 block w-full rounded-lg bg-[#0f4c5c] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0a3642]"
                  >
                    Pull Next Available Standby Slot
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {standbyEligibleCnrs.map((cnr) => (
                    <button
                      key={cnr}
                      type="button"
                      onClick={() => {
                        setStandbyModalOpen(false);
                        onDisrupt({
                          disruptionType: "EARLY_FINISH",
                          courtId: "COURT_02",
                          deltaMin: -20,
                          affectedCnr: cnr,
                        });
                      }}
                      className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left text-xs hover:border-[#0f4c5c] hover:bg-teal-50/40"
                    >
                      <span className="font-mono font-semibold text-slate-900">{cnr}</span>
                      <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        Courtyard Present → Pull
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
