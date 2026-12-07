<!-- Ratings of one recipe: per person 👍 or 👎, a heart for the favorite and a minimum distance in days; saved on tap or when the field is left, with undo; only with connection (M2, P9, U28, ADR-068). -->
<script lang="ts">
  import { tip } from '../tip.ts';
  import { onMount } from 'svelte';
  import ThumbDown from '../icons/ThumbDown.svelte';
  import ThumbUp from '../icons/ThumbUp.svelte';
  import {
    recipeRatingsResponse,
    setRatingResponse,
    toggleFavoriteResponse,
    type RatingEntry,
    type RecipeRatingsResponse,
  } from '../../domain/contract/ratings.ts';
  import { defaultMinDays } from '../../domain/model/rating.ts';
  import type { PlanWeights } from '../../domain/model/schema.ts';
  import { failureText } from '../accounts.ts';
  import { getJson, sendJson } from '../api/client.ts';
  import { de, fill } from '../i18n/de.ts';
  import type { Notify } from '../notice.ts';
  import { nextStars, parseMinDays, thumbOf, type Thumb } from '../recipe-ratings.ts';

  let {
    recipeId,
    offline,
    notify,
    weights,
  }: {
    recipeId: string;
    offline: boolean;
    notify: Notify;
    /** The household's distances by thumb (M3); the defaults without them. */
    weights?: PlanWeights | undefined;
  } = $props();

  const THUMBS: readonly Thumb[] = ['up', 'down'];
  const meaning: Record<Thumb, string> = { up: de.ratings.up, down: de.ratings.down };
  const label: Record<Thumb, string> = { up: de.ratings.upLabel, down: de.ratings.downLabel };

  let phase = $state<'loading' | 'ready' | 'unreachable'>('loading');
  let view = $state<RecipeRatingsResponse>({ people: [], ratings: [] });
  let fields = $state<Record<string, string>>({});
  let busy = $state(false);
  let message = $state<string | undefined>(undefined);

  const base = $derived(`/api/recipes/${encodeURIComponent(recipeId)}/ratings`);

  onMount(() => {
    if (!offline) void load(true);
  });

  const entryOf = (personId: string): RatingEntry | undefined =>
    view.ratings.find((entry) => entry.rating.personId === personId);

  /** Reads people and ratings; the fields of "Abstand" are only set from the server when `resetFields`, so that a reload never overwrites what is being typed. */
  async function load(resetFields: boolean): Promise<void> {
    const result = await getJson(base, recipeRatingsResponse);
    if (!result.ok) {
      phase = 'unreachable';
      return;
    }
    view = result.value;
    if (resetFields || phase !== 'ready') {
      fields = Object.fromEntries(
        view.people.map((p) => [p.id, String(entryOf(p.id)?.rating.minDays ?? '')]),
      );
    }
    phase = 'ready';
  }

  /** Sends the rating of one person; `undefined` keeps what is stored. */
  async function save(
    personId: string,
    change: { stars?: 1 | 3 | null; minDays?: number | null },
  ): Promise<void> {
    const current = entryOf(personId);
    busy = true;
    message = undefined;
    const result = await sendJson(
      'PUT',
      `${base}/${encodeURIComponent(personId)}`,
      {
        stars: change.stars === undefined ? (current?.rating.stars ?? null) : change.stars,
        minDays: change.minDays === undefined ? (current?.rating.minDays ?? null) : change.minDays,
        version: current?.version ?? null,
      },
      setRatingResponse,
    );
    busy = false;
    if (!result.ok) {
      message = failureText(result);
      await load(true);
      return;
    }
    await load(false);
    if (result.value.tx !== null) notify(de.ratings.saved, result.value.tx);
  }

  async function toggleFavorite(personId: string, personVersion: number): Promise<void> {
    busy = true;
    message = undefined;
    const result = await sendJson(
      'POST',
      `/api/people/${encodeURIComponent(personId)}/favorites/${encodeURIComponent(recipeId)}`,
      { version: personVersion },
      toggleFavoriteResponse,
    );
    busy = false;
    if (!result.ok) {
      message = failureText(result);
      await load(true);
      return;
    }
    await load(false);
    notify(de.ratings.saved, result.value.tx);
  }

  async function leaveField(personId: string): Promise<void> {
    const parsed = parseMinDays(fields[personId] ?? '');
    const stored = entryOf(personId)?.rating.minDays ?? null;
    if (!parsed.ok) {
      message = de.findings.other;
      fields[personId] = String(stored ?? '');
      return;
    }
    if (parsed.value === stored) return;
    await save(personId, { minDays: parsed.value });
  }

  const disabled = $derived(busy || offline);
