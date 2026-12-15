<!-- Page "KI": usage, provider address, key, model, budget, „Planen mit KI“ (M6, ADR-039) and connection test; only admin, only with connection; the key never comes back (ADR-029). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Trash from '../icons/Trash.svelte';
  import Close from '../icons/Close.svelte';
  import Sparkle from '../icons/Sparkle.svelte';
  import Check from '../icons/Check.svelte';
  import Sync from '../icons/Sync.svelte';
  import Key from '../icons/Key.svelte';
  import { untrack } from 'svelte';
  import type { z } from 'zod';
  import type { MeResponse } from '../../domain/contract/auth.ts';
  import { aiConfigResponse, aiStatusResponse, aiTestResponse } from '../../domain/contract/ai.ts';
  import { invalidResponse } from '../../domain/contract/recipes.ts';
  import { formatEur, formatMicro, reasonText, type ModelChoice } from '../ai-settings.ts';
  import { getJson, sendJson, type ApiResult } from '../api/client.ts';
  import AiModelPicker from '../components/AiModelPicker.svelte';
  import { parseDecimal } from '../../domain/model/decimal.ts';
  import { de, fill } from '../i18n/de.ts';

  type Config = z.infer<typeof aiConfigResponse>;
  type Status = z.infer<typeof aiStatusResponse>;
  type Section = 'endpoint' | 'key' | 'models' | 'budget' | 'planning' | 'test';
  type Message = { text: string; ok: boolean };

  let { me, offline }: { me: MeResponse; offline: boolean } = $props();

  const isAdmin = $derived(me.account.role === 'admin');

  let phase = $state<'loading' | 'ready' | 'unreachable'>('loading');
  let config = $state<Config | undefined>(undefined);
  let status = $state<Status | undefined>(undefined);
  let baseUrl = $state('');
  let key = $state('');
  let budget = $state('0');
  let budgetError = $state('');
  let busy = $state(false);
  let messages = $state<Partial<Record<Section, Message | undefined>>>({});
  let dialog = $state<HTMLDialogElement>();

  async function loadStatus(): Promise<void> {
    const result = await getJson('/api/ai/status', aiStatusResponse);
    if (result.ok) status = result.value;
  }

  function take(value: Config): void {
    config = value;
    baseUrl = value.baseUrl;
    budget = String(value.budgetEur).replace('.', ',');
  }

  async function load(): Promise<void> {
    phase = 'loading';
    const [configResult] = await Promise.all([
      getJson('/api/ai/config', aiConfigResponse),
      loadStatus(),
    ]);
    if (!configResult.ok) {
      phase = 'unreachable';
      return;
    }
    take(configResult.value);
    phase = 'ready';
  }

  $effect(() => {
    if (isAdmin && !offline) untrack(() => void load());
  });

  /** Takes the settings the server answers with, or shows why not; returns whether it worked. */
  async function apply(
    section: Section,
    result: ApiResult<Config>,
    done?: string,
  ): Promise<boolean> {
    if (result.ok) {
      take(result.value);
      messages[section] = done === undefined ? undefined : { text: done, ok: true };
      await loadStatus();
      return true;
    }
    const invalid = invalidResponse.safeParse(result.body);
    const code = invalid.success ? invalid.data.findings[0]?.code : undefined;
    messages[section] = {
      text: code === undefined ? de.errors.network : reasonText(code),
      ok: false,
    };
    return false;
  }

  async function run(section: Section, send: () => Promise<boolean>): Promise<void> {
    busy = true;
    messages[section] = undefined;
    await send();
    busy = false;
  }

  const saveEndpoint = (event: SubmitEvent): Promise<void> => {
    event.preventDefault();
    return run('endpoint', async () =>
      apply(
        'endpoint',
        await sendJson('PUT', '/api/ai/endpoint', { baseUrl: baseUrl.trim() }, aiConfigResponse),
        de.ai.endpointSaved,
      ),
    );
  };

  /** Empty key on submit: the message stands at the field, nothing is sent (Q9). */
  let keyEmpty = $state(false);

  const saveKey = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault();
    keyEmpty = key.trim() === '';
    if (keyEmpty) return;
    return run('key', async () => {
      const saved = await apply(
        'key',
        await sendJson('PUT', '/api/ai/key', { key: key.trim() }, aiConfigResponse),
      );
      if (saved) key = '';
      return saved;
    });
  };

  const deleteKey = (): Promise<void> => {
    dialog?.close();
    return run('key', async () =>
      apply('key', await sendJson('DELETE', '/api/ai/key', {}, aiConfigResponse)),
    );
  };

  const refreshModels = (): Promise<void> =>
    run('models', async () => {
      const result = await sendJson('POST', '/api/ai/models/refresh', {}, aiConfigResponse);
      const count = result.ok ? result.value.models.length : 0;
      return apply('models', result, fill(de.ai.modelsFetched, { count }));
    });

  const chooseModel = (choice: ModelChoice): Promise<void> =>
    run('models', async () =>
      apply('models', await sendJson('PUT', '/api/ai/model', choice, aiConfigResponse)),
    );

  const saveBudget = (event: SubmitEvent): Promise<void> => {
    event.preventDefault();
    const eur = parseDecimal(budget);
    budgetError = eur === undefined ? de.findings.number : '';
    if (eur === undefined) return Promise.resolve();
    return run('budget', async () =>
      apply('budget', await sendJson('PUT', '/api/ai/budget', { eur }, aiConfigResponse)),
    );
  };

  /** „Planen mit KI“ switches at once, like a setting on the phone (M6, ADR-039). */
  const switchPlanning = (on: boolean): Promise<void> =>
    run('planning', async () =>
      apply('planning', await sendJson('PUT', '/api/ai/planning', { on }, aiConfigResponse)),
    );

  const testConnection = (): Promise<void> =>
    run('test', async () => {
      const result = await sendJson('POST', '/api/ai/test', {}, aiTestResponse);
      if (!result.ok) {
        messages.test = { text: de.errors.network, ok: false };
        return false;
      }
      const answer = result.value;
      messages.test = answer.ok
        ? { text: de.ai.testOk, ok: true }
        : { text: fill(de.ai.testFailed, { reason: reasonText(answer.reason) }), ok: false };
      // The test costs a little; show the new usage.
      const fresh = await getJson('/api/ai/config', aiConfigResponse);
      if (fresh.ok) take(fresh.value);
      await loadStatus();
      return answer.ok;
    });

  const disabled = $derived(busy || offline);
