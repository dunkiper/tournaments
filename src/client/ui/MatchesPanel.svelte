<script lang="ts">
  import type { Match } from 'brackets-model';
  import type { TournamentRecord } from '../../core/types';
  import {
    isByeMatch,
    isMatchDone,
    isMatchPlayable,
    matchNote,
    matchSets,
    matchWalkover,
    participantMembers,
    participantName,
  } from '../../core/tournament';
  import { formatSets } from '../../core/tennis';
  import { matchStatusLabel, roundLabel } from '../format';

  export let record: TournamentRecord;
  export let onEdit: (match: Match) => void;

  let filter: 'pending' | 'all' = 'pending';

  $: matches = record.db.match
    .filter(isMatchPlayable)
    .filter((match) => filter === 'all' || !isMatchDone(match))
    .slice()
    .sort((a, b) => {
      const stageA = record.db.stage.find((stage) => stage.id === a.stage_id)?.number ?? 0;
      const stageB = record.db.stage.find((stage) => stage.id === b.stage_id)?.number ?? 0;
      if (stageA !== stageB) return stageA - stageB;
      const roundA = record.db.round.find((round) => round.id === a.round_id)?.number ?? 0;
      const roundB = record.db.round.find((round) => round.id === b.round_id)?.number ?? 0;
      if (roundA !== roundB) return roundA - roundB;
      return a.number - b.number;
    });

  function score(match: Match): string {
    if (isByeMatch(match)) return 'BYE';
    const a = match.opponent1?.score;
    const b = match.opponent2?.score;
    if (a === undefined && b === undefined) return '—';
    return `${a ?? 0} - ${b ?? 0}`;
  }

  function setsText(match: Match): string {
    return formatSets(matchSets(match));
  }

  function names(match: Match): [string, string] {
    return [
      participantName(record, match.opponent1?.id),
      participantName(record, match.opponent2?.id),
    ];
  }

  function membersOf(match: Match, side: 1 | 2): string[] {
    const id = side === 1 ? match.opponent1?.id : match.opponent2?.id;
    return participantMembers(record, id);
  }

  $: isTeam = record.config.participantType === 'team';
</script>

<section class="panel">
  <div class="panel-head">
    <div>
      <h2>Partidos</h2>
      <p class="muted">Pulsa un partido para añadir o editar los sets.</p>
    </div>
    <div class="segmented">
      <button class:active={filter === 'pending'} type="button" on:click={() => (filter = 'pending')}>
        Pendientes
      </button>
      <button class:active={filter === 'all'} type="button" on:click={() => (filter = 'all')}>
        Todos
      </button>
    </div>
  </div>

  {#if matches.length === 0}
    <div class="empty-state card">
      <p>No hay partidos {filter === 'pending' ? 'pendientes' : 'en este torneo'}.</p>
    </div>
  {:else}
    <div class="match-list">
      {#each matches as match (match.id)}
        {@const [nameA, nameB] = names(match)}
        {@const membersA = membersOf(match, 1)}
        {@const membersB = membersOf(match, 2)}
        {@const walkover = matchWalkover(match)}
        <button
          class="match-row card"
          class:done={isMatchDone(match)}
          type="button"
          on:click={() => onEdit(match)}
        >
          <div class="match-context">
            <span>{roundLabel(record, match)}</span>
            <span class="badge subtle">{matchStatusLabel(match)}</span>
          </div>
          <div class="match-main">
            <div class="players">
              <span class:winner={match.opponent1?.result === 'win'}>
                {nameA}
                {#if isTeam && membersA.length > 0}
                  <small class="members">{membersA.join(' + ')}</small>
                {/if}
              </span>
              <span class="vs">vs</span>
              <span class:winner={match.opponent2?.result === 'win'}>
                {nameB}
                {#if isTeam && membersB.length > 0}
                  <small class="members">{membersB.join(' + ')}</small>
                {/if}
              </span>
            </div>
            <div class="score-block">
              <strong>{score(match)}</strong>
              {#if setsText(match)}
                <small>{setsText(match)}</small>
              {/if}
              {#if walkover}
                <small class="warn">W/O</small>
              {/if}
            </div>
          </div>
          {#if matchNote(match)}
            <p class="note">{matchNote(match)}</p>
          {/if}
        </button>
      {/each}
    </div>
  {/if}
</section>
