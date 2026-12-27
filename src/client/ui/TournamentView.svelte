<script lang="ts">
  import type { Database, Match } from 'brackets-model';
  import type { MatchWithMetadata } from 'brackets-viewer';
  import { bracketViewer, type ViewerParams } from '../viewer';
  import { dragScroll } from '../dragScroll';
  import {
    buildProjectedPlayoffs,
    formatLabel,
    generatePlayoffs,
    getEliminationStage,
    getPodium,
    isGroupStageComplete,
    isMatchPlayable,
    type PodiumEntry,
  } from '../../core/tournament';
  import { saveMatch, type SaveMatchOptions } from '../../core/match';
  import { downloadJson } from '../stores/fileStore';
  import { formatDate, statusLabel } from '../format';
  import type { TournamentRecord } from '../../core/types';
  import MatchesPanel from './MatchesPanel.svelte';
  import MatchDialog from './MatchDialog.svelte';
  import SettingsPanel from './SettingsPanel.svelte';

  export let record: TournamentRecord;
  export let onBack: () => void;
  export let onSaved: (record: TournamentRecord) => Promise<void> | void;
  export let onDeleted: (id: string) => void;
  export let notify: (message: string, kind?: 'info' | 'error') => void;

  type Tab = 'bracket' | 'matches' | 'settings';

  let tab: Tab = 'bracket';
  let selectedMatch: Match | null = null;
  let groupComplete = false;
  let podium: PodiumEntry[] = [];
  let projectedDb: Database | null = null;
  let busy = false;
  let derivedKey = '';

  $: formatText = formatLabel(record.config.format);
  $: playerCount = record.db.participant.length;
  $: participantLabel = record.config.participantType === 'team' ? 'equipos' : 'jugadores';
  $: eliminationStage = getEliminationStage(record);
  $: showGenerate =
    record.config.format === 'groups_then_elimination' && !eliminationStage && groupComplete;
  $: viewerParams = {
    data: {
      stages: record.db.stage,
      matches: record.db.match,
      matchGames: record.db.match_game,
      participants: record.db.participant,
    },
    onMatchClick: handleMatchClick,
  } satisfies ViewerParams;
  $: projectedViewerParams = projectedDb
    ? {
        data: {
          stages: projectedDb.stage,
          matches: projectedDb.match,
          matchGames: projectedDb.match_game,
          participants: projectedDb.participant,
        },
        onMatchClick: () => {},
      } satisfies ViewerParams
    : null;

  $: if (record.updatedAt !== derivedKey) {
    derivedKey = record.updatedAt;
    void refreshDerived(record);
  }

  async function refreshDerived(current: TournamentRecord) {
    try {
      groupComplete =
        current.config.format === 'groups_then_elimination' && !getEliminationStage(current)
          ? await isGroupStageComplete(current)
          : false;
      podium = await getPodium(current);
      projectedDb = await buildProjectedPlayoffs(current);
    } catch {
      groupComplete = false;
      podium = [];
      projectedDb = null;
    }
  }

  function handleMatchClick(match: MatchWithMetadata) {
    if (!isMatchPlayable(match)) return;
    const stored = record.db.match.find((item) => item.id === match.id);
    if (stored) selectedMatch = stored;
  }

  async function handleSaveMatch(options: SaveMatchOptions) {
    const updated = await saveMatch(record, options);
    await onSaved(updated);
    selectedMatch = null;
    notify(options.finished ? 'Resultado guardado.' : 'Borrador guardado.');
  }

  async function handleGenerate() {
    busy = true;
    try {
      const updated = await generatePlayoffs(record);
      await onSaved(updated);
      notify('Eliminatoria creada con los clasificados.');
    } catch (error) {
      notify(errorMessage(error), 'error');
    } finally {
      busy = false;
    }
  }

  async function handleRename(name: string) {
    const updated: TournamentRecord = {
      ...record,
      name: name.trim() || record.name,
      updatedAt: new Date().toISOString(),
    };
    await onSaved(updated);
    notify('Nombre actualizado.');
  }

  function handleExport() {
    downloadJson(record);
  }

  function handleDelete() {
    onDeleted(record.id);
  }

  function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
