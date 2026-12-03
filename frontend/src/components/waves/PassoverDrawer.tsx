import { AlertTriangle, ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import type { CaseRecord } from "../../types/contracts";

interface PassoverDrawerProps {
  cases: CaseRecord[];
}

export function PassoverDrawer({ cases }: PassoverDrawerProps) {
  const [expanded, setExpanded] = useState(false);
  const passovers = cases.filter((c) => c.readinessStatus !== "READY");

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-slate-50/60"
      >
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-600" />
          <span className="text-sm font-semibold text-slate-900">
            Administrative Pass-Over Gate ({passovers.length} held back)
          </span>
          <span className="hidden text-xs text-slate-500 sm:inline">
            Unserved NSTEP summons, BNSS Sec 35 notice bars &amp; uncured e-Filing defects
          </span>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 text-slate-500" />
        ) : (
          <ChevronDown className="h-4 w-4 text-slate-500" />
        )}
      </button>

      {expanded && (
        <div className="max-h-72 overflow-y-auto border-t border-slate-200 p-3">
          {passovers.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500">
              All cases in this docket cleared the Readiness Gate.
            </p>
          ) : (
            <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
              {passovers.slice(0, 45).map((item) => {
                const isBnss35 = item.readinessStatus === "BLOCKED_BNSS_SEC35";
                return (
                  <div
                    key={item.cnr}
                    className={
                      isBnss35
                        ? "rounded-lg border border-rose-200 bg-rose-50/70 p-2.5 text-xs"
                        : "rounded-lg border border-amber-200 bg-amber-50/60 p-2.5 text-xs"
                    }
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-900">{item.cnr}</span>
                      <span
                        className={
                          isBnss35
                            ? "rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-800"
                            : "rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900"
                        }
                      >
                        {item.readinessStatus}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-700">
                      {item.passoverReason ?? item.summonsSource}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
