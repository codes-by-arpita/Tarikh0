import { AlertTriangle, Lock, Play, Square, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { IntakeEvaluationResponse } from "../../types/contracts";

interface AudioAnchorPlayerProps {
  audioAnchors: IntakeEvaluationResponse["audioAnchors"];
  glyphWarnings: IntakeEvaluationResponse["glyphWarnings"];
  embedded?: boolean;
  sealedCover?: boolean;
}

function createSilentOrToneWavUrl(): string {
  // Generates a tiny 20-second valid WAV blob in memory so <audio> seeking works offline.
  const sampleRate = 8000;
  const durationSec = 20;
  const numSamples = sampleRate * durationSec;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    // Soft speech-cadence pulse every 0.5s so seeking to 0s or 12s is audibly distinct
    const env = Math.sin(Math.PI * ((t * 2) % 1)) * 0.12;
    const freq = t < 6 ? 330 : 410;
    const sample = Math.sin(2 * Math.PI * freq * t) * env;
    view.setInt16(44 + i * 2, Math.floor(sample * 32767), true);
  }

  return URL.createObjectURL(new Blob([buffer], { type: "audio/wav" }));
}

export function AudioAnchorPlayer({
  audioAnchors,
  glyphWarnings,
  embedded = false,
  sealedCover = false,
}: AudioAnchorPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const stopTimerRef = useRef<number | null>(null);
  const [fallbackUrl, setFallbackUrl] = useState<string>("");
  const [activeAnchorIdx, setActiveAnchorIdx] = useState<number | null>(null);

  useEffect(() => {
    const url = createSilentOrToneWavUrl();
    setFallbackUrl(url);
    return () => {
      URL.revokeObjectURL(url);
      if (stopTimerRef.current) window.clearTimeout(stopTimerRef.current);
    };
  }, []);

  function playAnchorWindow(idx: number, startSec: number, endSec: number) {
    const audio = audioRef.current;
    if (!audio) return;
    if (stopTimerRef.current) {
      window.clearTimeout(stopTimerRef.current);
    }
    audio.currentTime = startSec;
    void audio.play().catch(() => undefined);
    setActiveAnchorIdx(idx);

    const windowMs = Math.max(1000, (endSec - startSec) * 1000);
    stopTimerRef.current = window.setTimeout(() => {
      audio.pause();
      setActiveAnchorIdx(null);
    }, windowMs);
  }

  function stopPlayback() {
    if (stopTimerRef.current) window.clearTimeout(stopTimerRef.current);
    audioRef.current?.pause();
    setActiveAnchorIdx(null);
  }

  return (
    <div
      className={
        embedded
          ? "space-y-3"
          : "rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Volume2 className="h-4 w-4 text-[#0f4c5c]" />
          <h3 className="text-sm font-semibold text-slate-900">
            Odia / Santali Audio Anchor Verification
          </h3>
          {sealedCover && (
            <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-800 border border-rose-200">
              <Lock className="h-3 w-3" />
              Redacted Transcript
            </span>
          )}
        </div>
        <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900">
          Working Triage Aid Only — Not a Certified Translation
        </span>
      </div>

      <audio ref={audioRef} controls src={fallbackUrl} className="h-9 w-full" />

      <div className="space-y-2">
        {audioAnchors.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
            {sealedCover
              ? "Audio anchor clips are withheld from external ASR under Sealed-Cover policy (0 bytes external egress — review audio locally)."
              : "No 5-second audio anchor clips extracted for this submission."}
          </div>
        ) : (
          audioAnchors.map((anchor, idx) => {
          const isPlaying = activeAnchorIdx === idx;
          return (
            <div
              key={`${anchor.speaker}-${anchor.startSec}`}
              className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs"
            >
              <div className="space-y-1 flex-1 min-w-52">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-xs font-bold text-slate-800">
                    {anchor.speaker}
                  </span>
                  <span className="font-mono text-[13px] text-slate-500 tabular-nums">
                    {anchor.startSec}s – {anchor.endSec}s
                  </span>
                </div>
                <p className="text-sm text-slate-900 leading-relaxed">{anchor.transcriptText}</p>
              </div>

              {isPlaying ? (
                <button
                  type="button"
                  onClick={stopPlayback}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-[13px] font-semibold text-white hover:bg-rose-700"
                >
                  <Square className="h-3 w-3 fill-current" />
                  Stop ({anchor.startSec}s–{anchor.endSec}s)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => playAnchorWindow(idx, anchor.startSec, anchor.endSec)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#0f4c5c] bg-white px-2.5 py-1.5 text-[13px] font-semibold text-[#0f4c5c] hover:bg-teal-50"
                >
                  <Play className="h-3 w-3 fill-current" />
                  Play {anchor.endSec - anchor.startSec}s Fact Clip
                </button>
              )}
            </div>
          );
        })
        )}
      </div>

      {glyphWarnings.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950 space-y-1">
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
            Odia OCR Glyph Ambiguity Flagged
          </div>
          {glyphWarnings.map((w, i) => (
            <div key={`${w.token}-${i}`} className="text-[13px]">
              Token{" "}
              <span className="font-mono font-bold underline decoration-amber-600 decoration-wavy">
                {w.token}
              </span>
              : {w.reason}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