</script>

<section class="page tournament-view">
  <div class="tournament-head">
    <div class="head-main">
      <button class="btn ghost small" type="button" on:click={onBack}>← Torneos</button>
      <div>
        <div class="title-row">
          <h1>{record.name}</h1>
          <span class="badge status-{record.status}">{statusLabel(record.status)}</span>
        </div>
        <p class="meta">
          {formatText} · {playerCount} {participantLabel} · Actualizado {formatDate(record.updatedAt)}
        </p>
      </div>
    </div>
    <div class="head-actions">
      <button class="btn ghost small" type="button" on:click={handleExport}>Exportar</button>
      <button class="btn danger small" type="button" on:click={handleDelete}>Borrar</button>
    </div>
  </div>

  {#if podium.length > 0}
    <div class="podium-banner">
      <div class="podium-head">
        <span class="trophy">🏆</span>
        <div>
          <p class="eyebrow">Resultado final</p>
          <h2>Podio del torneo</h2>
        </div>
      </div>
      <div class="podium-grid">
        {#each podium as place (place.rank)}
          <div class="podium-place place-{place.rank}">
            <span class="medal">
              {place.rank === 1 ? '🥇' : place.rank === 2 ? '🥈' : '🥉'}
            </span>
            <div class="podium-info">
              <span class="place-label">
                {place.rank === 1
                  ? place.names.length > 1
                    ? 'Campeones'
                    : 'Campeón'
                  : place.rank === 2
                    ? place.names.length > 1
                      ? 'Subcampeones'
                      : 'Subcampeón'
                    : place.names.length > 1
                      ? 'Bronce compartido'
                      : 'Tercer puesto'}
              </span>
              {#each place.names as name}
                <strong>{name}</strong>
              {/each}
            </div>
          </div>
        {/each}
      </div>
    </div>
  {/if}

  {#if showGenerate}
    <div class="generate-banner">
      <div>
        <strong>Fase de grupos completa</strong>
        <p>Ya se pueden calcular los clasificados y crear el cuadro final.</p>
      </div>
      <button class="btn primary" type="button" on:click={handleGenerate} disabled={busy}>
        {busy ? 'Generando…' : 'Generar eliminatoria'}
      </button>
    </div>
  {/if}

  <div class="tabs">
    <button class="tab" class:active={tab === 'bracket'} type="button" on:click={() => (tab = 'bracket')}>
      Cuadro
    </button>
    <button class="tab" class:active={tab === 'matches'} type="button" on:click={() => (tab = 'matches')}>
      Partidos
    </button>
    <button class="tab" class:active={tab === 'settings'} type="button" on:click={() => (tab = 'settings')}>
      Ajustes
    </button>
  </div>

  {#if tab === 'bracket'}
    <div class="bracket-shell card" use:dragScroll>
      <div class="brackets-viewer" use:bracketViewer={viewerParams}></div>
    </div>

    {#if projectedViewerParams}
      <div class="projection-block">
        <div class="projection-head">
          <div>
            <p class="eyebrow">Proyección de la eliminatoria</p>
            <h2>Así quedarían los cruces</h2>
            <p class="muted">
              Calculado con la clasificación actual de los grupos. Los emparejamientos pueden
              cambiar hasta que se disputen todos los partidos del round robin.
            </p>
          </div>
          <span class="badge status-playoffs">Provisional</span>
        </div>
        <div class="bracket-shell card projection-bracket" use:dragScroll>
          <div class="brackets-viewer" use:bracketViewer={projectedViewerParams}></div>
        </div>
      </div>
    {/if}
  {:else if tab === 'matches'}
    <MatchesPanel {record} onEdit={(match) => (selectedMatch = match)} />
  {:else}
    <SettingsPanel {record} onRename={handleRename} onExport={handleExport} onDelete={handleDelete} />
  {/if}
</section>

{#if selectedMatch}
  {#key selectedMatch.id}
    <MatchDialog
      {record}
      match={selectedMatch}
      onClose={() => (selectedMatch = null)}
      onSave={handleSaveMatch}
    />
  {/key}
{/if}
