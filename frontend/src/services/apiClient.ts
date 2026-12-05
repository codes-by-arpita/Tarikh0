import { recordCourtActivity } from "../lib/courtActivity";
import { reportGatewayReachable } from "../lib/gatewayStatus";
import {
  cacheDocketUpload,
  cacheWaveSchedule,
  enqueueOfflineCheckin,
  listPendingCheckins,
  loadCachedWaveSchedule,
  loadStandbyEligibleCnrs,
  removePendingCheckin,
  saveStandbyEligibleCnrs,
} from "../lib/indexedDb";
import {
  generateKhordha300CsvFile,
  MOCK_DEFECT_REPORT,
  MOCK_DOCKET_UPLOAD,
  MOCK_INTAKE_EVAL,
  MOCK_WAVE_SCHEDULE,
} from "../mocks/contractMocks";
import { generateKhordhaReadinessFeed } from "../mocks/waveMocks";
import type {
  CheckinRequest,
  CheckinResponse,
  DefectReportResponse,
  DisruptionRequest,
  DocketEnrichItem,
  DocketUploadResponse,
  IntakeEvaluationRequest,
  IntakeEvaluationResponse,
  IvrStatusResponse,
  IvrTriggerRequest,
  IvrTriggerResponse,
  OptimizeRequest,
  RuleReloadResponse,
  WaveScheduleResponse,
} from "../types/contracts";

const API_BASE = (import.meta.env.VITE_API_BASE ?? "").replace(/\/+$/, "");
const USE_MOCKS = import.meta.env.VITE_USE_MOCKS === "true";

