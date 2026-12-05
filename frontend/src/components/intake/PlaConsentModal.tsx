import { AlertTriangle, CheckSquare, X } from "lucide-react";
import { useEffect, useState } from "react";

interface PlaConsentModalProps {
  open: boolean;
  onClose: () => void;
  onConfirmConsent: () => void;
}

const FORUM_ROWS = [
  {
    forum: "Permanent Lok Adalat (PLA Sec 22E)",
    appeal: "NO APPEAL — Award is final & binding (Sec 22E)",
    odia: "ସ୍ଥାୟୀ ଲୋକ ଅଦାଲତ (ଧାରା ୨୨E) — କୌଣସି ଅପିଲ୍ ନାହିଁ, ରାୟ ଚୂଡ଼ାନ୍ତ।",
    timeline: "Fast (~30–60 days), zero court fee",
  },
  {
    forum: "Regular Lok Adalat (Sec 21)",
    appeal: "No appeal if settled by mutual consent",
    odia: "ସାଧାରଣ ଲୋକ ଅଦାଲତ — ଉଭୟ ପକ୍ଷଙ୍କ ସମ୍ମତିରେ ସମାଧାନ।",
    timeline: "Single sitting settlement",
  },
  {
    forum: "Mediation Act 2023",
    appeal: "Challenged only on fraud/coercion",
    odia: "ମଧ୍ୟସ୍ଥତା ଆଇନ ୨୦୨୩ — କେବଳ ଠକେଇ କ୍ଷେତ୍ରରେ ଚ୍ୟାଲେଞ୍ଜ।",
    timeline: "Up to 120–180 days",
  },
  {
    forum: "Civil Court (Regular Suit)",
    appeal: "Full statutory right of First & Second Appeal",
    odia: "ସିଭିଲ୍ କୋର୍ଟ — ପ୍ରଥମ ଓ ଦ୍ୱିତୀୟ ଅପିଲ୍ ଅଧିକାର ଉପଲବ୍ଧ।",
    timeline: "Standard trial + appeal timeline",
  },
];

export function PlaConsentModal({ open, onClose, onConfirmConsent }: PlaConsentModalProps) {
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    setChecked(false);
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pla-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-amber-200 bg-amber-50 px-5 py-3.5">
          <div className="flex items-center gap-2 text-amber-950">
            <AlertTriangle className="h-5 w-5 text-amber-700" />
            <div>
              <h2 id="pla-modal-title" className="text-sm font-bold">
                PLA Sec 22E Non-Appealability Informed Consent (Odia / English)
              </h2>
              <p className="text-[13px] text-amber-900">
                Mandatory statutory comparison before routing Public Utility disputes to Permanent Lok Adalat
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-amber-900 hover:bg-amber-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[13px] font-semibold uppercase text-slate-500">
                  <th className="py-2 pr-3">Forum</th>
                  <th className="py-2 pr-3">Appealability (English)</th>
                  <th className="py-2 pr-3">Odia Disclosure (ଓଡ଼ିଆ)</th>
                  <th className="py-2">Timeline</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {FORUM_ROWS.map((r, idx) => (
                  <tr key={r.forum} className={idx === 0 ? "bg-amber-50/60 font-medium" : ""}>
                    <td className="py-2.5 pr-3 font-semibold text-slate-900">{r.forum}</td>
                    <td className="py-2.5 pr-3 text-slate-700">{r.appeal}</td>
                    <td className="py-2.5 pr-3 text-slate-800">{r.odia}</td>
                    <td className="py-2.5 text-slate-600">{r.timeline}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#0f4c5c]"
            />
            <span>
              I confirm the applicant heard the Odia/English disclosure and explicitly consents that a
              Permanent Lok Adalat award under <strong>LSA Act Sec 22E</strong> is final and{" "}
              <strong>cannot be appealed</strong>.
            </span>
          </label>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!checked}
              onClick={() => {
                onConfirmConsent();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f4c5c] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#0a3642] disabled:opacity-45"
            >
              <CheckSquare className="h-3.5 w-3.5" />
              Log Informed Consent &amp; Re-Evaluate
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
