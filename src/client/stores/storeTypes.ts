import type { TournamentRecord, TournamentSummary } from '../../core/types';

export type StoreMode = 'local' | 'server';

export interface StoreEvent {
  type: 'created' | 'updated' | 'deleted';
  id: string;
  version: number;
}

export interface TournamentStore {
  readonly mode: StoreMode;
  init?(): Promise<void>;
  list(): Promise<TournamentSummary[]>;
  load(id: string): Promise<TournamentRecord>;
  save(record: TournamentRecord): Promise<TournamentRecord>;
  remove(id: string): Promise<void>;
  subscribe?(listener: (event: StoreEvent) => void): () => void;
  /** Inicia sesión con usuario y contraseña. Solo en modo servidor. */
  login?(user: string, password: string): Promise<void>;
  /** Cierra la sesión. Solo en modo servidor. */
  logout?(): Promise<void>;
  /** Verifica si hay una sesión activa. Solo en modo servidor. */
  checkSession?(): Promise<boolean>;
}
