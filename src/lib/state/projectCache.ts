// state/projectCache.ts
// Persists the last working project in IndexedDB so the app can restore it
// automatically on the next visit.

import { applyProjectData, buildProjectMeta } from "../project";
import type { ProjectMeta } from "../types";
import { loadImageFromBlob } from "./image.svelte";
import { toolState } from "./state.svelte";

const DB_NAME = "drawing-reference-tool";
const DB_VERSION = 1;
const STORE_NAME = "last-project";
const RECORD_KEY = "current";

export interface CachedProject {
  savedAt: number;
  project: ProjectMeta;
  image: Blob | null;
}

export interface RestoreResult {
  restored: boolean;
  hasView: boolean;
}

let dbPromise: Promise<IDBDatabase> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let cacheReady = false;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  const promise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("IndexedDB blocked"));
  });

  dbPromise = promise.catch((error) => {
    dbPromise = null;
    throw error;
  });

  return dbPromise;
}

async function readLastProject(): Promise<CachedProject | null> {
  const db = await openDb();

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const request = tx.objectStore(STORE_NAME).get(RECORD_KEY);

    request.onsuccess = () =>
      resolve((request.result as CachedProject | undefined) ?? null);
    request.onerror = () => reject(request.error);
  });
}

async function writeLastProject(record: CachedProject): Promise<void> {
  const db = await openDb();

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");

    tx.objectStore(STORE_NAME).put(record, RECORD_KEY);

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** Enables automatic saving after the initial restore has finished. */
export function markProjectCacheReady(): void {
  cacheReady = true;
}

/** Reads the last cached project and applies it to the current state. */
export async function restoreLastProject(): Promise<RestoreResult> {
  let record: CachedProject | null = null;

  try {
    record = await readLastProject();
  } catch {
    return { restored: false, hasView: false };
  }

  if (
    !record ||
    !record.image ||
    !record.project ||
    record.project.version !== 1
  ) {
    return { restored: false, hasView: false };
  }

  const cached = record;
  const v = cached.project.view;
  const hasView =
    !!v &&
    Number.isFinite(v.zoom) &&
    v.zoom > 0 &&
    Number.isFinite(v.panX) &&
    Number.isFinite(v.panY);

  const restored = await new Promise<boolean>((resolve) => {
    loadImageFromBlob(
      cached.image!,
      cached.project.imageName || "Proyecto guardado",
      () => {
        try {
          applyProjectData(cached.project, () => resolve(true));
        } catch {
          resolve(false);
        }
      },
      () => resolve(false),
    );
  });

  return { restored, hasView };
}

/**
 * Debounced cache write. Reads the project state synchronously so it can be
 * called from an $effect and track every relevant change.
 */
export function scheduleProjectCacheSave(delay = 700): void {
  const project = buildProjectMeta();
  const image = toolState.file.sourceBlob;

  if (!cacheReady || !image) return;

  if (saveTimer) clearTimeout(saveTimer);

  saveTimer = setTimeout(() => {
    saveTimer = null;

    void writeLastProject({
      savedAt: Date.now(),
      project,
      image,
    }).catch(() => {
      // Storage can be unavailable (private mode, quota, etc.). The app keeps
      // working; only automatic restore is lost.
    });
  }, delay);
}

/** Removes the cached project. */
export async function clearProjectCache(): Promise<void> {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }

  try {
    const db = await openDb();

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");

      tx.objectStore(STORE_NAME).delete(RECORD_KEY);

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } catch {
    // Nothing to clear.
  }
}
