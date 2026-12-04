// Tests the texts of a row on the page "Schlüssel" (ADR-032).
import { describe, expect, it } from 'vitest';
import { defaultSettings } from '../domain/model/settings.ts';
import {
  areaSwitches,
  isAssistantTemplate,
  keyDetails,
  mcpAddress,
  remindersAddresses,
  switchArea,
  templateText,
} from './api-keys.ts';

const key = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'iPhone',
  template: 'shortcut-import',
  hint: 'smk_ab12…',
  createdAt: '2026-11-19T10:00:00.000Z',
  lastUsedAt: null,
  login: 'crew',
};

describe('keyDetails', () => {
  it('shows hint, template, dates and, for admin, the owner', () => {
    expect(keyDetails(key, true)).toEqual([
      'smk_ab12…',
      'Kurzbefehl: Rezept speichern',
      'angelegt 19.11.2026',
      'noch nie benutzt',
      'gehört crew',
    ]);
  });

  it('shows the last use and no owner for a member', () => {
    expect(keyDetails({ ...key, lastUsedAt: '2026-11-21T08:00:00.000Z' }, false)).toEqual([
      'smk_ab12…',
      'Kurzbefehl: Rezept speichern',
      'angelegt 19.11.2026',
      'zuletzt benutzt 21.11.2026',
    ]);
  });
});

it('shows an unknown template as it is', () => {
  expect(templateText('reminders-later')).toBe('reminders-later');
  expect(templateText('toString')).toBe('toString');
});

it('knows the assistant templates and their address (ADR-036)', () => {
  expect(isAssistantTemplate('assistant-read')).toBe(true);
  expect(isAssistantTemplate('assistant-propose')).toBe(true);
  expect(isAssistantTemplate('shortcut-import')).toBe(false);
  expect(templateText('assistant-read')).toBe('KI-Assistent: lesen');
  expect(mcpAddress('https://smutje.example.org')).toBe('https://smutje.example.org/api/mcp');
  expect(templateText('reminders')).toBe('Erinnerungen: Einkaufsliste');
  expect(remindersAddresses('https://smutje.example.org')).toEqual({
    list: 'https://smutje.example.org/api/reminders/list',
    checked: 'https://smutje.example.org/api/reminders/checked',
  });
});

describe('areas for AI assistants', () => {
  it('shows every area on while nothing is stored, in the order of the page', () => {
    expect(areaSwitches({})).toEqual([
      { area: 'pantry', on: true, label: 'Vorrat' },
      { area: 'plan', on: true, label: 'Plan und Mahlzeiten' },
      { area: 'shopping', on: true, label: 'Einkaufsliste' },
      { area: 'diet', on: true, label: 'Ernährung ohne Namen (z. B. „1 Person isst vegetarisch“)' },
    ]);
  });

  it('switches one area and keeps the others and the rest of the settings', () => {
    const off = switchArea(defaultSettings, 'pantry', false);
    expect(off.assistant).toEqual({ pantry: false, plan: true, shopping: true, diet: true });
    expect(off.meals).toBe(defaultSettings.meals);
    const both = switchArea(off, 'diet', false);
    expect(areaSwitches(both).map((entry) => entry.on)).toEqual([false, true, true, false]);
  });
});
