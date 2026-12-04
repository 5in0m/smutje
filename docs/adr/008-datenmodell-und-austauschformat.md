# ADR-008 · Datenmodell und Austauschformat

**Stand:** 19.11.2026 · **Status:** angenommen · **Schritt:** 1

- **Anlass:** Server, Datenbank, Oberfläche und Importe brauchen dieselbe Beschreibung der Daten. Sie muss früh stehen, damit die Schritte danach parallel laufen können.
- **Entscheidung:**
  - **Schemas als einzige Quelle der Typen:** Alle gespeicherten und ausgetauschten Daten sind `zod`-Schemas in `src/domain/model/schema.ts`. Die TypeScript-Typen werden mit `z.infer` daraus abgeleitet und nirgends ein zweites Mal geschrieben. `zod` 4.6.7 (MIT, keine eigenen Abhängigkeiten) steht unter `dependencies`; es ist das einzige Paket, das `domain` importieren darf (ADR-003).
  - **Strenge Objekte:** Alle Objekte sind `z.strictObject`; ein unbekanntes Feld ist ein Fehler. Was von außen kommt, wird so nie still erweitert.
  - **Befunde statt Ausnahmen:** `validate` macht aus einem Schemafehler eine Liste von Befunden (`level`, `path`, `code`, `params`). Die Oberfläche übersetzt die Codes in Texte; die Fachlogik kennt keine Wortlaute.
  - **Austauschformat Version 1:** `{ "format": "smutje.recipes", "version": 1, "recipes": [...] }`, höchstens 5000 Rezepte und 20 000 000 Zeichen. `id` und `status` sind beim Einlesen freiwillig, beim Ausgeben immer da; ausgegeben wird nach Titel (deutsche Sortierung), dann nach Kennung. Eine neue Version bekommt eine neue Zahl; ältere Dateien liest ein eigener Lesezweig.
  - **Einheiten:** 16 feste Codes. Masse (`g`, `kg`) und Volumen (`ml`, `l`, `tl` = 5 ml, `el` = 15 ml) lassen sich ineinander umrechnen, alle anderen (Anzahl) nur innerhalb derselben Einheit. Dichte (g ↔ ml) wird nicht geraten.
  - **Rundung beim Anzeigen:** `g` und `ml` unter 10 auf 1, unter 250 auf 5, sonst auf 10; `kg` und `l` auf 0,05; alle anderen unter 1 auf 0,25, sonst auf 0,5, mindestens 0,25. Gespeichert wird ungerundet (je Person, ADR-010). Bei Faktor 1 wird nicht gerundet: Das Rezept erscheint so, wie es gespeichert ist. Bruchteile werden als `Math.round(x * k) / k` gerundet, nicht mit einer Division, weil sonst `1,125 / 0,05` falsch rundet.
  - **Personenfaktor:** `n` bis `linearUpTo`, danach `linearUpTo + (n − linearUpTo) × extraPersonFactor`, auf 2 Stellen gerundet (ADR-010). Beide Werte stehen in den Einstellungen.
  - **Namen in den Vorgaben sind Daten:** Mahlzeiten und Lagerorte haben eine feste Kennung (`mittag`, `kuehlschrank`) und einen Namen, den der Haushalt ändern darf. Die Fachlogik arbeitet nur mit Kennungen. Die Vorgaben stehen in `defaultSettings`.
  - **Zeit und Zufall von außen:** `createRandom(seed)` (mulberry32) liefert die Zufallszahlen; `domain` ruft nie `Math.random` oder die Uhr auf.
  - **Schichtregel:** `eslint/layers.js` kennt `importers` und `server` (je mit dem Rang von `storage` beziehungsweise `ui`) und `onlyFrom`: `ui` darf nur `domain` importieren.
  - **Lizenz:** Smutje steht unter AGPL-3.0-or-later (ADR-006); `LICENSE` enthält den unveränderten Wortlaut, `package.json` bleibt `private`.
- **Verworfen:**
  - Handgeschriebene Typen neben den Schemas: Sie laufen früher oder später auseinander.
  - Nicht strenge Objekte: Tippfehler in Austauschdateien oder KI-Antworten blieben unbemerkt.
  - Gewichte für Volumen schätzen (1 ml = 1 g): Für Mehl oder Honig falsch, also keine Umrechnung.
- **Folgen:**
  - Die Schemas für Vorrat, Plan, Einkaufszettel und Personen stehen schon, werden aber erst in P3 benutzt.
  - Das Lebensmittel-Schema (`foodSchema`) ist da; der Katalog selbst kommt mit Schritt 7 (ADR-009). Die Demo-Rezepte nennen Kennungen, die dieser Katalog liefern muss.
  - Weitere Einheiten (Dosengrößen, Gläser) wären ein neuer Code und damit eine Schemaänderung samt Migration.
