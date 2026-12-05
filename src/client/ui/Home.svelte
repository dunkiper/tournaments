<script lang="ts">
  import { readRecordFile } from '../stores/fileStore';
  import { formatLabel } from '../../core/tournament';
  import { formatDate, statusLabel } from '../format';
  import type { TournamentRecord, TournamentSummary } from '../../core/types';

  export let summaries: TournamentSummary[];
  export let onOpen: (id: string) => void;
  export let onNew: () => void;
  export let onImport: (record: TournamentRecord) => void;
  export let onDelete: (id: string) => void;
  export let notify: (message: string, kind?: 'info' | 'error') => void;

  let importing = false;

  async function handleFile(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    importing = true;
    try {
      const record = await readRecordFile(file);
      onImport(record);
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error), 'error');
    } finally {
      importing = false;
      input.value = '';
    }
  }

</script>

<section class="page">
  <div class="hero">
    <div>
      <p class="eyebrow">Organiza tus partidos</p>
      <h1>Torneos de tenis de mesa</h1>
      <p class="hero-copy">
        Grupos, round robin, eliminación simple o doble y resultados por sets.
        Todo local, sin cuentas ni inscripciones.
      </p>
    </div>
    <div class="hero-actions">
      <button class="btn primary" type="button" on:click={onNew}>Nuevo torneo</button>
      <label class="btn ghost file-button">
        {importing ? 'Importando…' : 'Importar JSON'}
        <input type="file" accept="application/json,.json" on:change={handleFile} disabled={importing} />
      </label>
    </div>
  </div>

  {#if summaries.length === 0}
    <div class="empty-state card">
      <h2>Todavía no hay torneos</h2>
      <p>Crea el primero y pega la lista de jugadores en bloque.</p>
      <button class="btn primary" type="button" on:click={onNew}>Crear torneo</button>
    </div>
  {:else}
    <div class="tournament-grid">
      {#each summaries as summary (summary.id)}
        <div class="tournament-card-wrap">
          <button class="tournament-card card" type="button" on:click={() => onOpen(summary.id)}>
            <div class="card-top">
              <span class="badge status-{summary.status}">{statusLabel(summary.status)}</span>
            </div>
            <h2>{summary.name}</h2>
            <p class="meta">{formatLabel(summary.format)} · {summary.participantCount} {summary.participantType === 'team' ? 'equipos' : 'jugadores'}</p>
            <p class="meta muted">Actualizado {formatDate(summary.updatedAt)}</p>
            <span class="card-link">Abrir torneo →</span>
          </button>
          <button
            class="icon-button card-delete"
            type="button"
            title="Borrar torneo"
            on:click={() => onDelete(summary.id)}
          >✕</button>
        </div>
      {/each}
    </div>
  {/if}
</section>
