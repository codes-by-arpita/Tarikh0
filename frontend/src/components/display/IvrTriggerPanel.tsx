import { PhoneCall } from "lucide-react";
import { useEffect, useState } from "react";
import { getIvrStatus, triggerIvr } from "../../services/apiClient";
import type { IvrStatusResponse, WaveLabel } from "../../types/contracts";

const WAVE_OPTIONS: WaveLabel[] = ["10:30", "11:30", "12:30", "14:00", "15:00", "16:00"];

export function IvrTriggerPanel() {
  const [phone, setPhone] = useState("+919437001122");
  const [ivrLang, setIvrLang] = useState<"or" | "sat">("or");
  const [ivrCnr, setIvrCnr] = useState("ODKH0100012026");
  const [ivrWave, setIvrWave] = useState<WaveLabel>("11:30");
  const [callSid, setCallSid] = useState<string | null>(null);
  const [ivrStatus, setIvrStatus] = useState<IvrStatusResponse | null>(null);

  useEffect(() => {
    if (!callSid) return;
    const poll = window.setInterval(() => {
      void getIvrStatus(callSid)
        .then((res) => setIvrStatus(res.data))
        .catch(() => undefined);
    }, 3000);
    return () => window.clearInterval(poll);
  }, [callSid]);

  async function handleTriggerIvr() {
    const res = await triggerIvr({
      phoneNumber: phone,
      cnr: ivrCnr,
      language: ivrLang,
      waveLabel: ivrWave,
    });
    setCallSid(res.data.callSid);
    const statusRes = await getIvrStatus(res.data.callSid);
    setIvrStatus(statusRes.data);
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
      <div className="flex items-center gap-2">
        <PhoneCall className="h-4 w-4 text-[#0f4c5c]" />
        <h3 className="text-sm font-semibold text-slate-900">
          Feature-Phone Odia / Santali IVR Callback &amp; DTMF Status
        </h3>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className="w-36 rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono"
          aria-label="Litigant Phone Number"
        />
        <input
          value={ivrCnr}
          onChange={(e) => setIvrCnr(e.target.value)}
          className="w-40 rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono"
          aria-label="CNR"
        />
        <select
          value={ivrLang}
          onChange={(e) => setIvrLang(e.target.value as "or" | "sat")}
          className="rounded-lg border border-slate-300 px-2.5 py-1.5"
        >
          <option value="or">Odia (or)</option>
          <option value="sat">Santali (sat)</option>
        </select>
        <select
          value={ivrWave}
          onChange={(e) => setIvrWave(e.target.value as WaveLabel)}
          className="rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono"
        >
          {WAVE_OPTIONS.map((w) => (
            <option key={w} value={w}>
              Wave {w}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void handleTriggerIvr()}
          className="rounded-lg bg-[#0f4c5c] px-3.5 py-1.5 font-semibold text-white hover:bg-[#0a3642]"
        >
          Trigger IVR Call
        </button>
      </div>

      {ivrStatus && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
          Call <span className="font-mono font-semibold">{ivrStatus.callSid}</span> · DTMF:{" "}
          <strong>{ivrStatus.dtmfDigit ?? "Awaiting key press"}</strong> · Readiness:{" "}
          <strong>{ivrStatus.readinessStatus}</strong>
        </div>
      )}
    </div>
  );
}
