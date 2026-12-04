import type { BracketsManager } from 'brackets-manager';
import type { Database } from 'brackets-model';

export function getManager(): BracketsManager {
  if (!window.bracketsManager) {
    throw new Error('brackets-manager no está cargado. Revisa el script de vendor.');
  }
  return window.bracketsManager;
}

export function resetManager(): void {
  window.inMemoryDatabase.reset();
}

export async function loadDb(db: Database): Promise<void> {
  resetManager();
  await getManager().import(db, false);
}

export async function exportDb(): Promise<Database> {
  return getManager().export();
}
