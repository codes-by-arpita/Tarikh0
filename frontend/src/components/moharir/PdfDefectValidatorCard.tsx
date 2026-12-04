import {
  CheckCircle2,
  Download,
  FileCheck2,
  FileUp,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { DefectReportResponse } from "../../types/contracts";

interface PdfDefectValidatorCardProps {
  report: DefectReportResponse;
  busy: boolean;
  hasValidated: boolean;
  onValidate: (target: File | string) => Promise<void>;
}

const EFILING_CHECKLIST = [
  { code: "FILENAME_TOO_LONG", label: "Filename <= 45 characters" },
  { code: "FORBIDDEN_FILENAME_SYMBOL", label: "No forbidden symbols (\" ' # %)" },
  { code: "FONT_STANDARD", label: "Verdana 12-pt / Standard Judicial Typography" },
  { code: "LEGACY_NON_UNICODE_FONT", label: "Unicode Odia (No Kruti Dev / Devlys)" },
  { code: "PAGINATION_CONTINUOUS", label: "Consecutive pagination & PDF/A note" },
];

function suggestedFix(code: string): string {
  if (code === "FILENAME_TOO_LONG") return "Rename file to <= 45 chars (e.g., CrlMisc_42_2026.pdf).";
  if (code === "FORBIDDEN_FILENAME_SYMBOL") return "Remove #, %, ', or \" characters from filename.";
  if (code === "LEGACY_NON_UNICODE_FONT") return "Re-export document using Unicode Odia (Noto Sans Oriya) + Verdana 12pt.";
  return "Ensure consecutive page numbers and PDF/A export before e-Filing upload.";
}

export function PdfDefectValidatorCard({
  report,
  busy,
  hasValidated,
  onValidate,
}: PdfDefectValidatorCardProps) {
  const [filename, setFilename] = useState(report.filename);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setFilename(report.filename);
  }, [report.filename]);

  const defectCodes = new Set(report.defects.map((d) => d.code));

  function handleSelectedFile(file: File | undefined) {
    if (!file) return;
    setLocalError(null);
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setLocalError(`"${file.name}" is not a PDF file. Please upload a .pdf filing document.`);
      return;
    }
    if (file.size === 0) {
      setLocalError(`"${file.name}" is empty (0 bytes) and cannot be validated.`);
      return;
    }
    setUploadedFile(file);
    setFilename(file.name);
    void onValidate(file);
  }

  function downloadReport() {
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `defect-report-${report.filename.replaceAll(/[^a-zA-Z0-9_-]/g, "_")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileCheck2 className="h-4 w-4 text-[#0f4c5c]" />
          <h3 className="text-sm font-semibold text-slate-900">
            Orissa District Court e-Filing Rules 2024 — PDF Defect Validator
          </h3>
        </div>

        <span
          className={
            busy || !hasValidated
              ? "rounded border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[13px] font-bold text-amber-900"
              : report.passed
                ? "rounded border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[13px] font-bold text-emerald-800"
                : "rounded border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[13px] font-bold text-rose-800"
          }
        >
          {busy
            ? "Validation Pending..."
            : !hasValidated
              ? "Validation Pending (Sample Preview)"
              : report.passed
                ? "PASSED"
                : `DEFECTS FOUND (${report.defects.length})`}
        </span>
      </div>

      {localError && (
        <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-900">
          {localError}
        </div>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleSelectedFile(e.dataTransfer.files?.[0]);
        }}
        className={
          dragging
            ? "rounded-lg border-2 border-dashed border-[#0f4c5c] bg-teal-50 p-5 text-center"
            : "rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5 text-center"
        }
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf"
          className="hidden"
          onChange={(e) => handleSelectedFile(e.target.files?.[0])}
        />
        <FileUp className="mx-auto h-6 w-6 text-[#0f4c5c]" />
        <p className="mt-1.5 text-xs font-medium text-slate-700">
          Drag and drop filing PDF here, or{" "}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="font-semibold text-[#0f4c5c] underline"
          >
            {uploadedFile ? "replace document" : "browse PDF file"}
          </button>
        </p>
        {uploadedFile && (
          <p className="mt-1 font-mono text-[13px] text-slate-500">
            Selected: {uploadedFile.name} ({Math.max(1, Math.round(uploadedFile.size / 1024))} KB)
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          value={filename}
          onChange={(e) => {
            setUploadedFile(null);
            setFilename(e.target.value);
          }}
          className="min-w-64 flex-1 rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
          aria-label="Filing PDF Filename"
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => void onValidate(uploadedFile ?? filename)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c5c] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0a3642] disabled:opacity-50"
        >
          <RefreshCw className={busy ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
          {busy ? "Validating..." : "Revalidate PDF"}
        </button>
        <button
          type="button"
          onClick={downloadReport}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
        >
          <Download className="h-3.5 w-3.5" />
          Download Defect Report
        </button>
      </div>

      {/* Checklist & Structured Defect Report */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="text-[13px] font-bold uppercase tracking-wider text-slate-500">
            5-Point e-Filing Checklist ({report.pageCount} pages)
          </div>
          {EFILING_CHECKLIST.map((item) => {
            const failed = defectCodes.has(item.code);
            return (
              <div key={item.code} className="flex items-center gap-2 text-xs py-0.5">
                {failed ? (
                  <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                )}
                <span className={failed ? "font-semibold text-rose-900" : "text-slate-700"}>
                  {item.label}
                </span>
              </div>
            );
          })}
        </div>

        <div className="lg:col-span-7 space-y-2">
          <div className="text-[13px] font-bold uppercase tracking-wider text-slate-500">
            Structured Defect Report
          </div>
          {report.defects.length === 0 ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
              No e-Filing defects detected. Document is ready for CIS filing upload.
            </div>
          ) : (
            <div className="space-y-2">
              {report.defects.map((d, i) => (
                <div
                  key={`${d.code}-${i}`}
                  className="rounded-lg border border-rose-200 bg-rose-50/70 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-rose-900">{d.code}</span>
                    <span className="rounded bg-white px-1.5 py-0.5 font-mono text-xs font-semibold text-slate-700 border border-rose-200">
                      {d.pageNumber ? `Page ${d.pageNumber}` : "Filename / Metadata"}
                    </span>
                  </div>
                  <p className="text-rose-950">{d.message}</p>
                  <p className="text-[13px] font-medium text-[#0f4c5c]">
                    Suggested Fix: {suggestedFix(d.code)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
