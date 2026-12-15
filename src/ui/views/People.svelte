<!-- Page "Personen": everyone Smutje plans for, „hat ein Konto“ as side text; add, rename, preferences (M1), birthday (T3), remove (only without account), each undoable; only with connection (ADR-004, ADR-024). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import Plus from '../icons/Plus.svelte';
  import Trash from '../icons/Trash.svelte';
  import Heart from '../icons/Heart.svelte';
  import Pencil from '../icons/Pencil.svelte';
  import Close from '../icons/Close.svelte';
  import Check from '../icons/Check.svelte';
  import { untrack } from 'svelte';
  import {
    createPersonResponse,
    deletePersonResponse,
    listPeopleResponse,
    renamePersonResponse,
    type PersonView,
  } from '../../domain/contract/accounts.ts';
  import { failureText } from '../accounts.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import BirthdayEditor from '../components/BirthdayEditor.svelte';
  import PersonPreferences from '../components/PersonPreferences.svelte';
  import Calendar from '../icons/Calendar.svelte';
  import { de } from '../i18n/de.ts';
  import type { LocalStore } from '../local/store.ts';
  import type { Notify } from '../notice.ts';
  import { track } from '../track.ts';

  let {
    offline,
    reloadKey,
    notify,
    store,
  }: { offline: boolean; reloadKey: number; notify: Notify; store: LocalStore } = $props();

  let phase = $state<'loading' | 'ready' | 'unreachable'>('loading');
  let people = $state<PersonView[]>([]);
  let name = $state('');
  let editing = $state<string | undefined>(undefined);
  let editName = $state('');
  let busy = $state(false);
  /** Empty name on submit: the message stands at the field, nothing is sent (Q9). */
  let nameEmpty = $state(false);
  let renameEmpty = $state(false);
  let message = $state<string | undefined>(undefined);
  /** The person whose preferences are open. */
  let preferences = $state<string | undefined>(undefined);
  /** The person whose birthday form is open (T3). */
  let birthday = $state<string | undefined>(undefined);

  async function load(): Promise<void> {
    const result = await getJson('/api/people', listPeopleResponse);
    if (!result.ok) {
      phase = 'unreachable';
      return;
    }
    people = result.value.people;
    phase = 'ready';
  }

  $effect(() => {
    track(reloadKey);
    if (!offline) untrack(() => void load());
  });

  async function add(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    nameEmpty = name.trim() === '';
    if (nameEmpty) return;
    busy = true;
    message = undefined;
    const result = await sendJson(
      'POST',
      '/api/people',
      { name: name.trim() },
      createPersonResponse,
    );
    busy = false;
    if (!result.ok) {
      message = failureText(result);
      return;
    }
    name = '';
    notify(de.undo.saved, result.value.tx);
    await load();
  }

  function startRename(person: PersonView): void {
    editing = person.id;
    editName = person.name;
    renameEmpty = false;
    message = undefined;
  }

  async function rename(event: SubmitEvent, person: PersonView): Promise<void> {
    event.preventDefault();
    renameEmpty = editName.trim() === '';
    if (renameEmpty) return;
    busy = true;
    message = undefined;
    const result = await sendJson(
      'PUT',
      `/api/people/${encodeURIComponent(person.id)}`,
      { name: editName.trim(), version: person.version },
      renamePersonResponse,
    );
    busy = false;
    if (!result.ok) {
      message = failureText(result);
      return;
    }
    editing = undefined;
    notify(de.undo.saved, result.value.tx);
    await load();
  }

  async function remove(person: PersonView): Promise<void> {
    busy = true;
    message = undefined;
    const result = await sendJson(
      'DELETE',
      `/api/people/${encodeURIComponent(person.id)}?version=${String(person.version)}`,
      {},
      deletePersonResponse,
    );
    busy = false;
    if (!result.ok) {
      message = failureText(result);
      return;
    }
    notify(de.people.removed, result.value.tx);
    await load();
  }

  const disabled = $derived(busy || offline);
</script>

