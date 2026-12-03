import { CheckCircle2, FileCheck2, FileUp, XCircle } from "lucide-react";
import { useRef, useState } from "react";
import type { DefectReportResponse } from "../../types/contracts";

interface PdfDefectValidatorCardProps {
  report: DefectReportResponse;
  onValidate: (target: File | string) => Promise<void>;
}

const EFILING_CHECKLIST = [
  { code: "FILENAME_TOO_LONG", label: "Filename <= 45 characters" },
  { code: "FORBIDDEN_FILENAME_SYMBOL", label: "No forbidden symbols (\" ' # %)" },
  { code: "FONT_STANDARD", label: "Verdana 12-pt / Standard Judicial Typography" },
  { code: "LEGACY_NON_UNICODE_FONT", label: "Unicode Odia (No Kruti Dev / Devlys)" },
  { code: "PAGINATION_CONTINUOUS", label: "Consecutive pagination & PDF/A note" },
];

export function PdfDefectValidatorCard({ report, onValidate }: PdfDefectValidatorCardProps) {
  const [filename, setFilename] = useState(report.filename);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const defectCodes = new Set(report.defects.map((d) => d.code));

  function handleSelectedFile(file: File | undefined) {
    if (!file) return;
    setUploadedFile(file);
    setFilename(file.name);
    void onValidate(file);
  }

  return (
    <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
      <div className="flex items-center gap-2">
        <FileCheck2 className="h-4 w-4 text-[#0f4c5c]" />
        <h3 className="text-sm font-semibold text-slate-900">
          Orissa e-Filing PDF Defect Validator
        </h3>
      </div>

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
            ? "rounded-lg border-2 border-dashed border-[#0f4c5c] bg-teal-50 p-4 text-center"
            : "rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-center"
        }
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf"
          className="hidden"
          onChange={(e) => handleSelectedFile(e.target.files?.[0])}
        />
        <FileUp className="mx-auto h-5 w-5 text-[#0f4c5c]" />
        <p className="mt-1 text-xs font-medium text-slate-700">
          Drop filing PDF here or{" "}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="font-semibold text-[#0f4c5c] underline"
          >
            browse file
          </button>
        </p>
      </div>

      <div className="flex gap-2">
        <input
          value={filename}
          onChange={(e) => {
            setUploadedFile(null);
            setFilename(e.target.value);
          }}
          className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
          aria-label="Filing PDF Filename"
        />
        <button
          type="button"
          onClick={() => void onValidate(uploadedFile ?? filename)}
          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
        >
          Validate
        </button>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs font-semibold">
          <span>
            Result:{" "}
            <span className={report.passed ? "text-emerald-700" : "text-rose-700"}>
              {report.passed ? "PASSED" : `FAILED (${report.defects.length} defects)`}
            </span>
          </span>
          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
            {report.pageCount} pages
          </span>
        </div>

        <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
          {EFILING_CHECKLIST.map((item) => {
            const failed = defectCodes.has(item.code);
            return (
              <div key={item.code} className="flex items-center gap-2 text-[11px]">
                {failed ? (
                  <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                )}
                <span className={failed ? "font-semibold text-rose-900" : "text-slate-700"}>
                  {item.label}
                </span>
              </div>
            );
          })}
        </div>

        {report.defects.map((d, i) => (
          <div
            key={`${d.code}-${i}`}
            className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-[11px] text-rose-900"
          >
            <span className="font-mono font-bold">{d.code}:</span> {d.message}
          </div>
        ))}
      </div>
    </div>
  );
}
