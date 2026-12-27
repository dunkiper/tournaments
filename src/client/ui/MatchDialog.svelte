<script lang="ts">
  import type { Match } from 'brackets-model';
  import type { TournamentRecord, SetScore } from '../../core/types';
  import { MatchStatus } from '../../core/types';
  import {
    matchNote,
    matchSets,
    matchWalkover,
    participantMembers,
    participantName,
  } from '../../core/tournament';
  import {
    emptySet,
    globalResult,
    isSetStarted,
    setWinner,
    validateSet,
  } from '../../core/tennis';
  import { roundLabel } from '../format';
  import type { SaveMatchOptions } from '../../core/match';

  export let record: TournamentRecord;
  export let match: Match;
  export let onClose: () => void;
  export let onSave: (options: SaveMatchOptions) => Promise<void>;

  const initialSets = matchSets(match);
  let sets: SetScore[] = initialSets.length
    ? initialSets.map((set) => ({ ...set }))
    : [emptySet()];
  let walkover = matchWalkover(match);
  let note = matchNote(match);
  let error = '';
  let saving = false;

  $: stage = record.db.stage.find((item) => item.id === match.stage_id);
  $: inRoundRobin = stage?.type === 'round_robin';
  $: scoring = record.config.scoring;
  $: allowDraws = inRoundRobin && scoring.allowDrawsInGroups;
  $: global = globalResult(sets, true, allowDraws);
  $: player1 = participantName(record, match.opponent1?.id);
  $: player2 = participantName(record, match.opponent2?.id);
  $: members1 = participantMembers(record, match.opponent1?.id);
  $: members2 = participantMembers(record, match.opponent2?.id);
  $: isTeam = record.config.participantType === 'team';
  $: startedSets = sets.filter(isSetStarted);
  $: invalidSets = startedSets
    .map((set) => validateSet(set, scoring))
    .filter((validation) => !validation.valid);
  $: hasInvalid = invalidSets.length > 0 && !scoring.allowInvalidSets;
  $: alreadyFinished =
    match.status === MatchStatus.Completed || match.status === MatchStatus.Archived;

  function updateSet(index: number, side: 'a' | 'b', raw: string) {
    const value = Math.max(0, Math.floor(Number(raw) || 0));
    sets = sets.map((set, i) => (i === index ? { ...set, [side]: value } : set));
  }

  function addSet() {
    sets = [...sets, emptySet()];
  }

  function removeSet(index: number) {
    sets = sets.filter((_, i) => i !== index);
    if (sets.length === 0) sets = [emptySet()];
  }

  async function save(finish: boolean) {
    error = '';
    if (hasInvalid) {
      error = invalidSets[0]?.message ?? 'Hay un set inválido.';
      return;
    }
    if (finish) {
      const result = globalResult(sets, true, allowDraws);
      if (!result.valid) {
        error = result.message ?? 'Resultado inválido.';
        return;
      }
      if (startedSets.length === 0) {
        error = 'Añade al menos un set para finalizar el partido.';
        return;
      }
    }

    saving = true;
    try {
      await onSave({
        matchId: match.id,
        sets: sets.filter(isSetStarted),
        finished: finish,
        walkover: finish ? walkover : undefined,
        note,
      });
    } catch (caught) {
      error = caught instanceof Error ? caught.message : String(caught);
    } finally {
      saving = false;
    }
  }

  async function saveWalkover(side: 'a' | 'b') {
    error = '';
    saving = true;
    try {
      await onSave({
        matchId: match.id,
        sets: [],
        finished: true,
        walkover: side,
        note,
      });
    } catch (caught) {
      error = caught instanceof Error ? caught.message : String(caught);
    } finally {
      saving = false;
    }
  }

  function handleBackdrop(event: MouseEvent) {
    if (event.target === event.currentTarget) onClose();
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') onClose();
  }
</script>

<svelte:window on:keydown={handleKeydown} />

