import type { ServerResponse } from 'node:http';

export interface TournamentEvent {
  type: 'created' | 'updated' | 'deleted';
  id: string;
  version: number;
}

interface Client {
  response: ServerResponse;
  tournamentId?: string;
}

/**
 * Mantiene las conexiones SSE abiertas y reparte los cambios a todos los
 * dispositivos. Si se indica un torneo, solo recibe eventos de ese torneo.
 */
export class EventHub {
  private readonly clients = new Set<Client>();

  subscribe(response: ServerResponse, tournamentId?: string): () => void {
    const client: Client = { response, tournamentId };
    this.clients.add(client);
    return () => {
      this.clients.delete(client);
    };
  }

  broadcast(event: TournamentEvent): void {
    const payload = `event: change\ndata: ${JSON.stringify(event)}\n\n`;

    for (const client of this.clients) {
      if (client.tournamentId && client.tournamentId !== event.id) continue;
      try {
        client.response.write(payload);
      } catch {
        this.clients.delete(client);
      }
    }
  }

  close(): void {
    for (const client of this.clients) {
      try {
        client.response.end();
      } catch {
        // La conexión ya estaba cerrada.
      }
    }
    this.clients.clear();
  }
}
