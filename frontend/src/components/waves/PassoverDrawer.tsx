import { AlertTriangle, ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import { formatReadinessStatus, formatSummonsSource } from "../../lib/formatters";
import type { CaseRecord } from "../../types/contracts";

interface PassoverDrawerProps {
  cases: CaseRecord[];
  onSelectCase?: (record: CaseRecord) => void;
}

export function PassoverDrawer({ cases, onSelectCase }: PassoverDrawerProps) {
  const [expanded, setExpanded] = useState(false);
  const passovers = cases.filter(
    (c) => c.readinessStatus !== "READY" && c.readinessStatus !== "IVR_CONFIRMED"
  );

  return (
    <div className="rounded-lg border border-slate-200 bg-white">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between px-4 py-2.5 text-left hover:bg-slate-50/70"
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
        <div className="max-h-72 overflow-y-auto border-t border-slate-200 divide-y divide-slate-100">
          {passovers.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500">
              All cases in this docket cleared the Readiness Gate.
            </p>
          ) : (
            passovers.map((item) => {
              const isBnss35 = item.readinessStatus === "BLOCKED_BNSS_SEC35";
              return (
                <button
                  key={item.cnr}
                  type="button"
                  onClick={() => onSelectCase?.(item)}
                  className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-2 text-left text-xs hover:bg-slate-50"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-semibold text-slate-900">{item.cnr}</span>
                    <span className="text-slate-500">{item.courtId.replace("_", " ")}</span>
                    <span className="text-slate-700">
                      {item.passoverReason ?? formatSummonsSource(item.summonsSource)}
                    </span>
                  </div>
                  <span
                    className={
                      isBnss35
                        ? "font-semibold text-rose-700"
                        : "font-semibold text-amber-800"
                    }
                  >
                    {formatReadinessStatus(item.readinessStatus)}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