<div class="modal-backdrop" role="presentation" on:click={handleBackdrop}>
  <div class="modal card" role="dialog" aria-modal="true" aria-label="Resultado del partido">
    <header class="modal-head">
      <div>
        <p class="eyebrow">{roundLabel(record, match)}</p>
        <h2>Resultado del partido</h2>
      </div>
      <button class="icon-button" type="button" on:click={onClose} aria-label="Cerrar">✕</button>
    </header>

    <div class="scoreboard">
      <div class="player-name">
        {player1}
        {#if isTeam && members1.length > 0}
          <small class="members">{members1.join(' + ')}</small>
        {/if}
      </div>
      <div class="big-score">
        <span>{global.a}</span>
        <span class="dash">–</span>
        <span>{global.b}</span>
      </div>
      <div class="player-name">
        {player2}
        {#if isTeam && members2.length > 0}
          <small class="members">{members2.join(' + ')}</small>
        {/if}
      </div>
    </div>

    {#if walkover}
      <div class="walkover-banner">
        <span>Walkover: gana {walkover === 'a' ? player1 : player2}.</span>
        <button class="btn tiny ghost" type="button" on:click={() => (walkover = undefined)}>
          Quitar W/O
        </button>
      </div>
    {/if}

    <div class="sets-table">
      <div class="sets-head">
        <span>Set</span>
        <span>{player1}</span>
        <span>{player2}</span>
        <span></span>
      </div>
      {#each sets as set, index}
        {@const winner = setWinner(set)}
        <div class="set-row" class:set-a={winner === 'a'} class:set-b={winner === 'b'}>
          <span class="set-number">{index + 1}</span>
          <input
            type="number"
            min="0"
            inputmode="numeric"
            placeholder="0"
            value={set.a}
            on:focus={(event) => {
              if (event.currentTarget.value === '0') event.currentTarget.value = '';
            }}
            on:blur={(event) => {
              if (event.currentTarget.value === '') event.currentTarget.value = '0';
            }}
            on:input={(event) => updateSet(index, 'a', event.currentTarget.value)}
          />
          <input
            type="number"
            min="0"
            inputmode="numeric"
            placeholder="0"
            value={set.b}
            on:focus={(event) => {
              if (event.currentTarget.value === '0') event.currentTarget.value = '';
            }}
            on:blur={(event) => {
              if (event.currentTarget.value === '') event.currentTarget.value = '0';
            }}
            on:input={(event) => updateSet(index, 'b', event.currentTarget.value)}
          />
          <button
            class="icon-button small"
            type="button"
            title="Eliminar set"
            on:click={() => removeSet(index)}
          >✕</button>
        </div>
      {/each}
    </div>

    <button class="btn ghost add-set" type="button" on:click={addSet}>+ Añadir set</button>

    {#if hasInvalid}
      <p class="error">{invalidSets[0]?.message}</p>
    {:else if scoring.allowInvalidSets && invalidSets.length > 0}
      <p class="warn">{invalidSets[0]?.message} (permitido por configuración)</p>
    {/if}

    {#if global.draw && global.valid && startedSets.length > 0}
      <p class="notice">El resultado global está empatado a sets.</p>
    {/if}

    <label class="field">
      <span>Nota (opcional)</span>
      <input type="text" bind:value={note} placeholder="Incidencias, retirada, etc." />
    </label>

    <div class="walkover-actions">
      <span class="muted">Walkover:</span>
      <button class="btn tiny ghost" type="button" on:click={() => saveWalkover('a')} disabled={saving}>
        Gana {player1}
      </button>
      <button class="btn tiny ghost" type="button" on:click={() => saveWalkover('b')} disabled={saving}>
        Gana {player2}
      </button>
    </div>

    {#if error}
      <p class="error">{error}</p>
    {/if}

    <footer class="modal-foot">
      <button class="btn ghost" type="button" on:click={onClose} disabled={saving}>Cancelar</button>
      <div class="foot-actions">
        {#if alreadyFinished}
          <button
            class="btn ghost"
            type="button"
            title="Quita el ganador y guarda el partido como borrador"
            on:click={() => save(false)}
            disabled={saving || hasInvalid}
          >
            Volver a borrador
          </button>
        {:else}
          <button class="btn ghost" type="button" on:click={() => save(false)} disabled={saving || hasInvalid}>
            Guardar borrador
          </button>
        {/if}
        <button class="btn primary" type="button" on:click={() => save(true)} disabled={saving || hasInvalid}>
          {saving ? 'Guardando…' : alreadyFinished ? 'Guardar cambios' : 'Finalizar partido'}
        </button>
      </div>
    </footer>
  </div>
</div>
