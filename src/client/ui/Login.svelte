<script lang="ts">
  import { login } from '../stores/tournamentStore';
  import type { TournamentStore } from '../stores/storeTypes';

  export let onLogin: () => void;
  export let notify: (message: string, kind?: 'info' | 'error') => void;

  let user = '';
  let password = '';
  let loggingIn = false;
  let error = '';

  async function handleSubmit(event: Event) {
    event.preventDefault();
    error = '';
    loggingIn = true;
    try {
      await login(user, password);
      onLogin();
    } catch (caught) {
      error = caught instanceof Error ? caught.message : 'Error al iniciar sesión.';
      notify(error, 'error');
    } finally {
      loggingIn = false;
    }
  }
</script>

<section class="page login-page">
  <div class="login-card card">
    <div class="hero">
      <span class="brand-mark">TT</span>
      <h1>Torneos de tenis de mesa</h1>
    </div>

    <form on:submit={handleSubmit} class="login-form">
      <h2>Iniciar sesión</h2>
      <p class="muted">
        Acceso de administrador para gestionar torneos.
      </p>

      {#if error}
        <div class="toast error" role="alert">{error}</div>
      {/if}

      <div class="field">
        <label for="user">Usuario</label>
        <input
          id="user"
          type="text"
          bind:value={user}
          placeholder="Usuario"
          required
          autofocus
        />
      </div>

      <div class="field">
        <label for="password">Contraseña</label>
        <input
          id="password"
          type="password"
          bind:value={password}
          placeholder="Contraseña"
          required
        />
      </div>

      <button
        class="btn primary"
        type="submit"
        disabled={loggingIn}
      >
        {loggingIn ? 'Iniciando sesión…' : 'Iniciar sesión'}
      </button>
    </form>
  </div>
</section>

<style>
  .login-page {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: calc(100vh - 4rem);
    padding: 2rem;
  }

  .login-card {
    width: 100%;
    max-width: 380px;
    padding: 2rem;
  }

  .hero {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    margin-bottom: 1.5rem;
  }

  .brand-mark {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 10px;
    background: linear-gradient(135deg, var(--accent), #7c5cff);
    color: white;
    font-size: 1.2rem;
    font-weight: 800;
  }

  .hero h1 {
    margin: 0;
    font-size: 1.5rem;
    color: var(--text);
  }

  .login-form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .login-form h2 {
    margin: 0 0 0.5rem;
    font-size: 1.25rem;
    color: var(--text);
  }

  .login-form .muted {
    margin: 0 0 1rem;
    color: var(--muted);
    font-size: 0.9rem;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .field label {
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--text);
  }

  .field input {
    padding: 0.55rem 0.75rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    font-size: 0.95rem;
  }

  .field input:focus {
    outline: none;
    border-color: var(--accent);
  }
</style>