</script>

{#snippet message(section: Section)}
  {@const shown = messages[section]}
  {#if shown !== undefined}
    <p class={shown.ok ? 'ok' : 'error'} role={shown.ok ? 'status' : 'alert'}>{shown.text}</p>
  {/if}
{/snippet}

<section aria-labelledby="ai-title" class="page">
  <h2 id="ai-title">{de.ai.title}</h2>

  {#if !isAdmin}
    <p class="message" role="alert">{de.ai.adminOnly}</p>
  {:else if offline || phase === 'unreachable'}
    <p class="message" role="alert">{de.ai.offline}</p>
  {:else if phase === 'loading' || config === undefined}
    <p>{de.recipes.loading}</p>
  {:else}
    <p>{de.ai.intro}</p>

    <div class="usage">
      <p class="spent">
        {fill(de.ai.usage, {
          spent: formatMicro(config.spentMicroUsd),
          budget: formatEur(config.budgetEur),
        })}
      </p>
      {#if status?.reason !== undefined}
        <p class="reason" role="status">{reasonText(status.reason)}</p>
      {/if}
    </div>

    <form onsubmit={saveEndpoint} novalidate>
      <h3><label for="ai-endpoint">{de.ai.endpoint}</label></h3>
      <input
        id="ai-endpoint"
        type="url"
        bind:value={baseUrl}
        name="endpoint"
        autocomplete="off"
        aria-describedby="endpoint-hint"
      />
      <p class="hint" id="endpoint-hint">{de.ai.endpointHint}</p>
      <div class="button-row">
        <button use:tip={de.tips.settings.endpointSave} class="secondary" type="submit" {disabled}
          ><Check />{de.ai.endpointSave}</button
        >
      </div>
      {@render message('endpoint')}
    </form>

    <form onsubmit={saveKey} novalidate>
      <h3><label for="ai-key">{de.ai.key}</label></h3>
      <p class="state">
        {config.keySet ? fill(de.ai.keySet, { hint: config.keyHint ?? '…' }) : de.ai.keyNone}
      </p>
      <input
        id="ai-key"
        type="password"
        bind:value={key}
        name="key"
        autocomplete="off"
        oninput={() => (keyEmpty = false)}
        aria-invalid={keyEmpty ? 'true' : undefined}
        aria-describedby={keyEmpty ? 'ai-key-error' : undefined}
      />
      {#if keyEmpty}<p id="ai-key-error" class="error">{de.findings.too_small}</p>{/if}
      <div class="button-row">
        <button use:tip={de.tips.settings.keySave} type="submit" class="primary" {disabled}
          ><Key />
          {de.ai.keySave}
        </button>
        {#if config.keySet}
          <button
            use:tip={de.tips.settings.keyDelete}
            type="button"
            class="danger"
            {disabled}
            onclick={() => dialog?.showModal()}
            ><Trash />
            {de.ai.keyDelete}
          </button>
        {/if}
      </div>
      {@render message('key')}
    </form>

    <section class="model" aria-labelledby="ai-model">
      <h3 id="ai-model">{de.ai.model}</h3>
      {#if config.models.length === 0}<p class="hint">{de.ai.modelsNone}</p>{/if}
      <div class="button-row">
        <button
          use:tip={de.tips.settings.modelsRefresh}
          class="secondary"
          type="button"
          {disabled}
          onclick={refreshModels}><Sync />{de.ai.modelsRefresh}</button
        >
      </div>
      {@render message('models')}
      <AiModelPicker
        models={config.models}
        modelId={config.modelId}
        {disabled}
        onChoose={chooseModel}
      />
    </section>

    <form onsubmit={saveBudget} novalidate>
      <h3><label for="ai-budget">{de.ai.budget}</label></h3>
      <input
        id="ai-budget"
        type="text"
        bind:value={budget}
        name="budget"
        inputmode="decimal"
        aria-invalid={budgetError ? 'true' : undefined}
        aria-describedby={budgetError ? 'budget-error budget-hint' : 'budget-hint'}
      />
      {#if budgetError}<p class="error" id="budget-error" role="alert">{budgetError}</p>{/if}
      <p class="hint" id="budget-hint">{de.ai.budgetHint}</p>
      <div class="button-row">
        <button use:tip={de.tips.settings.budgetSave} class="secondary" type="submit" {disabled}
          ><Check />{de.ai.budgetSave}</button
        >
      </div>
      {@render message('budget')}
    </form>

    <section class="planning" aria-labelledby="ai-planning">
      <h3 id="ai-planning">{de.ai.planning}</h3>
      <label class="choice">
        <input
          type="checkbox"
          checked={config.aiPlanning ?? false}
          name="ai-planning"
          aria-describedby="planning-hint"
          {disabled}
          onchange={(event) => void switchPlanning(event.currentTarget.checked)}
        />
        {de.ai.planning}
      </label>
      <p class="hint" id="planning-hint">{de.ai.planningHint}</p>
      {@render message('planning')}
    </section>

    <section class="test" aria-labelledby="ai-test">
      <h3 id="ai-test">{de.ai.test}</h3>
      <div class="button-row">
        <button
          use:tip={de.tips.settings.aiTest}
          type="button"
          class="secondary"
          {disabled}
          onclick={testConnection}
          ><Sparkle />
          {de.ai.test}
        </button>
      </div>
      {@render message('test')}
    </section>
  {/if}
</section>

<dialog bind:this={dialog} aria-labelledby="key-delete-confirm">
  <p id="key-delete-confirm">{de.ai.keyDeleteConfirm}</p>
  <div class="button-row">
    <button
      use:tip={de.tips.common.cancel}
      class="secondary"
      type="button"
      onclick={() => dialog?.close()}><Close />{de.editor.cancel}</button
    >
    <button use:tip={de.tips.settings.keyDeleteYes} type="button" class="danger" onclick={deleteKey}
      ><Trash />{de.ai.keyDelete}</button
    >
  </div>
</dialog>

<style>
  form,
  section.model,
  section.planning,
  section.test {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    margin-top: 1.5rem;
  }
  h3 {
    margin: 0;
    font-size: 1.05rem;
  }
  h3 label {
    display: block;
  }
  label.choice {
    flex-direction: row;
    align-items: center;
    min-height: 44px;
  }
  label.choice input {
    width: 1.25rem;
    min-height: 1.25rem;
    margin: 0 0.5rem 0 0;
  }
  .usage {
    padding: 0.75rem 1rem;
    border-left: 4px solid var(--primary);
    border-radius: var(--radius);
    background: var(--surface);
  }
  .usage p {
    margin: 0;
  }
  .spent {
    font-weight: 600;
  }
  .reason {
    margin-top: 0.25rem;
  }
  .hint,
  .state {
    margin: 0;
    color: var(--muted);
  }
  .ok,
  .error,
  .message {
    margin: 0;
    font-weight: 600;
  }
  .error {
    color: var(--danger);
  }
  .ok {
    color: var(--primary);
  }
  dialog {
    max-width: 28rem;
  }
</style>
