<!-- First start: creates the first account with the setup code from the server log (ADR-004). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Check from '../icons/Check.svelte';
  import { loginSchema, passwordSchema } from '../../domain/contract/auth.ts';
  import { sendJson } from '../api/client.ts';
  import Logo from '../components/Logo.svelte';
  import { de } from '../i18n/de.ts';

  let { onDone }: { onDone: () => void } = $props();

  let setupCode = $state('');
  let login = $state('');
  let name = $state('');
  let password = $state('');
  let message = $state('');
  let busy = $state(false);

  function check(): string {
    if (!loginSchema.safeParse(login).success) return de.errors.loginInvalid;
    if (!passwordSchema.safeParse(password).success) return de.errors.passwordTooShort;
    return '';
  }

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    message = check();
    if (message !== '') return;
    busy = true;
    const result = await sendJson('POST', '/api/setup', { setupCode, login, name, password });
    busy = false;
    if (result.ok || result.error === 'already-set-up') {
      onDone();
      return;
    }
    if (result.error === 'setup-code') message = de.setup.codeWrong;
    else if (result.status === 422) message = check() || de.errors.loginInvalid;
    else message = de.errors.network;
  }
</script>

<section aria-labelledby="setup-title" class="page">
  <div class="logo"><Logo size={160} /></div>
  <h2 id="setup-title">{de.setup.title}</h2>
  <p>{de.setup.intro}</p>
  <form onsubmit={submit} novalidate>
    <label>
      {de.setup.code}
      <input
        bind:value={setupCode}
        name="setup-code"
        autocomplete="off"
        autocapitalize="characters"
        required
      />
    </label>
    <label>
      {de.setup.login}
      <input
        bind:value={login}
        name="login"
        autocomplete="username"
        autocapitalize="none"
        required
      />
    </label>
    <label>
      {de.setup.name}
      <input bind:value={name} name="name" autocomplete="name" maxlength="60" required />
    </label>
    <label>
      {de.setup.password}
      <input
        bind:value={password}
        name="password"
        type="password"
        autocomplete="new-password"
        required
      />
    </label>
    {#if message}<p class="message" role="alert">{message}</p>{/if}
    <button use:tip={de.tips.me.setup} class="primary" type="submit" disabled={busy}
      ><Check />{de.setup.submit}</button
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
