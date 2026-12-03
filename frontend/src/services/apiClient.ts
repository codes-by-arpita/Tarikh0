import { cacheWaveSchedule, loadCachedWaveSchedule } from "../lib/indexedDb";
import {
  MOCK_DEFECT_REPORT,
  MOCK_DOCKET_UPLOAD,
  MOCK_INTAKE_EVAL,
  MOCK_WAVE_SCHEDULE,
} from "../mocks/contractMocks";
import type {
  DefectReportResponse,
  DocketUploadResponse,
  IntakeEvaluationResponse,
  WaveScheduleResponse,
} from "../types/contracts";

const API_BASE = "http://localhost:8080";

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
  offlineFallbackData: T
): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, init);
  } catch {
    // Only fall back when the gateway is unreachable (network/offline error).
    return { data: offlineFallbackData, offlineFallback: true };
  }

  if (!res.ok) {
    throw await parseHttpError(res);
  }

  return { data: (await res.json()) as T, offlineFallback: false };
}

export async function uploadDocket(districtName = "Ganjam"): Promise<ApiResult<DocketUploadResponse>> {
  const form = new FormData();
  form.append("districtName", districtName);
  return fetchJsonOrOfflineFallback("/api/dockets/upload", { method: "POST", body: form }, MOCK_DOCKET_UPLOAD);
}

export async function optimizeWaves(docketId: string): Promise<ApiResult<WaveScheduleResponse>> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/dockets/${docketId}/optimize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vcBoothCap: 3 }),
    });
  } catch {
    const cached = await loadCachedWaveSchedule(docketId);
    return { data: cached ?? MOCK_WAVE_SCHEDULE, offlineFallback: true };
  }

  if (!res.ok) {
    throw await parseHttpError(res);
  }

  const data = (await res.json()) as WaveScheduleResponse;
  await cacheWaveSchedule(data);
  return { data, offlineFallback: false };
}

export async function evaluateIntake(
  payload: Record<string, unknown>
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

export async function validatePdf(filename: string): Promise<ApiResult<DefectReportResponse>> {
  const form = new FormData();
  form.append("filename", filename);
  return fetchJsonOrOfflineFallback("/api/moharir/validate-pdf", { method: "POST", body: form }, MOCK_DEFECT_REPORT);
}
