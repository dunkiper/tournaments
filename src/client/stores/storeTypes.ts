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
}
