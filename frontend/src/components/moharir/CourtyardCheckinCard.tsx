import { CheckCircle2, History, Search, UserCheck } from "lucide-react";
import { useMemo, useState } from "react";
import type { WaveLabel, WaveSlot } from "../../types/contracts";

export interface CheckinHistoryItem {
  id: string;
  cnrs: string[];
  partyPresent: boolean;
  witnessPresent: boolean;
  standbyCount: number;
  queuedOffline: boolean;
  timestamp: string;
}

interface CourtyardCheckinCardProps {
  waveSlots: WaveSlot[];
  standbyCnrs: string[];
  busy: boolean;
  history: CheckinHistoryItem[];
  onSubmitCheckin: (params: {
    cnrList: string[];
    partyPresent: boolean;
    witnessPresent: boolean;
  }) => Promise<void>;
}

const COURTS = Array.from({ length: 10 }, (_, idx) => `COURT_${String(idx + 1).padStart(2, "0")}`);
const WAVES: WaveLabel[] = ["10:30", "11:30", "12:30", "14:00", "15:00", "16:00"];

export function CourtyardCheckinCard({
  waveSlots,
  standbyCnrs,
  busy,
  history,
  onSubmitCheckin,
}: CourtyardCheckinCardProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [courtFilter, setCourtFilter] = useState("ALL");
  const [waveFilter, setWaveFilter] = useState("ALL");
  const [attendanceFilter, setAttendanceFilter] = useState("ALL");

  const [selectedCnrs, setSelectedCnrs] = useState<string[]>([]);
  const [partyPresent, setPartyPresent] = useState(true);
  const [witnessPresent, setWitnessPresent] = useState(true);

  const standbySet = useMemo(() => new Set(standbyCnrs), [standbyCnrs]);

  const counts = useMemo(() => {
    let present = 0;
    let absent = 0;
    let awaiting = 0;
    for (const s of waveSlots) {
      if (standbySet.has(s.cnr)) present++;
      else if (s.status === "ADJOURNED") absent++;
      else awaiting++;
    }
    return { present, absent, awaiting };
  }, [waveSlots, standbySet]);

  const filteredSlots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return waveSlots
      .filter((w) => {
        const qMatch =
          !q ||
          w.cnr.toLowerCase().includes(q) ||
          w.advocateId.toLowerCase().includes(q) ||
          w.courtId.toLowerCase().includes(q);
        const cMatch = courtFilter === "ALL" || w.courtId === courtFilter;
        const wMatch = waveFilter === "ALL" || w.waveLabel === waveFilter;
        const isPresent = standbySet.has(w.cnr);
        const isAbsent = w.status === "ADJOURNED";
        const aMatch =
          attendanceFilter === "ALL"
            ? true
            : attendanceFilter === "PRESENT"
              ? isPresent
              : attendanceFilter === "ABSENT"
                ? isAbsent
                : !isPresent && !isAbsent;
        return qMatch && cMatch && wMatch && aMatch;
      })
      .slice(0, 40);
  }, [waveSlots, searchQuery, courtFilter, waveFilter, attendanceFilter, standbySet]);

  function toggleCnr(cnr: string) {
    setSelectedCnrs((prev) =>
      prev.includes(cnr) ? prev.filter((item) => item !== cnr) : [...prev, cnr]
    );
  }

  async function handleBulkSubmit() {
    if (selectedCnrs.length === 0 || busy) return;
    await onSubmitCheckin({ cnrList: selectedCnrs, partyPresent, witnessPresent });
    setSelectedCnrs([]);
  }

  return (
    <div className="space-y-4">
      {/* Attendance Summaries */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-[11px] font-medium text-slate-500">Present / Standby Ready</div>
          <div className="mt-0.5 text-xl font-bold text-emerald-700 tabular-nums">
            {counts.present}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-[11px] font-medium text-slate-500">Awaiting Participants</div>
          <div className="mt-0.5 text-xl font-bold text-amber-700 tabular-nums">
            {counts.awaiting}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-[11px] font-medium text-slate-500">Absent / Adjourned</div>
          <div className="mt-0.5 text-xl font-bold text-slate-700 tabular-nums">
            {counts.absent}
          </div>
        </div>
      </div>

      {/* Filters & Bulk Controls */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-[#0f4c5c]" />
            <h3 className="text-sm font-semibold text-slate-900">
              Courtyard Attendance &amp; Standby Check-In
            </h3>
          </div>
          <span className="rounded bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-[#0f4c5c] tabular-nums">
            {standbyCnrs.length} Synced to Live Ops
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="relative flex-1 min-w-48">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search CNR or Advocate ID..."
              className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs focus:border-[#0f4c5c] focus:outline-none"
            />
          </div>

          <select
            value={courtFilter}
            onChange={(e) => setCourtFilter(e.target.value)}
            aria-label="Filter by Courtroom"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
          >
            <option value="ALL">All Courts</option>
            {COURTS.map((c) => (
              <option key={c} value={c}>
                {c.replace("_", " ")}
              </option>
            ))}
          </select>

          <select
            value={waveFilter}
            onChange={(e) => setWaveFilter(e.target.value)}
            aria-label="Filter by Wave"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono"
          >
            <option value="ALL">All Waves</option>
            {WAVES.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>

          <select
            value={attendanceFilter}
            onChange={(e) => setAttendanceFilter(e.target.value)}
            aria-label="Filter by Attendance"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
          >
            <option value="ALL">All Attendance</option>
            <option value="PRESENT">Present / Standby</option>
            <option value="AWAITING">Awaiting</option>
            <option value="ABSENT">Absent</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-y border-slate-100 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={partyPresent}
                onChange={(e) => setPartyPresent(e.target.checked)}
                className="h-4 w-4 accent-[#0f4c5c]"
              />
              Party Present
            </label>
            <label className="inline-flex items-center gap-1.5 font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={witnessPresent}
                onChange={(e) => setWitnessPresent(e.target.checked)}
                className="h-4 w-4 accent-[#0f4c5c]"
              />
              Witness Present
            </label>
          </div>

          <button
            type="button"
            disabled={selectedCnrs.length === 0 || busy}
            onClick={() => void handleBulkSubmit()}
            className="rounded-lg bg-[#0f4c5c] px-3.5 py-1.5 font-semibold text-white hover:bg-[#0a3642] disabled:opacity-45"
          >
            {busy ? "Submitting..." : `Bulk Check-In (${selectedCnrs.length})`}
          </button>
        </div>

        {/* Compact Case Table */}
        <div className="max-h-80 overflow-auto rounded-lg border border-slate-200">
          {filteredSlots.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500">
              No cases match the current attendance filters.
            </p>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500">
                <tr>
                  <th className="w-8 px-3 py-2" />
                  <th className="px-3 py-2">CNR Number</th>
                  <th className="px-3 py-2">Court</th>
                  <th className="px-3 py-2">Advocate</th>
                  <th className="px-3 py-2">Wave</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSlots.map((slot) => {
                  const checked = selectedCnrs.includes(slot.cnr);
                  const alreadyStandby = standbySet.has(slot.cnr);
                  return (
                    <tr key={slot.slotId} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={alreadyStandby}
                          onChange={() => toggleCnr(slot.cnr)}
                          className="h-4 w-4 accent-[#0f4c5c] disabled:opacity-40"
                          aria-label={`Select ${slot.cnr}`}
                        />
                      </td>
                      <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                        {slot.cnr}
                      </td>
                      <td className="px-3 py-2 text-slate-700">
                        {slot.courtId.replace("_", " ")}
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-700">{slot.advocateId}</td>
                      <td className="px-3 py-2 font-mono text-slate-700">{slot.waveLabel}</td>
                      <td className="px-3 py-2">
                        {alreadyStandby ? (
                          <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                            <CheckCircle2 className="h-3 w-3" /> STANDBY ELIGIBLE
                          </span>
                        ) : (
                          <span className="rounded bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900 border border-amber-200">
                            AWAITING
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          disabled={busy || alreadyStandby}
                          onClick={() =>
                            void onSubmitCheckin({
                              cnrList: [slot.cnr],
                              partyPresent,
                              witnessPresent,
                            })
                          }
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40"
                        >
                          {alreadyStandby ? "Checked In" : "Check In"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Recent Check-in History */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-2">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-[#0f4c5c]" />
          <h3 className="text-sm font-semibold text-slate-900">Recent Check-In History</h3>
        </div>
        {history.length === 0 ? (
          <p className="text-xs text-slate-500">
            No courtyard check-ins submitted in this session yet.
          </p>
        ) : (
          <div className="max-h-40 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
            {history.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-mono font-semibold text-slate-900">
                    {item.cnrs.join(", ")}
                  </span>{" "}
                  · {item.partyPresent ? "Party" : "No Party"} /{" "}
                  {item.witnessPresent ? "Witness" : "No Witness"}{" "}
                  {item.queuedOffline && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                      QUEUED OFFLINE
                    </span>
                  )}
                </div>
                <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                  {new Date(item.timestamp).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
