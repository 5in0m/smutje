# ADR-065 · Eigene Nährwerte

**Stand:** 03.12.2026 · **Status:** angenommen · **Schritt:** M16 · ergänzt ADR-060

- **Anlass:** (Nutzer, P43) Der BLS kennt nicht jedes Lebensmittel (Gewürze, Saucen, eigene Lebensmittel). Der Haushalt soll Werte selbst eintragen können; ab M17 auch per KI schätzen lassen.
- **Entscheidung:**
  - Ein Lebensmittel kann `nutrients` tragen: alle acht Werte je 100 g (`nutrientsSchema`) oder keine. Teilweise Werte gibt es nicht.
  - Die Werte liegen in der Datenbank am Lebensmittel, nicht im Katalog. Gelesen wird nur über `nutrientsOf(food)`; eigene Werte gehen den BLS-Werten vor. `nutrientsSourceOf(food)` nennt die Quelle (`own`, `bls`).
  - Die Quelle ist sichtbar: im Steckbrief („Eigene Werte“ oder BLS) und am Rezept („Darin eigene oder geschätzte Werte.“, `RecipeNutrition.own`).
  - „Auf Vorgabe zurücksetzen“ (`resetFood`) entfernt die Werte; leere Felder im Editor entfernen sie ebenfalls. Haushaltsartikel haben keine Werte.
- **Verworfen:** einzelne Werte überschreiben (Mischung aus BLS und eigenen Werten wäre nicht erklärbar); eigene Werte in einer eigenen Tabelle (ein Feld am Lebensmittel genügt und folgt dem Muster von `measures`).
- **Folgen:**
  - Ältere Apps im Cache kennen `nutrients` nicht; das strikte Schema lässt sie beim Lesen mit `sync.failedOutdated` scheitern, bis „Jetzt laden“ getippt ist (Falle P5, wie bei `allergens`).
  - `updateDefaultFoods` ersetzt ein gespeichertes Lebensmittel, das einer früheren Vorgabe gleicht (`sameFood` vergleicht `nutrients` nicht), durch die neue Vorgabe und verlöre dabei eigene Werte; wie schon bei `measures`. Das trifft nur Katalog-Lebensmittel mit eigenen Werten, deren Vorgabe sich ändert; offen für einen späteren Schritt.
