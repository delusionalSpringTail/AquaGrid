import { MongoClient, type Db } from "mongodb";
import type { FacilitiesState, RescueDispatch, SosAlert, StorageMode } from "./types";

const DB_NAME = process.env.MONGODB_DB || "aquagrid";

interface MemoryStoreState {
  sos_alerts: SosAlert[];
  rescue_dispatches: RescueDispatch[];
  facilities: FacilitiesState | null;
  seeded: boolean;
}

declare global {
  var __aquagridMongoPromise: Promise<MongoClient> | undefined;
  var __aquagridMongoFailedAt: number | undefined;
  var __aquagridMem: MemoryStoreState | undefined;
}

const RETRY_COOLDOWN_MS = 30_000;

export function getMemoryStore(): MemoryStoreState {
  if (!globalThis.__aquagridMem) {
    globalThis.__aquagridMem = {
      sos_alerts: [],
      rescue_dispatches: [],
      facilities: null,
      seeded: false,
    };
  }
  return globalThis.__aquagridMem;
}

export type DatabaseResult =
  | { mode: "mongodb"; db: Db; mem: MemoryStoreState }
  | { mode: "memory"; db: null; mem: MemoryStoreState };

export function getStorageMode(): StorageMode {
  return process.env.MONGODB_URI ? "mongodb" : "memory";
}

export async function getDatabase(): Promise<DatabaseResult> {
  const mem = getMemoryStore();
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    return { mode: "memory", db: null, mem };
  }

  const lastFailed = globalThis.__aquagridMongoFailedAt;
  if (lastFailed && Date.now() - lastFailed < RETRY_COOLDOWN_MS) {
    return { mode: "memory", db: null, mem };
  }

  try {
    if (!globalThis.__aquagridMongoPromise) {
      const client = new MongoClient(uri, {
        serverSelectionTimeoutMS: 2500,
        connectTimeoutMS: 2500,
      });
      globalThis.__aquagridMongoPromise = client.connect();
    }

    const client = await globalThis.__aquagridMongoPromise;
    globalThis.__aquagridMongoFailedAt = undefined;
    return { mode: "mongodb", db: client.db(DB_NAME), mem };
  } catch (err) {
    console.warn("[aquagrid] MongoDB unavailable, using memory fallback:", err instanceof Error ? err.message : err);
    globalThis.__aquagridMongoPromise = undefined;
    globalThis.__aquagridMongoFailedAt = Date.now();
    return { mode: "memory", db: null, mem };
  }
}
