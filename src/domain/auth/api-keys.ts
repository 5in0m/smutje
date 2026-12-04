// Keys of the API: form, hint, templates and the rights they grant; a key never has more than its template (ADR-032).

/** Every right a key can have; later steps append, never change an entry. */
export const API_SCOPES = [
  'recipes:import',
  'assistant:connect',
  'recipes:read',
  'foods:read',
  'pantry:read',
  'plan:read',
  'shopping:read',
  'proposals:write',
  'calendar:read',
  'shopping:check',
] as const;
export type ApiScope = (typeof API_SCOPES)[number];

/** Templates instead of free rights: a key gets exactly the rights of its template. */
export const API_KEY_TEMPLATES = {
  'shortcut-import': ['recipes:import'],
  'assistant-read': [
    'assistant:connect',
    'recipes:read',
    'foods:read',
    'pantry:read',
    'plan:read',
    'shopping:read',
  ],
  'assistant-propose': [
    'assistant:connect',
    'recipes:read',
    'foods:read',
    'pantry:read',
    'plan:read',
    'shopping:read',
    'proposals:write',
    'recipes:import',
  ],
  // Only the feed route, with the key in the address; the key carries its calendar options (T2, ADR-023).
  'calendar-feed': ['calendar:read'],
  // The shortcut „Einkauf nach Erinnerungen“: read the open lines, report checked ones as bought (T8, ADR-025).
  reminders: ['shopping:read', 'shopping:check'],
} as const satisfies Record<string, readonly ApiScope[]>;
export type ApiKeyTemplate = keyof typeof API_KEY_TEMPLATES;

/** Templates whose keys carry `CalendarOptions` (T2); every other template refuses options. */
export const TEMPLATES_WITH_OPTIONS: readonly string[] = ['calendar-feed'];

export const API_KEY_PREFIX = 'smk_';
export const MAX_KEYS_PER_ACCOUNT = 20;
/** `last_used_at` is written at most once per this many milliseconds. */
export const KEY_TOUCH_MS = 3_600_000;

const KEY_PATTERN = /^smk_[A-Za-z0-9_-]{43}$/;

/** `smk_` and 32 random bytes as base64url. */
export function looksLikeApiKey(value: string): boolean {
  return KEY_PATTERN.test(value);
}

/** What is shown after creation: `smk_` and the next four characters. */
export function keyHint(token: string): string {
  return `${token.slice(0, API_KEY_PREFIX.length + 4)}…`;
}

export function isApiKeyTemplate(template: string): template is ApiKeyTemplate {
  return Object.hasOwn(API_KEY_TEMPLATES, template);
}

/** True if the template grants the right; an unknown template grants nothing. */
export function templateAllows(template: string, scope: ApiScope): boolean {
  if (!isApiKeyTemplate(template)) return false;
  const scopes: readonly ApiScope[] = API_KEY_TEMPLATES[template];
  return scopes.includes(scope);
}
