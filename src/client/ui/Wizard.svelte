<script lang="ts">
  import { parsePlayers, shuffle, nextPowerOfTwo, validateTeamPlayers } from '../../core/players';
  import { formatLabel } from '../../core/tournament';
  import type {
    EliminationType,
    GrandFinalType,
    NewTournamentInput,
    ParticipantType,
    RoundRobinMode,
    TournamentConfig,
    TournamentFormat,
  } from '../../core/types';

  export let onCancel: () => void;
  export let onCreate: (input: NewTournamentInput) => Promise<void> | void;

  const exampleIndividual = [
    'Juan Pérez',
    'María López',
    'Carlos Ruiz',
    'Ana Torres',
    'Diego Martín',
    'Lucía Gómez',
    'Pablo Sánchez',
    'Elena Vidal',
  ].join('\n');

  const exampleTeam = [
    'Ana Torres; Luis García',
    'María López; Pablo Sánchez',
    'Carlos Ruiz; Diego Martín',
    'Lucía Gómez; Elena Vidal',
  ].join('\n');

  let step = 1;
  let name = 'Torneo de tenis de mesa';
  let format: TournamentFormat = 'groups_then_elimination';
  let playersText = '';
  let participantType: ParticipantType = 'individual';
  let teamSize = 2;
  let groupCount = 4;
  let qualifiersPerGroup = 2;
  let roundRobinMode: RoundRobinMode = 'simple';
  let elimination: EliminationType = 'single';
  let grandFinal: GrandFinalType = 'simple';
  let consolationFinal = false;
  let pointsToWin = 11;
  let winBy = 2;
  let allowInvalidSets = false;
  let allowDrawsInGroups = true;
  let shuffleSeeding = true;
  let error = '';
  let submitting = false;

  $: players = parsePlayers(playersText, participantType, teamSize);
  $: teamErrors = participantType === 'team' ? validateTeamPlayers(players, teamSize) : [];
  $: playerCount = players.length;
  $: maxGroups = Math.max(1, Math.floor(playerCount / 2));
  $: groupSize = groupCount > 0 ? Math.ceil(playerCount / groupCount) : 0;
  $: qualifiersMax = Math.max(1, Math.floor(playerCount / Math.max(1, groupCount)));
  $: needsGroups = format === 'round_robin' || format === 'groups_then_elimination';
  $: needsElimination =
    format === 'single_elimination' ||
    format === 'double_elimination' ||
    format === 'groups_then_elimination';
  $: totalQualified = needsGroups ? groupCount * qualifiersPerGroup : playerCount;
  $: bracketSize = needsElimination ? nextPowerOfTwo(totalQualified) : 0;
  $: byeCount = needsElimination ? bracketSize - totalQualified : 0;
  // El partido por el tercer puesto necesita dos semifinales (cuadro >= 4).
  $: consolationAllowed = !needsElimination || bracketSize >= 4;
  $: canCreate =
    name.trim().length > 0 &&
    playerCount >= 2 &&
    teamErrors.length === 0 &&
    (!needsGroups ||
      (groupCount >= 1 &&
        groupCount <= maxGroups &&
        qualifiersPerGroup >= 1 &&
        qualifiersPerGroup <= qualifiersMax)) &&
    (!needsGroups || !needsElimination || totalQualified >= 2);

  const formats: { value: TournamentFormat; title: string; description: string }[] = [
    {
      value: 'groups_then_elimination',
      title: 'Grupos + eliminación',
      description: 'Fase de grupos round robin y después cuadro final.',
    },
    {
      value: 'round_robin',
      title: 'Solo round robin',
      description: 'Todos contra todos, con grupos opcionales.',
    },
    {
      value: 'single_elimination',
      title: 'Eliminación simple',
      description: 'Una derrota y quedas fuera.',
    },
    {
      value: 'double_elimination',
      title: 'Eliminación doble',
      description: 'Cuadro de ganadores y de perdedores.',
    },
  ];

  function next() {
    error = '';
    if (step === 1 && name.trim().length === 0) {
      error = 'Pon un nombre al torneo.';
      return;
    }
    if (step === 2 && playerCount < 2) {
      error = 'Necesitas al menos 2 jugadores.';
      return;
    }
    step = Math.min(3, step + 1);
  }

  function back() {
    error = '';
    if (step === 1) {
      onCancel();
      return;
    }
    step -= 1;
  }

  async function submit() {
    error = '';
    if (!canCreate) {
      error = 'Revisa la configuración: hay valores fuera de rango.';
      return;
    }

    const config: TournamentConfig = {
      format,
      groupCount: needsGroups ? groupCount : 0,
      qualifiersPerGroup,
      roundRobinMode,
      elimination:
        format === 'double_elimination'
          ? 'double'
          : format === 'single_elimination'
            ? 'single'
            : elimination,
      grandFinal,
      consolationFinal: consolationAllowed && consolationFinal,
      scoring: {
        pointsToWin,
        winBy,
        allowInvalidSets,
        allowDrawsInGroups,
      },
      crossing: 'seeded',
      participantType,
      teamSize: participantType === 'team' ? teamSize : undefined,
    };

    const ordered = shuffleSeeding ? shuffle(players) : players;
    submitting = true;
    try {
      await onCreate({ name: name.trim(), players: ordered, config });
    } catch (caught) {
      error = caught instanceof Error ? caught.message : String(caught);
    } finally {
      submitting = false;
    }
  }
