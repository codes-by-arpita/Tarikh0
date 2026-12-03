import { openDB, type IDBPDatabase } from "idb";
import type { WaveScheduleResponse } from "../types/contracts";

interface QueuedSyncAction {
  clientRequestId: string;
  endpoint: string;
  payload: unknown;
  createdAt: string;
}

interface NyayaTarangDB {
  schedules: {
    key: string;
    value: WaveScheduleResponse;
  };
  syncQueue: {
    key: string;
    value: QueuedSyncAction;
  };
}

let dbPromise: Promise<IDBPDatabase<NyayaTarangDB>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<NyayaTarangDB>("nyayatarang-offline", 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("schedules")) {
          db.createObjectStore("schedules");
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

export async function enqueueOfflineAction(endpoint: string, payload: unknown): Promise<string> {
  const db = await getDb();
  const clientRequestId = crypto.randomUUID();
  await db.put("syncQueue", {
    clientRequestId,
    endpoint,
    payload,
    createdAt: new Date().toISOString(),
  });
  return clientRequestId;
}
