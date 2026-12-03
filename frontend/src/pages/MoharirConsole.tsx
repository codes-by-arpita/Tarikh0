import { useState } from "react";
import { HonestyLedgerBadge } from "../components/HonestyLedgerBadge";
import { MOCK_DEFECT_REPORT } from "../mocks/contractMocks";
import { validatePdf } from "../services/apiClient";
import type { DefectReportResponse } from "../types/contracts";

export function MoharirConsole() {
  const [filename, setFilename] = useState("Case#42_very_long_filename_kruti_dev.pdf");
  const [report, setReport] = useState<DefectReportResponse>(MOCK_DEFECT_REPORT);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function runValidation() {
    setErrorMsg(null);
    try {
      const res = await validatePdf(filename);
      setReport(res.data);
      setOfflineFallback(res.offlineFallback);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "PDF validation failed");
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Moharir Rapid-Assist Console</h2>
          <p className="text-sm text-slate-600">
            Courtyard Standby Check-ins &amp; Orissa District Court e-Filing Rules 2024 Validator
          </p>
        </div>
        <HonestyLedgerBadge mode="LIVE_ENGINE" label="PDFBox 3" />
      </div>

      {offlineFallback && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900">
          Gateway (:8080) unreachable — displaying offline contract mock snapshot.
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-medium text-rose-900">
          {errorMsg}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <label className="block text-sm font-medium text-slate-700" htmlFor="pdf-name">
          Filing PDF Filename to Check
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id="pdf-name"
            value={filename}
            onChange={(e) => setFilename(e.target.value)}
            className="min-w-72 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
          />
          <button
            type="button"
            onClick={runValidation}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Validate e-Filing PDF
          </button>
        </div>

        <div className="space-y-2 pt-2">
          <div className="text-sm font-semibold">
            Status: {report.passed ? "PASSED" : `FAILED (${report.defects.length} defects)`}
          </div>
          {report.defects.map((d, i) => (
            <div key={`${d.code}-${i}`} className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-900">
              <span className="font-bold">{d.code}:</span> {d.message}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
