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

/**
 * Crea un manager y una base de datos independientes usando las clases que
 * expone el bundle UMD del visor. Sirve para generar cuadros provisionales sin
 * tocar el torneo cargado.
 */
export function createIsolatedManager(): BracketsManager {
  if (!window.bracketsManager || !window.inMemoryDatabase) {
    throw new Error('brackets-manager no está cargado. Revisa el script de vendor.');
  }
  const Manager = window.bracketsManager.constructor as new (storage: unknown) => BracketsManager;
  const Database = window.inMemoryDatabase.constructor as new () => unknown;
  return new Manager(new Database());
}

export async function loadDb(db: Database): Promise<void> {
  resetManager();
  await getManager().import(db, false);
}

export async function exportDb(): Promise<Database> {
  return getManager().export();
}
