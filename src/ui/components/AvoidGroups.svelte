<!-- Choice of whole groups to avoid; opened up, the foods of a group with ticks, an unticked one is an exception (M10, ADR-059). -->
<script lang="ts">
  import {
    ALLERGEN_CODES,
    SOFT_ALLERGENS,
    type AllergenCode,
    type AvoidGroup,
    type Food,
  } from '../../domain/model/schema.ts';
  import { foodsInGroup } from '../../domain/foods/allergens.ts';
  import { isExcepted, isGroupOn, toggleExcept, toggleGroup } from '../avoid-groups.ts';
  import { de, fill } from '../i18n/de.ts';

  let {
    value,
    foods,
    disabled,
    onChange,
    heading = true,
  }: {
    value: AvoidGroup[];
    foods: readonly Food[];
    disabled: boolean;
    onChange: (next: AvoidGroup[]) => void;
    /** `false` when an enclosing section already shows the title (U26). */
    heading?: boolean;
  } = $props();

  const HARD = ALLERGEN_CODES.filter((c) => !SOFT_ALLERGENS.includes(c));
</script>

{#snippet group(code: AllergenCode)}
  {@const members = foodsInGroup(code, foods)}
  <li>
    <label class="choice">
      <input
        type="checkbox"
        name={`group-${code}`}
        checked={isGroupOn(value, code)}
        {disabled}
        onchange={() => {
          onChange(toggleGroup(value, code));
        }}
      />
      {de.allergens[code]}
    </label>
    {#if isGroupOn(value, code) && members.length > 0}
      <details>
        <summary>{fill(de.people.groupFoods, { n: members.length })}</summary>
        <ul class="members">
          {#each members as food (food.id)}
            <li>
              <label class="choice">
                <input
                  type="checkbox"
                  name={`group-${code}-${food.id}`}
                  checked={!isExcepted(value, code, food.id)}
                  {disabled}
                  onchange={() => {
                    onChange(toggleExcept(value, code, food.id));
                  }}
                />
                {food.name}
              </label>
            </li>
          {/each}
        </ul>
      </details>
    {/if}
  </li>
{/snippet}

<svelte:element this={heading ? 'fieldset' : 'div'} class="groups" aria-describedby="groups-hint">
  {#if heading}<legend>{de.people.groups}</legend>{/if}
  <p class="help" id="groups-hint">{de.people.groupsHint}</p>
  <fieldset>
    <legend>{de.people.groupsHard}</legend>
    <ul>
      {#each HARD as code (code)}{@render group(code)}{/each}
    </ul>
  </fieldset>
  <fieldset>
    <legend>{de.people.groupsSoft}</legend>
    <p class="help">{de.people.groupsSoftHint}</p>
    <ul>
      {#each SOFT_ALLERGENS as code (code)}{@render group(code)}{/each}
    </ul>
  </fieldset>
</svelte:element>

<style>
  fieldset {
    margin: 0;
    padding: 0.75rem 1rem;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  legend {
    padding: 0 0.25rem;
    font-weight: 600;
  }
  .help {
    margin: 0;
    color: var(--muted);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }
  .choice {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
    font-weight: normal;
  }
  summary {
    cursor: pointer;
    color: var(--muted);
    padding: 0.25rem 0;
  }
  .members {
    padding-left: 1.5rem;
    max-height: 16rem;
    overflow-y: auto;
  }
</style>
