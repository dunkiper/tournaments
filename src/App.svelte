<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import Home from './client/ui/Home.svelte';
  import Wizard from './client/ui/Wizard.svelte';
  import TournamentView from './client/ui/TournamentView.svelte';
  import { createTournament, loadTournament } from './core/tournament';
  import {
    getTournamentStore,
    initTournamentStore,
    subscribeToStore,
  } from './client/stores/tournamentStore';
  import { StoreConflictError } from './client/stores/apiStore';
  import type { StoreEvent, StoreMode } from './client/stores/storeTypes';
  import type { NewTournamentInput, TournamentRecord, TournamentSummary } from './core/types';

  type View = 'home' | 'wizard' | 'tournament';

  let view: View = 'home';
  let summaries: TournamentSummary[] = [];
  let current: TournamentRecord | null = null;
  let loading = true;
  let storeMode: StoreMode = 'local';
  let unsubscribeStore: (() => void) | undefined;
  let storeQueue: Promise<void> = Promise.resolve();
  let toast: { message: string; kind: 'info' | 'error' } | null = null;
  let toastTimer: ReturnType<typeof setTimeout> | undefined;

  onMount(async () => {
    try {
      const init = await initTournamentStore();
      storeMode = init.mode;
      summaries = await getTournamentStore().list();
      if (init.mode === 'server') {
        unsubscribeStore = subscribeToStore(handleStoreEvent);
        if (init.migrated > 0) {
          notify(
            `Se ${init.migrated === 1 ? 'ha' : 'han'} subido ${init.migrated} torneo${
              init.migrated === 1 ? '' : 's'
            } local${init.migrated === 1 ? '' : 'es'} al servidor.`,
          );
        }
      }
    } catch (error) {
      notify(errorMessage(error), 'error');
    } finally {
      loading = false;
    }
  });

  onDestroy(() => {
    unsubscribeStore?.();
  });

  function notify(message: string, kind: 'info' | 'error' = 'info') {
    toast = { message, kind };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast = null;
    }, 3800);
  }

  async function refreshList() {
    summaries = await getTournamentStore().list();
  }

  async function open(id: string) {
    try {
      const record = await getTournamentStore().load(id);
      await loadTournament(record);
      current = record;
      view = 'tournament';
    } catch (error) {
      notify(errorMessage(error), 'error');
    }
  }

  async function create(input: NewTournamentInput) {
    try {
      const record = await createTournament(input);
      const stored = await getTournamentStore().save(record);
      await refreshList();
      current = stored;
      view = 'tournament';
      notify('Torneo creado. Ya puedes introducir resultados.');
    } catch (error) {
      notify(errorMessage(error), 'error');
      throw error;
    }
  }

  async function saved(record: TournamentRecord) {
    try {
      const stored = await getTournamentStore().save(record);
      current = stored;
      await refreshList();
    } catch (error) {
      if (error instanceof StoreConflictError) {
        if (current?.id === record.id) {
          await reloadCurrent(record.id);
        }
        await refreshList();
        notify(error.message, 'error');
      }
      throw error;
    }
  }

  async function reloadCurrent(id: string) {
    return enqueueStoreTask(async () => {
      const record = await getTournamentStore().load(id);
      await loadTournament(record);
      current = record;
    });
  }

  function enqueueStoreTask(task: () => Promise<void>): Promise<void> {
    const next = storeQueue.then(task, task);
    storeQueue = next.catch(() => {});
    return next;
  }

  function handleStoreEvent(event: StoreEvent): void {
    void enqueueStoreTask(async () => {
      await refreshList();

      if (!current || current.id !== event.id) return;

      if (event.type === 'deleted') {
        current = null;
        view = 'home';
        notify('El torneo se ha borrado en otro dispositivo.');
        return;
      }

      if (event.version <= (current.version ?? 0)) return;
      const record = await getTournamentStore().load(event.id);
      await loadTournament(record);
      current = record;
    }).catch((error) => {
      notify(errorMessage(error), 'error');
    });
  }

  async function remove(id: string) {
    if (!confirm('¿Borrar este torneo? No se puede deshacer.')) return;
    try {
      await getTournamentStore().remove(id);
      await refreshList();
      if (current?.id === id) {
        current = null;
        view = 'home';
      }
      notify('Torneo borrado.');
    } catch (error) {
      notify(errorMessage(error), 'error');
    }
  }

  async function importRecord(record: TournamentRecord) {
    try {
      await getTournamentStore().save(record);
      await refreshList();
      notify('Torneo importado.');
    } catch (error) {
      notify(errorMessage(error), 'error');
    }
  }

  function goHome() {
    view = 'home';
    current = null;
  }

  function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
</script>

<div class="app-shell">
  <header class="topbar">
    <button class="brand" type="button" on:click={goHome}>
      <span class="brand-mark">TT</span>
      <span class="brand-text">Torneos de tenis de mesa</span>
    </button>
    <div class="topbar-actions">
      <span
        class="sync-badge"
        class:server={storeMode === 'server'}
        title={storeMode === 'server'
          ? 'Conectado al servidor: los cambios se sincronizan entre dispositivos.'
          : 'Modo local: los torneos se guardan solo en este navegador.'}
      >
        <span class="sync-dot"></span>
        {storeMode === 'server' ? 'Servidor' : 'Local'}
      </span>
      {#if view !== 'home'}
        <button class="btn ghost" type="button" on:click={goHome}>Inicio</button>
      {/if}
    </div>
  </header>

  <main class="content">
    {#if loading}
      <div class="empty-state">
        <p>Cargando torneos…</p>
      </div>
    {:else if view === 'home'}
      <Home
        {summaries}
        onOpen={open}
        onNew={() => (view = 'wizard')}
        onImport={importRecord}
        onDelete={remove}
        {notify}
      />
    {:else if view === 'wizard'}
      <Wizard onCancel={goHome} onCreate={create} />
    {:else if current}
      <TournamentView
        record={current}
        onBack={goHome}
        onSaved={saved}
        onDeleted={remove}
        {notify}
      />
    {/if}
  </main>

  {#if toast}
    <div class="toast {toast.kind}" role="status">
      {toast.message}
    </div>
  {/if}
</div>