</script>

<section aria-labelledby="ratings-title">
  <h3 id="ratings-title">{de.ratings.title}</h3>
  {#if offline || phase === 'unreachable'}
    <p class="message" role="status">{de.ratings.offline}</p>
  {:else if phase === 'loading'}
    <p>{de.recipes.loading}</p>
  {:else if view.people.length === 0}
    <p class="message">{de.ratings.noPeople}</p>
  {:else}
    {#if message !== undefined}<p class="error" role="alert">{message}</p>{/if}
    <ul class="people">
      {#each view.people as person (person.id)}
        {@const thumb = thumbOf(entryOf(person.id)?.rating.stars)}
        <li data-person={person.id}>
          <div class="row">
            <span class="name">{person.name}</span>
            <span class="thumbs" role="group" aria-label={person.name}>
              {#each THUMBS as t (t)}
                <button
                  use:tip={de.tips.recipes.thumb}
                  type="button"
                  class="thumb {t}"
                  aria-pressed={thumb === t}
                  aria-label={fill(label[t], { name: person.name })}
                  {disabled}
                  onclick={() => save(person.id, { stars: nextStars(thumb, t) })}
                >
                  {#if t === 'up'}<ThumbUp filled={thumb === t} />{:else}<ThumbDown
                      filled={thumb === t}
                    />{/if}
                </button>
              {/each}
            </span>
            <button
              use:tip={de.tips.recipes.heart}
              type="button"
              class="heart"
              aria-pressed={person.favorite}
              aria-label={`${de.ratings.favorite}: ${person.name}`}
              {disabled}
              onclick={() => toggleFavorite(person.id, person.personVersion)}
              >{person.favorite ? '♥' : '♡'}</button
            >
          </div>
          {#if thumb !== undefined}<p class="meaning">{meaning[thumb]}</p>{/if}
          <label>
            {de.ratings.minDays}
            <input
              type="text"
              inputmode="numeric"
              name={`minDays-${person.id}`}
              bind:value={fields[person.id]}
              placeholder={String(defaultMinDays(thumb === 'up' ? 3 : undefined, weights))}
              aria-describedby="ratings-min-days-hint"
              {disabled}
              onblur={() => leaveField(person.id)}
            />
          </label>
        </li>
      {/each}
    </ul>
    <p class="help" id="ratings-min-days-hint">{de.ratings.minDaysHint}</p>
  {/if}
</section>

<style>
  .people {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }
  .name {
    font-weight: 600;
    flex: 1 1 8rem;
  }
  .thumbs {
    display: inline-flex;
  }
  .thumb,
  .heart {
    min-width: 44px;
    min-height: 44px;
    font-size: 1.5rem;
    line-height: 1;
  }
  .thumb {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--muted);
  }
  .thumb.up[aria-pressed='true'] {
    color: var(--primary);
  }
  .thumb.down[aria-pressed='true'] {
    color: var(--danger);
  }
  .thumb :global(.icon) {
    width: 1.5rem;
    height: 1.5rem;
  }
  .meaning,
  .help {
    margin: 0.25rem 0 0;
    color: var(--muted);
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin-top: 0.5rem;
    font-weight: 600;
    max-width: 12rem;
  }
  label input {
    font-weight: normal;
  }
  .message {
    margin: 0;
    font-weight: 600;
  }
  .error {
    color: var(--danger);
    font-weight: 600;
  }
</style>
