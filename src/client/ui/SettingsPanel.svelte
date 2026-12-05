<script lang="ts">
  import type { TournamentRecord } from '../../core/types';
  import { formatLabel } from '../../core/tournament';
  import { formatDate, statusLabel } from '../format';

  export let record: TournamentRecord;
  export let onRename: (name: string) => Promise<void> | void;
  export let onExport: () => void;
  export let onDelete: () => void;

  let name = record.name;
  let error = '';

  async function saveName() {
    error = '';
    if (name.trim().length === 0) {
      error = 'El nombre no puede estar vacío.';
      return;
    }
    await onRename(name.trim());
  }
</script>

<section class="panel">
  <div class="panel-head">
    <div>
      <h2>Ajustes</h2>
      <p class="muted">Configuración del torneo y copia de seguridad.</p>
    </div>
  </div>

  <div class="settings-grid">
    <div class="card settings-card">
      <h3>Datos del torneo</h3>
      <label class="field">
        <span>Nombre</span>
        <input type="text" bind:value={name} />
      </label>
      {#if error}
        <p class="error">{error}</p>
      {/if}
      <button class="btn ghost" type="button" on:click={saveName}>Guardar nombre</button>

      <dl class="detail-list">
        <div><dt>Formato</dt><dd>{formatLabel(record.config.format)}</dd></div>
        <div><dt>Estado</dt><dd>{statusLabel(record.status)}</dd></div>
        <div><dt>Creado</dt><dd>{formatDate(record.createdAt)}</dd></div>
        <div><dt>Actualizado</dt><dd>{formatDate(record.updatedAt)}</dd></div>
        <div><dt>{record.config.participantType === 'team' ? 'Equipos' : 'Participantes'}</dt><dd>{record.db.participant.length}</dd></div>
        <div><dt>Partidos</dt><dd>{record.db.match.length}</dd></div>
      </dl>
    </div>

    <div class="card settings-card">
      <h3>Reglas</h3>
      <dl class="detail-list">
        <div><dt>Puntos por set</dt><dd>{record.config.scoring.pointsToWin}</dd></div>
        <div><dt>Ganar por</dt><dd>{record.config.scoring.winBy}</dd></div>
        <div>
          <dt>Sets no reglamentarios</dt>
          <dd>{record.config.scoring.allowInvalidSets ? 'Permitidos' : 'Bloqueados'}</dd>
        </div>
        {#if record.config.format === 'groups_then_elimination' || record.config.format === 'round_robin'}
          <div><dt>Grupos</dt><dd>{record.config.groupCount}</dd></div>
          <div><dt>Clasificados por grupo</dt><dd>{record.config.qualifiersPerGroup}</dd></div>
          <div><dt>Round robin</dt><dd>{record.config.roundRobinMode === 'double' ? 'Doble' : 'Simple'}</dd></div>
        {/if}
        {#if record.config.format !== 'round_robin'}
          <div><dt>Eliminación</dt><dd>{record.config.elimination === 'double' ? 'Doble' : 'Simple'}</dd></div>
          <div><dt>Gran final</dt><dd>{record.config.grandFinal}</dd></div>
          <div><dt>Tercer puesto</dt><dd>{record.config.consolationFinal ? 'Sí' : 'No'}</dd></div>
        {/if}
      </dl>
    </div>

    <div class="card settings-card danger-card">
      <h3>Copia y eliminación</h3>
      <p class="muted">
        Exporta el torneo a JSON para guardarlo o pasarlo a otro dispositivo.
      </p>
      <button class="btn ghost" type="button" on:click={onExport}>Exportar JSON</button>
      <hr />
      <p class="muted">Borrar el torneo elimina también todos sus partidos y resultados.</p>
      <button class="btn danger" type="button" on:click={onDelete}>Borrar torneo</button>
    </div>
  </div>
</section>
