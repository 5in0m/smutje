<!-- Login with login name and password; shows failed logins and the waiting time (ADR-004). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Key from '../icons/Key.svelte';
  import { sendJson } from '../api/client.ts';
  import Logo from '../components/Logo.svelte';
  import { de, fill } from '../i18n/de.ts';

  let { onDone }: { onDone: () => void } = $props();

  let login = $state('');
  let password = $state('');
  let message = $state('');
  let busy = $state(false);

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    busy = true;
    const result = await sendJson('POST', '/api/login', { login, password });
    busy = false;
    if (result.ok) {
      message = '';
      onDone();
      return;
    }
    if (result.error === 'too-many') {
      const minutes = Math.ceil((result.retryAfterSeconds ?? 60) / 60);
      message = fill(de.login.tooMany, { minutes });
    } else if (result.status === 401 || result.status === 400) {
      message = de.login.failed;
    } else {
      message = de.errors.network;
    }
  }
</script>

<section aria-labelledby="login-title" class="page">
  <div class="logo"><Logo size={160} /></div>
  <h2 id="login-title">{de.login.title}</h2>
  <form onsubmit={submit} novalidate>
    <label>
      {de.login.login}
      <input
        bind:value={login}
        name="login"
        autocomplete="username"
        autocapitalize="none"
        required
      />
    </label>
    <label>
      {de.login.password}
      <input
        bind:value={password}
        name="password"
        type="password"
        autocomplete="current-password"
        required
      />
    </label>
    {#if message}<p class="message" role="alert">{message}</p>{/if}
    <button use:tip={de.tips.me.login} class="primary" type="submit" disabled={busy}
      ><Key />{de.login.submit}</button
    >
  </form>
</section>

<style>
  .logo {
    display: flex;
    justify-content: center;
    margin: 1rem 0 0.5rem;
  }
</style>
