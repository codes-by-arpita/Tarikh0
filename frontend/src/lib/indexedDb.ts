import { openDB, type IDBPDatabase } from "idb";
import type {
  CheckinRequest,
  DocketUploadResponse,
  WaveScheduleResponse,
} from "../types/contracts";

export interface QueuedCheckinAction {
  clientRequestId: string;
  payload: CheckinRequest;
  createdAt: string;
}

interface Tarikh0DB {
  schedules: {
    key: string;
    value: WaveScheduleResponse;
  };
  dockets: {
    key: string;
    value: DocketUploadResponse;
  };
  metadata: {
    key: string;
    value: string[];
  };
  syncQueue: {
    key: string;
    value: QueuedCheckinAction;
  };
}

let dbPromise: Promise<IDBPDatabase<Tarikh0DB>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<Tarikh0DB>("tarikh0-offline", 2, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("schedules")) {
          db.createObjectStore("schedules");
        }
        if (!db.objectStoreNames.contains("dockets")) {
          db.createObjectStore("dockets");
        }
        if (!db.objectStoreNames.contains("metadata")) {
          db.createObjectStore("metadata");
        }
        if (!db.objectStoreNames.contains("syncQueue")) {
          db.createObjectStore("syncQueue", { keyPath: "clientRequestId" });
        }
      },
    });
  }
  return dbPromise;
}

export async function cacheWaveSchedule(schedule: WaveScheduleResponse): Promise<void> {
  const db = await getDb();
  await db.put("schedules", schedule, schedule.docketId);
  await db.put("schedules", schedule, "latest");
}

export async function loadCachedWaveSchedule(docketId?: string): Promise<WaveScheduleResponse | undefined> {
  const db = await getDb();
  if (docketId) {
    const specific = await db.get("schedules", docketId);
    if (specific) return specific;
  }
  return db.get("schedules", "latest");
}

export async function cacheDocketUpload(docket: DocketUploadResponse): Promise<void> {
  const db = await getDb();
  await db.put("dockets", docket, docket.docketId);
  await db.put("dockets", docket, "latest");
}

export async function loadCachedDocketUpload(): Promise<DocketUploadResponse | undefined> {
  const db = await getDb();
  return db.get("dockets", "latest");
}

export async function saveStandbyEligibleCnrs(cnrs: string[]): Promise<void> {
  const db = await getDb();
  const unique = Array.from(new Set(cnrs));
  await db.put("metadata", unique, "standbyEligibleCnrs");
}

export async function loadStandbyEligibleCnrs(): Promise<string[]> {
  const db = await getDb();
  return (await db.get("metadata", "standbyEligibleCnrs")) ?? [];
}

export async function enqueueOfflineCheckin(payload: CheckinRequest): Promise<string> {
  const db = await getDb();
  await db.put("syncQueue", {
    clientRequestId: payload.clientRequestId,
    payload,
    createdAt: new Date().toISOString(),
  });
  return payload.clientRequestId;
}

export async function listPendingCheckins(): Promise<QueuedCheckinAction[]> {
  const db = await getDb();
  return db.getAll("syncQueue");
}

export async function removePendingCheckin(clientRequestId: string): Promise<void> {
  const db = await getDb();
  await db.delete("syncQueue", clientRequestId);
}

export async function countPendingCheckins(): Promise<number> {
  const db = await getDb();
  return db.count("syncQueue");
}
