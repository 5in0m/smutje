// Texts of one row on the page "Schlüssel": template, calendar options (T2), dates, owner; the switches of the areas for AI assistants; the secret never appears here (ADR-032, ADR-036).
import { ALL_AREAS_ON, type AssistantArea } from '../domain/assistant/tools.ts';
import type { ApiKeyView } from '../domain/contract/keys.ts';
import type { HouseholdSettings } from '../domain/contract/settings.ts';
import { optionsText } from './calendar-export.ts';
import { de, fill } from './i18n/de.ts';

const AREA_ORDER: readonly AssistantArea[] = ['pantry', 'plan', 'shopping', 'diet'];

const dateFormat = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' });

/** The name of a template; an unknown one shows as it is. */
export function templateText(template: string): string {
  const texts: Readonly<Record<string, string>> = de.keys.templates;
  return Object.hasOwn(texts, template) ? (texts[template] ?? template) : template;
}

/** Keys for an AI assistant get the address of the MCP access shown (ADR-036). */
export function isAssistantTemplate(template: string): boolean {
  return template === 'assistant-read' || template === 'assistant-propose';
}

/** The two addresses of the shortcut „Einkauf nach Erinnerungen“ on the origin of the page (T8). */
export function remindersAddresses(origin: string): { list: string; checked: string } {
  return { list: `${origin}/api/reminders/list`, checked: `${origin}/api/reminders/checked` };
}

/** The address an assistant connects to, on the origin the page was loaded from. */
export function mcpAddress(origin: string): string {
  return `${origin}/api/mcp`;
}

/** Hint, template, created, last used and, for admin, the owner, in this order. */
export function keyDetails(key: ApiKeyView, showOwner: boolean): string[] {
  const details = [
    key.hint,
    templateText(key.template),
    ...(key.options === undefined ? [] : [optionsText(key.options)]),
    fill(de.keys.createdAt, { date: dateFormat.format(new Date(key.createdAt)) }),
    key.lastUsedAt === null
      ? de.keys.neverUsed
      : fill(de.keys.lastUsed, { date: dateFormat.format(new Date(key.lastUsedAt)) }),
  ];
  if (showOwner && key.login !== undefined) details.push(fill(de.keys.owner, { login: key.login }));
  return details;
}

/** The areas in the order of the page, with their switch as stored; missing setting = all on (Z3). */
export function areaSwitches(
  settings: Pick<HouseholdSettings, 'assistant'>,
): { area: AssistantArea; on: boolean; label: string }[] {
  const areas = settings.assistant ?? ALL_AREAS_ON;
  return AREA_ORDER.map((area) => ({ area, on: areas[area], label: de.keys.area[area] }));
}

/** The household settings with one area switched; the others keep their state. */
export function switchArea(
  settings: HouseholdSettings,
  area: AssistantArea,
  on: boolean,
): HouseholdSettings {
  return { ...settings, assistant: { ...(settings.assistant ?? ALL_AREAS_ON), [area]: on } };
}
