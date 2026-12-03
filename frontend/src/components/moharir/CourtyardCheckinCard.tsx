import { Search, UserCheck } from "lucide-react";
import { useMemo, useState } from "react";
import type { WaveSlot } from "../../types/contracts";

interface CourtyardCheckinCardProps {
  waveSlots: WaveSlot[];
  standbyCnrs: string[];
  onSubmitCheckin: (params: {
    cnrList: string[];
    partyPresent: boolean;
    witnessPresent: boolean;
  }) => Promise<void>;
}

export function CourtyardCheckinCard({
  waveSlots,
  standbyCnrs,
  onSubmitCheckin,
}: CourtyardCheckinCardProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCnrs, setSelectedCnrs] = useState<string[]>([]);
  const [partyPresent, setPartyPresent] = useState(true);
  const [witnessPresent, setWitnessPresent] = useState(true);

  const filteredSlots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? waveSlots.filter(
          (w) =>
            w.cnr.toLowerCase().includes(q) ||
            w.advocateId.toLowerCase().includes(q) ||
            w.courtId.toLowerCase().includes(q)
        )
      : waveSlots;
    return list.slice(0, 18);
  }, [waveSlots, searchQuery]);

  function toggleCnr(cnr: string) {
    setSelectedCnrs((prev) =>
      prev.includes(cnr) ? prev.filter((item) => item !== cnr) : [...prev, cnr]
    );
  }

  async function handleSubmit() {
    if (selectedCnrs.length === 0) return;
    await onSubmitCheckin({ cnrList: selectedCnrs, partyPresent, witnessPresent });
    setSelectedCnrs([]);
  }

  return (
    <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <UserCheck className="h-4 w-4 text-[#0f4c5c]" />
          <h3 className="text-sm font-semibold text-slate-900">Bulk Courtyard Check-In</h3>
        </div>
        <span className="rounded bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-[#0f4c5c] tabular-nums">
          {standbyCnrs.length} Standby Eligible
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-48">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search CNR, Advocate ID, or Court..."
            className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs focus:border-[#0f4c5c] focus:outline-none"
          />
        </div>

        <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={partyPresent}
            onChange={(e) => setPartyPresent(e.target.checked)}
            className="h-4 w-4 accent-[#0f4c5c]"
          />
          Party Present
        </label>

        <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={witnessPresent}
            onChange={(e) => setWitnessPresent(e.target.checked)}
            className="h-4 w-4 accent-[#0f4c5c]"
          />
          Witness Present
        </label>
      </div>

      <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
        {filteredSlots.map((slot) => {
          const checked = selectedCnrs.includes(slot.cnr);
          const alreadyStandby = standbyCnrs.includes(slot.cnr);
          return (
            <label
              key={slot.slotId}
              className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleCnr(slot.cnr)}
                  className="h-4 w-4 accent-[#0f4c5c]"
                />
                <div>
                  <div className="font-mono font-semibold text-slate-900">{slot.cnr}</div>
                  <div className="text-[11px] text-slate-500">
                    {slot.courtId.replace("_", " ")} · Wave {slot.waveLabel} · {slot.advocateId}
                  </div>
                </div>
              </div>

              {alreadyStandby ? (
                <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800 border border-emerald-200">
                  STANDBY READY
                </span>
              ) : (
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                  {slot.status}
                </span>
              )}
            </label>
          );
        })}
      </div>

      <div className="flex items-center justify-between pt-1">
        <span className="text-xs text-slate-500 tabular-nums">
          {selectedCnrs.length} selected for courtyard check-in
        </span>
        <button
          type="button"
          disabled={selectedCnrs.length === 0}
          onClick={() => void handleSubmit()}
          className="rounded-lg bg-[#0f4c5c] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0a3642] disabled:opacity-45"
        >
          Submit Courtyard Check-In
        </button>
      </div>
    </div>
  );
}