</script>

<section class="page wizard">
  <div class="wizard-head">
    <div>
      <p class="eyebrow">Nuevo torneo</p>
      <h1>{step === 1 ? 'Formato' : step === 2 ? 'Jugadores' : 'Opciones'}</h1>
    </div>
    <div class="steps">
      {#each [1, 2, 3] as value}
        <span class="step-dot" class:active={step === value} class:done={step > value}>{value}</span>
      {/each}
    </div>
  </div>

  <div class="card wizard-card">
    {#if step === 1}
      <label class="field">
        <span>Nombre del torneo</span>
        <input type="text" bind:value={name} placeholder="Torneo de verano" />
      </label>

      <div class="field">
        <span>Formato</span>
        <div class="format-grid">
          {#each formats as option}
            <button
              type="button"
              class="format-option"
              class:selected={format === option.value}
              on:click={() => (format = option.value)}
            >
              <strong>{option.title}</strong>
              <small>{option.description}</small>
            </button>
          {/each}
        </div>
      </div>
    {:else if step === 2}
      <div class="field">
        <span>Tipo de participante</span>
        <div class="segmented">
          <button
            type="button"
            class="segment"
            class:active={participantType === 'individual'}
            on:click={() => (participantType = 'individual')}
          >
            Individuales
          </button>
          <button
            type="button"
            class="segment"
            class:active={participantType === 'team'}
            on:click={() => (participantType = 'team')}
          >
            Equipos (dobles)
          </button>
        </div>
      </div>

      {#if participantType === 'team'}
        <label class="field">
          <span>Tamaño del equipo</span>
          <input type="number" min="2" max="8" bind:value={teamSize} />
          <small class="muted">Por defecto 2 (dobles). Puedes subirlo para otros deportes.</small>
        </label>
      {/if}

      <div class="field">
        <span>{participantType === 'team' ? 'Equipos en bloque' : 'Jugadores en bloque'}</span>
        <textarea
          rows="10"
          bind:value={playersText}
          placeholder={participantType === 'team'
            ? 'Un equipo por línea:\nAna Torres; Luis García\nPareja 2; María López; Pablo Sánchez'
            : 'Un jugador por línea:\nJuan Pérez\nMaría López\nCarlos Ruiz'}
        ></textarea>
        <div class="field-row">
          <small class="muted">
            {playerCount} {participantType === 'team' ? 'equipos' : 'jugadores'} detectados
          </small>
          <div class="inline-actions">
            <button
              class="btn tiny ghost"
              type="button"
              on:click={() =>
                (playersText = participantType === 'team' ? exampleTeam : exampleIndividual)}
            >
              Cargar ejemplo
            </button>
            <button class="btn tiny ghost" type="button" on:click={() => (playersText = '')}>
              Limpiar
            </button>
          </div>
        </div>
        {#if participantType === 'team'}
          <small class="muted">
            Formato: <code>Nombre opcional; Jugador 1; Jugador 2</code>. Si no pones nombre,
            se usa «Jugador 1 / Jugador 2».
          </small>
        {/if}
      </div>

      {#if teamErrors.length > 0}
        <div class="notice error">
          {#each teamErrors as teamError}
            <p>{teamError}</p>
          {/each}
        </div>
      {/if}

      {#if playerCount > 0}
        <div class="chips">
          {#each players.slice(0, 12) as player}
            <span class="chip">{player.name}</span>
          {/each}
          {#if players.length > 12}
            <span class="chip muted">+{players.length - 12} más</span>
          {/if}
        </div>
      {/if}
    {:else}
      {#if needsGroups}
        <div class="options-grid">
          <label class="field">
            <span>Número de grupos</span>
            <input type="number" min="1" max={maxGroups} bind:value={groupCount} />
            <small class="muted">Máximo {maxGroups} para {playerCount} jugadores.</small>
          </label>
          {#if needsElimination}
            <label class="field">
              <span>Clasificados por grupo</span>
              <input type="number" min="1" max={qualifiersMax} bind:value={qualifiersPerGroup} />
              <small class="muted">Total: {totalQualified} clasificados.</small>
            </label>
          {/if}
          <label class="field">
            <span>Round robin</span>
            <select bind:value={roundRobinMode}>
              <option value="simple">Simple (una vuelta)</option>
              <option value="double">Doble (ida y vuelta)</option>
            </select>
          </label>
        </div>
      {/if}

      {#if needsElimination}
        <div class="options-grid">
          {#if format === 'groups_then_elimination'}
            <label class="field">
              <span>Eliminación</span>
              <select bind:value={elimination}>
                <option value="single">Simple</option>
                <option value="double">Doble</option>
              </select>
            </label>
          {/if}
          {#if elimination === 'double' || format === 'double_elimination'}
            <label class="field">
              <span>Gran final</span>
              <select bind:value={grandFinal}>
                <option value="simple">Simple</option>
                <option value="double">Doble (reset)</option>
                <option value="none">Sin gran final</option>
              </select>
            </label>
          {:else}
            <label class="checkbox-field">
              <input
                type="checkbox"
                bind:checked={consolationFinal}
                disabled={!consolationAllowed}
              />
              <span>Tercer puesto</span>
            </label>
            {#if needsElimination && !consolationAllowed}
              <small class="muted">
                El tercer puesto necesita un cuadro de 4 o más participantes.
              </small>
            {/if}
          {/if}
        </div>
      {/if}

      <div class="options-grid">
        <label class="field">
          <span>Puntos para ganar un set</span>
          <input type="number" min="1" max="50" bind:value={pointsToWin} />
        </label>
        <label class="field">
          <span>Ganar por diferencia de</span>
          <input type="number" min="1" max="10" bind:value={winBy} />
        </label>
      </div>

      <div class="checkbox-list">
        <label class="checkbox-field">
          <input type="checkbox" bind:checked={shuffleSeeding} />
          <span>Aleatorizar siembra</span>
        </label>
        <label class="checkbox-field">
          <input type="checkbox" bind:checked={allowInvalidSets} />
          <span>Permitir sets con marcador no reglamentario</span>
        </label>
        {#if needsGroups}
          <label class="checkbox-field">
            <input type="checkbox" bind:checked={allowDrawsInGroups} />
            <span>Permitir empates en la fase de grupos</span>
          </label>
        {/if}
      </div>

      <div class="summary">
        <h3>Resumen</h3>
        <p><strong>{name || 'Sin nombre'}</strong></p>
        <p>{formatLabel(format)} · {playerCount} {participantType === 'team' ? 'equipos' : 'jugadores'}</p>
        {#if needsGroups}
          <p>{groupCount} grupos · {qualifiersPerGroup} clasificados por grupo</p>
        {/if}
        {#if needsElimination && byeCount > 0}
          <p>Cuadro de {bracketSize}: se añadirán {byeCount} BYEs para completarlo.</p>
        {/if}
        <p>Sets a {pointsToWin} puntos, ganar por {winBy}.</p>
      </div>
    {/if}

    {#if error}
      <p class="error">{error}</p>
    {/if}

    <div class="wizard-footer">
      <button class="btn ghost" type="button" on:click={back}>{step === 1 ? 'Cancelar' : 'Atrás'}</button>
      {#if step < 3}
        <button class="btn primary" type="button" on:click={next}>Siguiente</button>
      {:else}
        <button class="btn primary" type="button" on:click={submit} disabled={submitting || !canCreate}>
          {submitting ? 'Creando…' : 'Crear torneo'}
        </button>
      {/if}
    </div>
  </div>
</section>