export function resolveApiUrl(path: string): string {
  if (!path || /^https?:\/\//i.test(path) || path.startsWith("#")) {
    return path;
  }
  if (!API_BASE) {
    return path;
  }
  return `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
}

export class ApiHttpError extends Error {
  status: number;
  title: string;

  constructor(status: number, title: string, detail: string) {
    super(detail);
    this.status = status;
    this.title = title;
  }
}

export interface ApiResult<T> {
  data: T;
  offlineFallback: boolean;
  queuedOffline?: boolean;
}

async function parseHttpError(res: Response): Promise<ApiHttpError> {
  try {
    const pd = (await res.json()) as { title?: string; detail?: string };
    return new ApiHttpError(
      res.status,
      pd.title ?? `HTTP ${res.status}`,
      pd.detail ?? res.statusText ?? "Request failed"
    );
  } catch {
    return new ApiHttpError(res.status, `HTTP ${res.status}`, res.statusText || "Request failed");
  }
}

async function fetchJsonOrOfflineFallback<T>(
  path: string,
  init: RequestInit,
  offlineFallbackData: T | (() => Promise<T> | T)
): Promise<ApiResult<T>> {
  const resolveFallback = async () =>
    typeof offlineFallbackData === "function"
      ? await (offlineFallbackData as () => Promise<T> | T)()
      : offlineFallbackData;

  if (USE_MOCKS) {
    reportGatewayReachable(false);
    return { data: await resolveFallback(), offlineFallback: true };
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, init);
  } catch {
    reportGatewayReachable(false);
    return { data: await resolveFallback(), offlineFallback: true };
  }

  // Vite's dev proxy returns 500/502/504 with non-JSON body when :8080 is unreachable
  const contentType = res.headers.get("content-type") ?? "";
  if (
    res.status >= 502 ||
    (res.status === 500 && !contentType.includes("json"))
  ) {
    reportGatewayReachable(false);
    return { data: await resolveFallback(), offlineFallback: true };
  }

  reportGatewayReachable(true);

  if (!res.ok) {
    throw await parseHttpError(res);
  }

  return { data: (await res.json()) as T, offlineFallback: false };
}

export async function probeGatewayHealth(): Promise<boolean> {
  if (USE_MOCKS || (typeof navigator !== "undefined" && !navigator.onLine)) {
    reportGatewayReachable(false);
    return false;
  }
  try {
    const res = await fetch(`${API_BASE}/api/health`, {
      method: "GET",
    });
    const contentType = res.headers.get("content-type") ?? "";
    const reachable =
      res.ok && contentType.includes("json");
    reportGatewayReachable(reachable);
    return reachable;
  } catch {
    reportGatewayReachable(false);
    return false;
  }
}

export async function uploadDocket(
  file: File,
  districtName = "Khordha"
): Promise<ApiResult<DocketUploadResponse>> {
  const form = new FormData();
  form.append("file", file);
  form.append("districtName", districtName);

  const result = await fetchJsonOrOfflineFallback(
    "/api/dockets/upload",
    { method: "POST", body: form },
    MOCK_DOCKET_UPLOAD
  );
  await cacheDocketUpload(result.data);
  recordCourtActivity({
    type: "IMPORT",
    title: `CIS Docket Imported (${result.data.districtName})`,
    detail: `${result.data.totalCases} cases · ${result.data.readyCount} ready, ${result.data.passoverCount} pass-over`,
    sourceMode: result.data.sourceMode,
  });
  return result;
}

export async function ensureLiveDocket(
  docket: DocketUploadResponse
): Promise<ApiResult<DocketUploadResponse>> {
  if (docket.docketId !== MOCK_DOCKET_UPLOAD.docketId) {
    return { data: docket, offlineFallback: false };
  }
  const uploaded = await uploadDocket(generateKhordha300CsvFile(), "Khordha");
  if (!uploaded.offlineFallback) {
    return enrichDocket(uploaded.data.docketId, generateKhordhaReadinessFeed(), uploaded.data);
  }
  return uploaded;
}

export async function enrichDocket(
  docketId: string,
  items: DocketEnrichItem[],
  baseDocket?: DocketUploadResponse
): Promise<ApiResult<DocketUploadResponse>> {
  const fallback = async (): Promise<DocketUploadResponse> => {
    const current = baseDocket ?? MOCK_DOCKET_UPLOAD;
    const byCnr = new Map(items.map((item) => [item.cnr, item]));
    const mergedCases = current.cases.map((c) => {
      const patch = byCnr.get(c.cnr);
      if (!patch) return c;
      return {
        ...c,
        readinessStatus: (patch.readinessStatus as typeof c.readinessStatus) ?? c.readinessStatus,
        summonsSource: patch.summonsSource ?? c.summonsSource,
        passoverReason: patch.passoverReason !== undefined ? patch.passoverReason : c.passoverReason,
        needsJailVc: patch.needsJailVc ?? c.needsJailVc,
        notifiedLocked: patch.notifiedLocked ?? c.notifiedLocked,
        notifiedWave: patch.notifiedWave ?? c.notifiedWave,
      };
    });
    const readyCount = mergedCases.filter(
      (c) => c.readinessStatus === "READY" || c.readinessStatus === "IVR_CONFIRMED"
    ).length;
    return {
      ...current,
      readyCount,
      passoverCount: mergedCases.length - readyCount,
      cases: mergedCases,
    };
  };

  const result = await fetchJsonOrOfflineFallback(
    `/api/dockets/${encodeURIComponent(docketId)}/enrich`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items }),
    },
    fallback
  );
  await cacheDocketUpload(result.data);
  return result;
}

export async function optimizeWaves(
  docketId: string,
  request: OptimizeRequest = { vcBoothCap: 3, waveBuffer: 1.1 }
): Promise<ApiResult<WaveScheduleResponse>> {
  const result = await fetchJsonOrOfflineFallback(
    `/api/dockets/${encodeURIComponent(docketId)}/optimize`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    },
    async () => (await loadCachedWaveSchedule(docketId)) ?? MOCK_WAVE_SCHEDULE
  );
  await cacheWaveSchedule(result.data);
  recordCourtActivity({
    type: "OPTIMIZE",
    title: `6-Wave Schedule Optimized (${result.data.solveTimeMs} ms)`,
    detail: `Clashes ${result.data.clashesBefore} → ${result.data.clashesAfter} · Wait ${result.data.waitBeforeMin}m → ${result.data.waitAfterMin}m`,
    sourceMode: result.data.sourceMode,
  });
  return result;
}

export async function disruptWaves(
  docketId: string,
  request: DisruptionRequest
): Promise<ApiResult<WaveScheduleResponse>> {
  const result = await fetchJsonOrOfflineFallback(
    `/api/dockets/${encodeURIComponent(docketId)}/disrupt`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    },
    async () => {
      const current = (await loadCachedWaveSchedule(docketId)) ?? MOCK_WAVE_SCHEDULE;
      const isEarlyFinish = request.disruptionType === "EARLY_FINISH";
      const pulled = isEarlyFinish
        ? request.affectedCnr ?? current.waves.find((w) => w.status === "STANDBY")?.cnr ?? null
        : current.pulledStandbyCnr;
      const fallbackSchedule: WaveScheduleResponse = {
        ...current,
        solveTimeMs: 538,
        pulledStandbyCnr: pulled,
        sourceMode: "SANDBOX_ADAPTER_v2026.12",
        waves: isEarlyFinish && pulled
          ? current.waves.map((w) =>
              w.cnr === pulled
                ? { ...w, status: "SCHEDULED" as const, waveLabel: "14:00" as const, waveIndex: 3 }
                : w
            )
          : current.waves,
      };
      return fallbackSchedule;
    }
  );
  await cacheWaveSchedule(result.data);
  recordCourtActivity({
    type: "DISRUPT",
    title: `Disruption Applied (${request.disruptionType})`,
    detail: result.data.pulledStandbyCnr
      ? `Pulled standby ${result.data.pulledStandbyCnr} in ${result.data.solveTimeMs} ms`
      : `Re-optimized ${request.courtId} (${request.deltaMin}m) in ${result.data.solveTimeMs} ms`,
    sourceMode: result.data.sourceMode,
  });
  return result;
}

export async function evaluateIntake(
  payload: IntakeEvaluationRequest
): Promise<ApiResult<IntakeEvaluationResponse>> {
  return fetchJsonOrOfflineFallback(
    "/api/intake/evaluate",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    MOCK_INTAKE_EVAL
  );
}

export async function reloadRules(): Promise<ApiResult<RuleReloadResponse>> {
  return fetchJsonOrOfflineFallback(
    "/api/rules/reload",
    { method: "POST" },
    {
      validSignature: true,
      bundleHash: MOCK_INTAKE_EVAL.ruleBundleHash,
      lastVerified: new Date().toISOString().slice(0, 10),
      ttlExpired: false,
      daysSinceVerification: 0,
    }
  );
}

export async function submitMoharirCheckin(payload: CheckinRequest): Promise<ApiResult<CheckinResponse>> {
  const mergeOfflineStandby = async (): Promise<string[]> => {
    const existing = await loadStandbyEligibleCnrs();
    const merged = Array.from(new Set([...existing, ...payload.cnrList]));
    await saveStandbyEligibleCnrs(merged);
    return merged;
  };

  if (USE_MOCKS) {
    const merged = await mergeOfflineStandby();
    return {
      data: { checkedInCount: payload.cnrList.length, standbyEligibleCnrs: merged },
      offlineFallback: true,
    };
  }

  try {
    const res = await fetch(`${API_BASE}/api/moharir/checkin`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const contentType = res.headers.get("content-type") ?? "";
      if (res.status >= 502 || (res.status === 500 && !contentType.includes("json"))) {
        throw new Error("Gateway unreachable");
      }
      throw await parseHttpError(res);
    }
    reportGatewayReachable(true);
    const data = (await res.json()) as CheckinResponse;
    await saveStandbyEligibleCnrs(data.standbyEligibleCnrs);
    return { data, offlineFallback: false };
  } catch (err) {
    if (err instanceof ApiHttpError) throw err;
    reportGatewayReachable(false);
    await enqueueOfflineCheckin(payload);
    const merged = await mergeOfflineStandby();
    return {
      data: { checkedInCount: payload.cnrList.length, standbyEligibleCnrs: merged },
      offlineFallback: true,
      queuedOffline: true,
    };
  }
}

export async function flushPendingCheckins(): Promise<number> {
  if (USE_MOCKS) return 0;
  const pending = await listPendingCheckins();
  let flushed = 0;
  for (const item of pending) {
    try {
      const res = await fetch(`${API_BASE}/api/moharir/checkin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item.payload),
      });
      if (res.ok) {
        const data = (await res.json()) as CheckinResponse;
        await saveStandbyEligibleCnrs(data.standbyEligibleCnrs);
        await removePendingCheckin(item.clientRequestId);
        flushed++;
      } else if (res.status >= 400 && res.status < 500) {
        await removePendingCheckin(item.clientRequestId);
      } else {
        break;
      }
    } catch {
      break;
    }
  }
  return flushed;
}