{#if preferences !== undefined}
  <PersonPreferences
    personId={preferences}
    {store}
    {offline}
    {notify}
    onClose={async () => {
      preferences = undefined;
      await load();
    }}
  />
{:else}<section aria-labelledby="people-title">
    <h2 id="people-title">{de.people.title}</h2>

    {#if offline || phase === 'unreachable'}
      <p class="message" role="alert">{de.settings.offline}</p>
    {:else if phase === 'loading'}
      <p>{de.recipes.loading}</p>
    {:else}
      <p>{de.people.intro}</p>

      {#if message !== undefined}<p class="error" role="alert">{message}</p>{/if}

      <ul aria-label={de.people.title}>
        {#each people as person (person.id)}
          <li>
            {#if birthday === person.id}
              <div class="person">
                <span class="name">{person.name}</span>
              </div>
              <BirthdayEditor
                personId={person.id}
                {offline}
                {notify}
                onClose={async () => {
                  birthday = undefined;
                  await load();
                }}
              />
            {:else if editing === person.id}
              <form class="rename" onsubmit={(event) => rename(event, person)} novalidate>
                <label for="person-rename">{de.people.name}</label>
                <input
                  id="person-rename"
                  type="text"
                  bind:value={editName}
                  maxlength="60"
                  oninput={() => (renameEmpty = false)}
                  aria-invalid={renameEmpty ? 'true' : undefined}
                  aria-describedby={renameEmpty ? 'person-rename-error' : undefined}
                />
                {#if renameEmpty}<p id="person-rename-error" class="error">
                    {de.findings.too_small}
                  </p>{/if}
                <div class="button-row">
                  <button
                    use:tip={de.tips.settings.saveName}
                    type="submit"
                    class="primary"
                    {disabled}
                    ><Check />
                    {de.settings.save}
                  </button>
                  <button
                    use:tip={de.tips.common.cancel}
                    class="secondary"
                    type="button"
                    onclick={() => (editing = undefined)}
                    ><Close />
                    {de.editor.cancel}
                  </button>
                </div>
              </form>
            {:else}
              <div class="person">
                <span class="name">{person.name}</span>
                {#if person.accountId !== null}
                  <span class="details">{de.people.hasAccount}</span>
                {/if}
              </div>
              <div class="button-row">
                <button
                  use:tip={de.tips.settings.rename}
                  class="secondary"
                  type="button"
                  {disabled}
                  onclick={() => {
                    startRename(person);
                  }}
                  ><Pencil />
                  {de.people.rename}
                </button>
                <button
                  use:tip={de.tips.settings.preferences}
                  class="secondary"
                  type="button"
                  {disabled}
                  onclick={() => (preferences = person.id)}
                  ><Heart />
                  {de.people.preferences}
                </button>
                <button
                  use:tip={de.tips.settings.birthday}
                  class="secondary"
                  type="button"
                  {disabled}
                  onclick={() => {
                    editing = undefined;
                    birthday = person.id;
                  }}
                  ><Calendar />
                  {de.people.birthday}
                </button>
                {#if person.accountId === null}
                  <button
                    use:tip={de.tips.settings.removePerson}
                    type="button"
                    class="danger"
                    {disabled}
                    onclick={() => remove(person)}
                    ><Trash />
                    {de.people.remove}
                  </button>
                {/if}
              </div>
            {/if}
          </li>
        {/each}
      </ul>

      <form onsubmit={add} novalidate>
        <label for="person-name">{de.people.name}</label>
        <input
          id="person-name"
          type="text"
          bind:value={name}
          maxlength="60"
          autocomplete="off"
          oninput={() => (nameEmpty = false)}
          aria-invalid={nameEmpty ? 'true' : undefined}
          aria-describedby={nameEmpty ? 'person-name-error' : undefined}
        />
        {#if nameEmpty}<p id="person-name-error" class="error">{de.findings.too_small}</p>{/if}
        <div class="button-row">
          <button use:tip={de.tips.settings.addPerson} type="submit" class="primary" {disabled}
            ><Plus />
            {de.people.add}
          </button>
        </div>
      </form>
    {/if}
  </section>{/if}

<style>
  form {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin-top: 1.5rem;
  }
  form.rename {
    margin: 0;
    flex: 1 1 100%;
  }
  ul {
    margin: 1.5rem 0 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    padding: 0.75rem 1rem;
    border-radius: var(--radius);
    background: var(--surface);
  }
  .person {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    min-width: 0;
  }
  .name {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .details {
    color: var(--muted);
  }
  li button {
    width: auto;
  }
  .error,
  .message {
    margin: 0;
    font-weight: 600;
  }
  .error {
    color: var(--danger);
  }
</style>
