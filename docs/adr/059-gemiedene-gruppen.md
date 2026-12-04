# ADR-059 · Gemiedene Gruppen

**Stand:** 02.12.2026 · **Status:** angenommen · **Schritt:** M10

- **Anlass:** (Nutzer, P40) Wer keine Nüsse verträgt, soll nicht jede Nuss einzeln eintragen. Grundlage ist die Übersicht des Nutzers (EU-Verordnung 1169/2011 Anhang II, Allergieinformationsdienst, BfR).
- **Entscheidung:**
  1. **21 Gruppen** (`ALLERGEN_CODES`): die 14 EU-Allergene und Laktose, Fruktose, Sorbit, Histamin **sperren** wie eine Unverträglichkeit (Block `intolerance`); Birke (mit Erle, Hasel), Beifuß und Latex (`SOFT_ALLERGENS`) **ziehen nur Punkte ab** wie „mag ich nicht“. FODMAP entfällt.
  2. **An der Person** `avoidGroups?: { group, except[] }[]`; eine Ausnahme ist ein Lebensmittel, das die Person trotz Gruppe verträgt. Fehlt das Feld in einer Anfrage, bleibt der gespeicherte Wert (alte App im Cache). Doppelte Gruppen werden zusammengeführt, Ausnahmen geprüft (`unknown-food`).
  3. **Am Lebensmittel** `allergens?`; gelesen nur über `allergensOf(food)`: eigener Wert, sonst Vorgabe aus `src/domain/foods/allergen-defaults/` (nicht im Katalog, damit sie bestehende Haushalte erreicht; gefüllt von F17, F18), sonst keine. Haushaltsartikel haben keine. `avoidance(person, food)` liefert `'hard'`, `'soft'` oder nichts; hart gewinnt.
  4. **Smutje prüft nur Zutaten mit Lebensmittel.**
  5. **MCP-Sicht** `get_household` nennt `diet.groups` (Gruppe und Zahl der Personen, ohne Namen und Ausnahmen). An die KI des Anbieters (Chat, Planen mit KI) gehen gemiedene Gruppen nie.
- **Folgen:** neue Felder nur optional (Falle P5/P6); F17 und F18 füllen die Vorgaben, F16 schlägt Gruppen per KI vor.
