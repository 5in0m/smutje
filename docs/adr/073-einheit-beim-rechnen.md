# ADR-073 · Einheit beim Rechnen, Zahl ohne Einheit, Einkaufseinheit

**Stand:** 17.12.2026 · **Status:** angenommen · **Schritt:** K11

- **Anlass:** „3 Knoblauchzehen“ und „1 Knolle Knoblauch“ ergaben auf dem Zettel „4 Knoblauch“, weil die Zahl ohne Einheit und das Wort im Namen nicht zählten. Kräuter in Zweigen standen nie als „1 Bund“ auf dem Zettel, ein Stück Knoblauch hieß „Stück“ statt „Knolle“. (Nutzer, P57)
- **Entscheidung:**
  1. `unitOf(ingredient, measures)` und `stockUnitOf(item, measures)` (`src/domain/ingredients/unit-of.ts`) bestimmen erst beim Rechnen die Einheit: die eigene, sonst ein Wort im Namen (`wordUnit`: „Knoblauchzehen“, „Knolle Knoblauch“, „Thymianzweige“), sonst bei einer Menge `measures.bare` oder Stück. Ohne Lebensmittel oder ohne Menge bleibt alles wie gespeichert.
  2. `calcFamily` nimmt nach Mindestvorrat und Produkt-Inhalt die Einkaufseinheit `measures.buy`, sofern jeder Bedarf mit Menge dorthin umrechenbar ist; erst dann den ersten Vorratseintrag. Die Zeile wird aufgerundet („1 Knolle“, „1 Bund“).
  3. `measures.piece` gibt dem Stück eines Lebensmittels einen Namen („Knolle“, „Kopf“, „Schote“, „Staude“); er erscheint auf dem Zettel, in der Aufgabenliste und in den Erinnerungen, sonst „Stück“.
  4. Vorgaben in `MEASURE_DEFAULTS` (Knoblauch, Kohl, Salate, Kräuter, Staudensellerie, Lorbeer, Chili, Vanille); am Lebensmittel änderbar ab K13.
- **Verworfen:** Die Einheit beim Speichern setzen (das Rezept bleibt, wie es geschrieben ist; die Sammlung wirkt sofort ohne Migration). `knolle` als Einheit. Zahl ohne Einheit überall Stück, auch ohne Lebensmittel.
- **Folgen:** Neue Schlüssel für Zeilen, die bisher `-` hatten; Häkchen auf diesen Zeilen gehen einmalig beim Abgleichen verloren. Wer `buy` an einem Lebensmittel ändert, ändert den Schlüssel seiner Zeile. Ab K12 gilt dieselbe Einheit beim Kochen, im Vorrat und in den Nährwerten.
