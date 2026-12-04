import type { TournamentRecord } from '../../core/types';
import { apiStore } from './apiStore';
import { indexedDbStore } from './indexedDbStore';
import type { StoreEvent, StoreMode, TournamentStore } from './storeTypes';

const MIGRATION_KEY = 'tournaments-server-migration-v1';

export interface StoreInitResult {
  mode: StoreMode;
  migrated: number;
}

let active: TournamentStore = indexedDbStore;
let initPromise: Promise<StoreInitResult> | null = null;

export function initTournamentStore(): Promise<StoreInitResult> {
  if (!initPromise) initPromise = initialize();
  return initPromise;
}

async function initialize(): Promise<StoreInitResult> {
  try {
    await apiStore.init?.();
  } catch {
    active = indexedDbStore;
    return { mode: 'local', migrated: 0 };
  }

  active = apiStore;
  const migrated = await migrateLocalRecords();
  return { mode: 'server', migrated };
}

/**
 * La primera vez que un navegador ve el servidor, sube sus torneos locales que
 * todavía no existan allí. Así no se pierde el trabajo hecho en fase 1.
 */
async function migrateLocalRecords(): Promise<number> {
  try {
    if (localStorage.getItem(MIGRATION_KEY) === 'done') return 0;
  } catch {
    // Si localStorage no está disponible, intentamos la migración igualmente.
  }

  let migrated = 0;
  let completed = true;

  try {
    const [serverList, localList] = await Promise.all([
      apiStore.list(),
      indexedDbStore.list(),
    ]);
    const serverIds = new Set(serverList.map((item) => item.id));

    for (const summary of localList) {
      if (serverIds.has(summary.id)) continue;
      const record = await indexedDbStore.load(summary.id);
      const { version: _version, ...withoutVersion } = record;
      await apiStore.save(withoutVersion as TournamentRecord);
      migrated++;
    }
  } catch (error) {
    completed = false;
    console.warn('No se pudieron subir los torneos locales al servidor.', error);
  }

  if (completed) {
    try {
      localStorage.setItem(MIGRATION_KEY, 'done');
    } catch {
      // Sin localStorage la migración se reintentará, pero es idempotente.
    }
  }

  return migrated;
}

export function getTournamentStore(): TournamentStore {
  return active;
}

export function getStoreMode(): StoreMode {
  return active.mode;
}

export async function login(user: string, password: string): Promise<void> {
  await apiStore.login?.(user, password);
}

export async function logout(): Promise<void> {
  await apiStore.logout?.();
}

export async function checkSession(): Promise<boolean> {
  return apiStore.checkSession?.() ?? false;
}

export function subscribeToStore(listener: (event: StoreEvent) => void): () => void {
  return active.subscribe?.(listener) ?? (() => {});
}
