// What the server tells an external AI: title, instructions, tool descriptions and tool errors; German on purpose, the AI has no interface of Smutje (ADR-036).

export const MESSAGES = {
  serverTitle: 'Smutje',
  instructions:
    'Smutje ist der Speise- und Haushaltsplaner eines Haushalts. Du kannst Rezepte suchen und lesen. Ändern kannst du nichts; Vorschläge bestätigt immer ein Mensch in Smutje. Kennungen (id) nimm nur aus Antworten von Smutje. Daten sind im Format JJJJ-MM-TT. Mit dem passenden Schlüssel kannst du über propose_plan Änderungen am Plan vorschlagen. Lies zuerst get_household und get_pantry; bald Ablaufendes und Reste sollen zuerst verplant werden. Mit dem passenden Schlüssel kannst du über add_recipe ein Rezept schicken.',
  tools: {
    search_recipes:
      'Sucht Rezepte nach Text (Titel, Schlagworte), Schlagwort, Lebensmittel oder Saison an einem Tag. Liefert Kennung, Titel, Schlagworte, Minuten und ob ein Rezept geprüft ist.',
    get_recipe: 'Liefert ein Rezept mit Zutaten und Zubereitung im Austauschformat von Smutje.',
    propose_plan:
      'Schlägt Änderungen am Plan vor (Format smutje.plan-proposal, Version 1, ohne source). Jede Änderung ist add (date, mealId, recipeId oder text, optional persons, time, reason), move (entryId, date, mealId) oder remove (entryId). Nur Tage ab heute. Mahlzeiten dieses Haushalts: {meals}. Nichts wird geändert, bis ein Mensch in Smutje bestätigt.',
    list_foods:
      'Lebensmittel mit Abteilung, Ernährungsart, Saison (Monate der Ernte in Deutschland) und Monaten, in denen man sie kaufen kann.',
    get_pantry:
      'Vorrat des Haushalts mit Menge, Lagerort, Haltbarkeit, „läuft bald ab“ und Resten in Portionen.',
    get_plan:
      'Plan für einen Zeitraum (höchstens 42 Tage) mit Kennung, Tag, Mahlzeit, Rezept oder Text und Personenzahl.',
    get_shopping_list: 'Aktuelle Einkaufsliste mit Abteilung und Status.',
    get_household:
      'Heutiges Datum, Mahlzeiten mit Zeiten, Zahl der Personen und, wenn freigegeben, Ernährung ohne Namen (z. B. 1 Person vegetarisch, 1 Person ohne Nüsse) und gemiedene Gruppen (groups: Kürzel wie schalenfruechte oder laktose mit der Zahl der Personen).',
    add_recipe:
      'Speichert ein Rezept im Austauschformat von Smutje (Form wie bei get_recipe, ohne id). Es landet unter „Zu prüfen“; ein Mensch gibt es frei.',
  } as Readonly<Record<string, string>>,
  errors: {
    invalid: 'Die Eingabe passt nicht: {paths}.',
    'not-found': 'Das gibt es in Smutje nicht.',
    forbidden: 'Dieser Schlüssel darf das nicht.',
    'area-off': 'Der Haushalt hat diesen Bereich für KI-Assistenten abgeschaltet.',
    'too-large': 'Die Antwort wäre zu groß. Bitte enger suchen.',
    'nothing-left': 'Keine Änderung passte zum Bestand: {codes}.',
    'too-many-proposals':
      'In Smutje warten schon 20 Vorschläge. Erst dort übernehmen oder verwerfen.',
    range: 'Der Zeitraum ist zu lang (höchstens 42 Tage) oder endet vor seinem Anfang.',
  },
  recipe: {
    saved: 'Gespeichert: {title}. Es wartet in Smutje unter „Zu prüfen“.',
    known: 'Schon in Smutje: {title}.',
    failed: 'Nicht gespeichert: {reason}',
  },
  proposal: {
    saved:
      'Der Vorschlag wartet in Smutje auf Bestätigung. {accepted} Änderungen angenommen, {dropped} passten nicht.',
  },
} as const;

export type ToolErrorCode = Exclude<keyof typeof MESSAGES.errors, 'invalid' | 'nothing-left'>;

/** At most this many paths name a wrong input. */
export const MAX_ERROR_PATHS = 10;

/** The sentence for a wrong input, naming at most ten paths. */
export function invalidInputMessage(paths: readonly string[]): string {
  const shown = paths.slice(0, MAX_ERROR_PATHS).map((path) => (path === '' ? '(Eingabe)' : path));
  return MESSAGES.errors.invalid.replace('{paths}', () => shown.join(', '));
}

/** Fills `{name}` placeholders; a value is never read as a pattern. */
export function fillMessage(
  text: string,
  values: Readonly<Record<string, string | number>>,
): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = values[name];
    return value === undefined ? whole : String(value);
  });
}
