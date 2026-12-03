import { Download, FileUp, Play, Sparkles } from "lucide-react";
import { useRef, useState } from "react";

interface CisUploadBarProps {
  busy: boolean;
  docketId: string;
  courtFilter: string;
  tierFilter: string;
  pdfUrl: string;
  onCourtFilterChange: (value: string) => void;
  onTierFilterChange: (value: string) => void;
  onUploadFile: (file: File) => void;
  onLoadKhordha300: () => void;
  onOptimize: () => void;
}

const COURTS = Array.from({ length: 10 }, (_, idx) => `COURT_${String(idx + 1).padStart(2, "0")}`);

export function CisUploadBar({
  busy,
  docketId,
  courtFilter,
  tierFilter,
  pdfUrl,
  onCourtFilterChange,
  onTierFilterChange,
  onUploadFile,
  onLoadKhordha300,
  onOptimize,
}: CisUploadBarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  function handleFiles(files: FileList | null) {
    if (files && files[0]) {
      onUploadFile(files[0]);
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
          className={
            dragging
              ? "flex flex-wrap items-center gap-2 rounded-lg border-2 border-dashed border-[#0f4c5c] bg-teal-50 px-3 py-2"
              : "flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-3 py-2"
          }
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.pdf"
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            <FileUp className="h-3.5 w-3.5 text-[#0f4c5c]" />
            Upload CIS CSV / PDF
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={onLoadKhordha300}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-[#0f4c5c] hover:bg-teal-100 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Load Khordha 300-Case Complex
          </button>
          <span className="hidden text-[11px] text-slate-500 xl:inline">
            or drop CIS export here
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="court-filter">
            Courtroom Filter
          </label>
          <select
            id="court-filter"
            value={courtFilter}
            onChange={(e) => onCourtFilterChange(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-[#0f4c5c] focus:outline-none"
          >
            <option value="FOCUSED_2">Courts 1–2 (Fast View)</option>
            <option value="ALL">All 10 Courts (Compact)</option>
            {COURTS.map((c) => (
              <option key={c} value={c}>
                {c.replace("_", " ")}
              </option>
            ))}
          </select>

          <label className="sr-only" htmlFor="tier-filter">
            Priority Tier Filter
          </label>
          <select
            id="tier-filter"
            value={tierFilter}
            onChange={(e) => onTierFilterChange(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-[#0f4c5c] focus:outline-none"
          >
            <option value="ALL">All Priority Tiers</option>
            <option value="1">Tier 1 (Custody / Bail)</option>
            <option value="2">Tier 2 (Evidence / Senior)</option>
            <option value="3">Tier 3 (Routine)</option>
          </select>

          <button
            type="button"
            disabled={busy}
            onClick={onOptimize}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c5c] px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-[#0a3642] disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            Optimize Waves
          </button>

          <a
            href={pdfUrl || `/api/dockets/${encodeURIComponent(docketId)}/pdf`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Cause-List PDF
          </a>
        </div>
      </div>
    </div>
  );
}
