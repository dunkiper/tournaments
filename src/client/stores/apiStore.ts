import type { TournamentRecord, TournamentSummary } from '../../core/types';
import type { StoreEvent, TournamentStore } from './storeTypes';

export class StoreConflictError extends Error {
  constructor(readonly currentVersion?: number) {
    super('El torneo ha cambiado en otro dispositivo. Se ha recargado la versión más reciente.');
    this.name = 'StoreConflictError';
  }
}

export class StoreUnauthenticatedError extends Error {
  constructor() {
    super('No hay una sesión activa o ha expirado.');
    this.name = 'StoreUnauthenticatedError';
  }
}

async function errorFrom(response: Response): Promise<Error> {
  let detail = '';
  try {
    const body = (await response.json()) as { message?: string };
    detail = body.message ?? '';
  } catch {
    detail = '';
  }
  return new Error(detail || `El servidor respondió con ${response.status}.`);
}

async function conflictFrom(response: Response): Promise<StoreConflictError> {
  let currentVersion: number | undefined;
  try {
    const body = (await response.json()) as { currentVersion?: number };
    currentVersion = body.currentVersion;
  } catch {
    currentVersion = undefined;
  }
  return new StoreConflictError(currentVersion);
}

async function readJson<T>(response: Response): Promise<T> {
  if (response.status === 401) throw new StoreUnauthenticatedError();
  if (!response.ok) throw await errorFrom(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

async function createRecord(record: TournamentRecord): Promise<TournamentRecord> {
  const response = await fetch('/api/tournaments', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(record),
  });

  if (response.status === 409) {
    const current = await loadRecord(record.id);
    return saveRecord({ ...record, version: current.version });
  }

  return readJson<TournamentRecord>(response);
}

async function saveRecord(record: TournamentRecord): Promise<TournamentRecord> {
  if (typeof record.version !== 'number') {
    return createRecord(record);
  }

  const response = await fetch(`/api/tournaments/${encodeURIComponent(record.id)}`, {
    method: 'PUT',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'If-Match': `"${record.version}"`,
    },
    body: JSON.stringify(record),
  });

  if (response.status === 404) {
    return createRecord(record);
  }
  if (response.status === 409) {
    const current = await loadRecord(record.id);
    return saveRecord({ ...record, version: current.version });
  }
  return readJson<TournamentRecord>(response);
}

async function loadRecord(id: string): Promise<TournamentRecord> {
  return readJson<TournamentRecord>(
    await fetch(`/api/tournaments/${encodeURIComponent(id)}`, {
      headers: { Accept: 'application/json' },
    }),
  );
}

export const apiStore: TournamentStore = {
  mode: 'server',

  async init(): Promise<void> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1500);
    try {
      const response = await fetch('/api/health', {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) throw new Error(`API no disponible (${response.status}).`);
      await response.json();
    } finally {
      clearTimeout(timeout);
    }
  },

  async login(user: string, password: string): Promise<void> {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ user, password }),
    });

    if (response.status === 401) {
      throw new Error('Usuario o contraseña incorrectos.');
    }
    if (!response.ok) {
      throw await errorFrom(response);
    }
    await response.json();
  },

  async logout(): Promise<void> {
    await fetch('/api/logout', {
      method: 'POST',
      headers: { Accept: 'application/json' },
    });
  },

  async checkSession(): Promise<boolean> {
    const response = await fetch('/api/session', {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return false;
    const body = (await response.json()) as { authenticated?: boolean };
    return body.authenticated === true;
  },

  async list(): Promise<TournamentSummary[]> {
    return readJson<TournamentSummary[]>(
      await fetch('/api/tournaments', { headers: { Accept: 'application/json' } }),
    );
  },

  load: loadRecord,
  save: saveRecord,

  async remove(id: string): Promise<void> {
    const response = await fetch(`/api/tournaments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok && response.status !== 404) {
      throw await errorFrom(response);
    }
  },

  subscribe(listener: (event: StoreEvent) => void): () => void {
    const source = new EventSource('/api/events');
    const handler = (event: MessageEvent<string>) => {
      try {
        listener(JSON.parse(event.data) as StoreEvent);
      } catch {
        // Ignoramos eventos con un formato inesperado.
      }
    };
    source.addEventListener('change', handler);
    return () => {
      source.removeEventListener('change', handler);
      source.close();
    };
  },
};