export async function validatePdf(fileOrFilename: File | string): Promise<ApiResult<DefectReportResponse>> {
  const form = new FormData();
  if (typeof fileOrFilename === "string") {
    form.append("filename", fileOrFilename);
  } else {
    form.append("file", fileOrFilename);
  }
  return fetchJsonOrOfflineFallback(
    "/api/moharir/validate-pdf",
    { method: "POST", body: form },
    () => {
      const name = typeof fileOrFilename === "string" ? fileOrFilename : fileOrFilename.name;
      if (!name.includes("#") && name.length <= 45 && !name.toLowerCase().includes("kruti")) {
        return {
          filename: name,
          passed: true,
          pageCount: 4,
          checkedAt: new Date().toISOString(),
          sourceMode: "SANDBOX_ADAPTER_v2026.12",
          defects: [],
        };
      }
      return { ...MOCK_DEFECT_REPORT, filename: name, sourceMode: "SANDBOX_ADAPTER_v2026.12" };
    }
  );
}

export async function triggerIvr(payload: IvrTriggerRequest): Promise<ApiResult<IvrTriggerResponse>> {
  return fetchJsonOrOfflineFallback(
    "/api/ivr/trigger",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    {
      callSid: `CA_MOCK_${Date.now()}`,
      status: "QUEUED_SANDBOX",
      audioClipUrl: "/api/ivr/audio-preview",
    }
  );
}

export async function triggerMissedCall(
  fromNumber: string,
  language: "or" | "sat" | "en" = "or"
): Promise<ApiResult<IvrTriggerResponse>> {
  const params = new URLSearchParams({ From: fromNumber, language });
  return fetchJsonOrOfflineFallback(
    `/api/ivr/missed-call?${params.toString()}`,
    { method: "POST" },
    {
      callSid: `CA_MISSED_${Date.now()}`,
      status: "QUEUED_SANDBOX",
      audioClipUrl: "/audio/odia_wave_notice.mp3",
    }
  );
}

export async function getIvrStatus(callSid: string): Promise<ApiResult<IvrStatusResponse>> {
  return fetchJsonOrOfflineFallback(
    `/api/ivr/${encodeURIComponent(callSid)}`,
    { method: "GET" },
    {
      callSid,
      dtmfDigit: "1",
      readinessStatus: "IVR_CONFIRMED",
      updatedAt: new Date().toISOString(),
    }
  );
}
