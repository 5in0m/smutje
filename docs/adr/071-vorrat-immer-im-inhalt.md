# ADR-071 · Vorrat eines Produkts mit Inhalt immer im Inhalt

**Stand:** 15.12.2026 · **Status:** angenommen · **Schritt:** V17

- **Anlass:** Eine Flasche Olivenöl (Produkt „Flasche, 500 ml“) im Vorrat fiel nicht vom Einkaufszettel, wenn sie als „1 Flasche“ statt als „500 ml“ gespeichert war: `applyPantry` kennt keine Umrechnung von Flasche nach ml und zeigte „Im Vorrat in anderer Einheit“; „Gekocht“ und Vorschläge zählten sie nicht. ADR-048 Nr. 1 verlangt den Inhalt, doch drei Wege hielten sich nicht daran: (1) Packungseinheit und Inhalt eines Produkts in einem Speichern geändert (`1 packung` blieb), (2) „1“ und „Flasche“ im Vorrat-Editor getippt, (3) Einbuchen eines Zettels von vor dem Inhalt.
- **Entscheidung:** (Nutzer, P55)
  1. **Daten geraderücken, nicht beim Rechnen umdeuten.** `itemInFill` (`src/domain/model/package.ts`) rechnet einen Eintrag **mit eigenem Produkt** mit Inhalt, gezählt in dessen Zähleinheit oder `packung`, in den Inhalt um („1 Flasche“ → „500 ml“). Alles andere bleibt dasselbe Objekt.
  2. Jeder Weg, der einen Vorratseintrag schreibt, nutzt es: `pantry.create` und `pantry.update`, `restateToFill` (Produkt ändern), `planBooking` (Einbuchen; der Kauf bleibt in Packungen) und einmal beim Start `pantry.restateToFill` (`restateCountedStock`, protokolliert nur die Zahl).
  3. **Editor:** Eine ganze Zahl in der Zähleinheit des Produkts oder `packung` liest `packStateOf` als Packungen; gespeichert wird der Inhalt.
  4. **Zutat ohne Menge** („Olivenöl“) entfällt vom Zettel, sobald das Lebensmittel mit Menge im Vorrat liegt; liegt nur ein Eintrag ohne Menge da, bleibt die Zeile mit „Im Vorrat in anderer Einheit“.
- **Verworfen:** Beim Rechnen umdeuten (Zettel, „Gekocht“, Vorschläge, Mindestvorrat und Anzeige müssten alle dieselbe Umdeutung kennen). Einträge ohne Produkt über `productForUnit` umrechnen: unklar, welches Produkt gemeint ist.
- **Folgen:**
  - Eine alte App im Cache zeigt bis „Jetzt laden“ noch „1 Flasche“.
  - Ein offener Zettel stimmt erst nach „Mit Plan abgleichen“.
  - Die Umrechnung beim Start lässt sich nicht rückgängig machen; sie ändert die Menge nicht, nur die Schreibweise.
  - Einträge ohne Produkt in Packungen bleiben, wie sie sind.
