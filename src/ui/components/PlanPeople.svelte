<!-- "Wer isst mit" in the plan entry dialog: a box per person, all by default; without connection only the number (M1, P9). -->
<script lang="ts">
  import type { PersonView } from '../../domain/contract/accounts.ts';
  import { de } from '../i18n/de.ts';
  import { chosenPeople, personsText } from '../plan-form.ts';

  let {
    people,
    personIds = $bindable(),
    locked,
    unknown,
    error,
  }: {
    people: PersonView[] | undefined;
    /** `undefined` = all persons. */
    personIds: string[] | undefined;
    locked: boolean;
    /** A person of the entry was removed since. */
    unknown: boolean;
    error: string | undefined;
  } = $props();

  const eats = (personId: string): boolean =>
    personIds === undefined || personIds.includes(personId);

  function toggle(personId: string, checked: boolean): void {
    if (people === undefined) return;
    const everybody = people.map((person) => person.id);
    const current = personIds ?? everybody;
    const next = checked
      ? [...current.filter((id) => id !== personId), personId]
      : current.filter((id) => id !== personId);
    personIds = chosenPeople(next, everybody);
  }
</script>

<fieldset aria-describedby={error ? 'plan-error-people' : undefined}>
  <legend>{de.plan.field.people}</legend>
  {#if people === undefined}
    <p class="count">
      {personIds === undefined ? de.plan.peopleAll : personsText(personIds.length)}
    </p>
  {:else}
    {#each people as person (person.id)}
      <label class="choice">
        <input
          type="checkbox"
          checked={eats(person.id)}
          disabled={locked}
          onchange={(event) => {
            toggle(person.id, event.currentTarget.checked);
          }}
        />
        {person.name}
      </label>
    {/each}
  {/if}
  {#if unknown && !error}<p class="error">{de.plan.unknownPerson}</p>{/if}
  {#if error}<p class="error" id="plan-error-people">{error}</p>{/if}
</fieldset>

<style>
  fieldset {
    margin: 0;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }
  .count,
  .error {
    margin: 0;
  }
  .error {
    color: var(--danger);
    font-weight: 600;
  }
  label.choice {
    display: flex;
    align-items: center;
    min-height: 44px;
  }
  label.choice input {
    width: 1.25rem;
    min-height: 1.25rem;
    margin: 0 0.5rem 0 0;
  }
</style>
