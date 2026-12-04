<script lang="ts">
  import { onMount } from 'svelte';
  import Home from './client/ui/Home.svelte';
  import Wizard from './client/ui/Wizard.svelte';
  import TournamentView from './client/ui/TournamentView.svelte';
  import { indexedDbStore } from './client/stores/indexedDbStore';
  import { createTournament, loadTournament } from './core/tournament';
  import type { NewTournamentInput, TournamentRecord, TournamentSummary } from './core/types';

  type View = 'home' | 'wizard' | 'tournament';

  let view: View = 'home';
  let summaries: TournamentSummary[] = [];
  let current: TournamentRecord | null = null;
  let loading = true;
  let toast: { message: string; kind: 'info' | 'error' } | null = null;
  let toastTimer: ReturnType<typeof setTimeout> | undefined;

  onMount(async () => {
    try {
      summaries = await indexedDbStore.list();
    } catch (error) {
      notify(errorMessage(error), 'error');
    } finally {
      loading = false;
    }
  });

  function notify(message: string, kind: 'info' | 'error' = 'info') {
    toast = { message, kind };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast = null;
    }, 3800);
  }

  async function refreshList() {
    summaries = await indexedDbStore.list();
  }

  async function open(id: string) {
    try {
      const record = await indexedDbStore.load(id);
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
      await indexedDbStore.save(record);
      await refreshList();
      current = record;
      view = 'tournament';
      notify('Torneo creado. Ya puedes introducir resultados.');
    } catch (error) {
      notify(errorMessage(error), 'error');
      throw error;
    }
  }

  async function saved(record: TournamentRecord) {
    current = record;
    await indexedDbStore.save(record);
    await refreshList();
  }

  async function remove(id: string) {
    if (!confirm('¿Borrar este torneo? No se puede deshacer.')) return;
    await indexedDbStore.remove(id);
    await refreshList();
    if (current?.id === id) {
      current = null;
      view = 'home';
    }
    notify('Torneo borrado.');
  }

  async function importRecord(record: TournamentRecord) {
    try {
      await indexedDbStore.save(record);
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
