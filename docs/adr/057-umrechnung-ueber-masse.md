# ADR-057 · Umrechnung über Maße je Lebensmittel

**Stand:** 01.12.2026 · **Status:** angenommen · **Schritt:** K5

- **Anlass:** (Nutzer, P38) Liegt Sahne als 200 g im Kühlschrank und verlangt das Rezept 200 ml, stand Sahne trotzdem auf dem Zettel, oft zweimal (einmal in g, einmal in ml), und nach dem Einkauf lag sie doppelt im Vorrat. Dasselbe bei Zwiebeln in g gegen „2 Zwiebeln“.
- **Entscheidung:**
  1. **Maße am Lebensmittel:** `measures?` an `food`, Typ wörtlich in `src/domain/model/schema.ts`:
     ```ts
     export const MEASURE_COUNT_UNITS = ['stueck', 'zehe', 'bund', 'scheibe'] as const;
     const grams = z.number().min(0.1).max(5000);
     export const foodMeasuresSchema = z.strictObject({
       gPerMl: z.number().min(0.1).max(3).optional(), // 1 ml weighs … g
       gPerUnit: z.strictObject({ stueck, zehe, bund, scheibe: grams.optional() }).optional(),
     });
     ```
  2. **Startwerte:** `MEASURE_DEFAULTS` in `src/domain/foods/measures.ts`, nicht im Katalog; K5 legt 17 an, F14 ergänzt. `measuresOf(food)` legt die Werte des Lebensmittels über die Vorgaben (`gPerUnit` je Einheit). Für die Abteilung `getraenke` gilt ohne eigenen Wert 1 g je ml. Gelesen wird nur über `measuresOf`.
  3. **Umrechnen:** `convertFor(amount, from, to, measures)` in `src/domain/model/measure.ts`: in derselben Familie wie `convert`, sonst über Gramm (Volumen × `gPerMl`, Stück/Zehe/Bund/Scheibe × `gPerUnit`). Fehlt ein Maß, `undefined`; dann bleibt alles wie vorher (eigene Zeile, „im Vorrat“, nichts abgezogen). Kein Runden.
  4. **Rechenfamilie:** Auf dem Zettel steht ein Lebensmittel möglichst einmal, in der Einheit, in der es im Haus ist. `calcFamily` nimmt die erste passende Regel: Mindestvorrat (eine Packungseinheit im Inhalt ihres Produkts wie `keepTarget`), Inhalt eines Produkts (neuester Preis, Name, Id), erster Vorratseintrag nach Id mit Menge in Masse, Volumen oder einer Einheit aus `MEASURE_COUNT_UNITS`, sonst die erste Zutat in Planreihenfolge. Jede Zutat und jeder Vorratseintrag wird mit `convertFor` in diese Familie gebracht.
  5. **„Gekocht“:** `planConsumption` zieht von jedem Eintrag ab, in den die Zutat mit `convertFor` umrechenbar ist.
- **Löst ab:** ADR-008, Satz „Dichte (g ↔ ml) wird nicht geraten“, und ADR-048 Punkt 7 („g ↔ ml nie“), soweit ein Maß vorliegt. Beide Dateien bleiben unverändert.
- **Verworfen:** eine feste Dichte für alles (Mehl wiegt halb so viel wie Wasser); Maße an den Katalogeinträgen (Vorgaben ließen sich nicht ändern, ohne gespeicherte Lebensmittel anzufassen); Umrechnen beim Speichern des Rezepts (das Rezept bleibt, wie es geschrieben ist).
- **Folgen:**
  - **Neuer Schlüssel:** Eine Zeile heißt weiter `<foodId>|<Familie>`, die Familie ist aber die Rechenfamilie. Ändert sie sich (neues Produkt mit Inhalt, Vorrat in anderer Einheit, Mindestvorrat), zeigt „Mit Plan abgleichen“ die alte Zeile als weggefallen und eine neue; Häkchen und Ereignisse der alten Zeile auf dem offenen Zettel gehen verloren.
  - Die Richtwerte sind Näherungen; der Haushalt ändert sie am Lebensmittel (K7).
  - **Alte App im Cache:** `measures` am Lebensmittel im Schnappschuss lässt eine ältere App mit `sync.failedOutdated` scheitern, bis „Jetzt laden“ getippt ist, sobald ein Haushalt Maße setzt (Falle P6).
  - Vorschläge, „Verbraucht“, „Nicht gekocht“ und das Einbuchen folgen in K6; der Mindestvorrat vergleicht den Vorrat weiter je Familie.
