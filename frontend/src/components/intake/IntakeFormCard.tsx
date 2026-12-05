import { Scale, ShieldCheck } from "lucide-react";
import type { IntakeEvaluationRequest } from "../../types/contracts";

interface IntakeFormCardProps {
  formState: IntakeEvaluationRequest;
  busy: boolean;
  onChange: (next: IntakeEvaluationRequest) => void;
  onOpenPlaModal: () => void;
  onSubmit: () => void;
}

export function IntakeFormCard({
  formState,
  busy,
  onChange,
  onOpenPlaModal,
  onSubmit,
}: IntakeFormCardProps) {
  return (
    <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
      <h3 className="text-sm font-semibold text-slate-900">Applicant &amp; Offence Inputs</h3>

      <div className="grid grid-cols-2 gap-2.5 text-xs">
        <div>
          <label className="block font-medium text-slate-700 mb-1" htmlFor="intake-channel">
            Channel
          </label>
          <select
            id="intake-channel"
            value={formState.channel}
            onChange={(e) =>
              onChange({
                ...formState,
                channel: e.target.value as IntakeEvaluationRequest["channel"],
              })
            }
            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
          >
            <option value="FRONT_OFFICE">FRONT_OFFICE</option>
            <option value="IVR">IVR</option>
            <option value="ESEWA">ESEWA</option>
          </select>
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1" htmlFor="intake-lang">
            Language
          </label>
          <select
            id="intake-lang"
            value={formState.language}
            onChange={(e) =>
              onChange({
                ...formState,
                language: e.target.value as IntakeEvaluationRequest["language"],
              })
            }
            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
          >
            <option value="or">Odia (or)</option>
            <option value="sat">Santali (sat)</option>
            <option value="en">English (en)</option>
          </select>
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1" htmlFor="intake-age">
            Age
          </label>
          <input
            id="intake-age"
            type="number"
            value={formState.age ?? ""}
            onChange={(e) => {
              const raw = e.target.value;
              const num = raw === "" ? undefined : Number(raw);
              onChange({ ...formState, age: num !== undefined && !Number.isNaN(num) ? num : undefined });
            }}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 tabular-nums"
          />
        </div>
        <div>
          <label className="block font-medium text-slate-700 mb-1" htmlFor="intake-income">
            Annual Income (₹)
          </label>
          <input
            id="intake-income"
            type="number"
            value={formState.annualIncome ?? ""}
            onChange={(e) => {
              const raw = e.target.value;
              const num = raw === "" ? undefined : Number(raw);
              onChange({
                ...formState,
                annualIncome: num !== undefined && !Number.isNaN(num) ? num : undefined,
              });
            }}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 tabular-nums"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="intake-text">
          Intake Narrative (Odia / Santali / English)
        </label>
        <textarea
          id="intake-text"
          rows={3}
          value={formState.text}
          onChange={(e) => onChange({ ...formState, text: e.target.value })}
          className="w-full rounded-lg border border-slate-300 p-2.5 text-xs leading-relaxed focus:border-[#0f4c5c] focus:outline-none"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={onOpenPlaModal}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
        >
          <Scale className="h-3.5 w-3.5" />
          PLA Sec 22E Consent Modal
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={onSubmit}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c5c] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0a3642] disabled:opacity-50"
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          Run Nipun-Safe &amp; 5-Gate Check
        </button>
      </div>
    </div>
  );
}
