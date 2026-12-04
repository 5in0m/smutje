# ADR-058 · Gewürze als Grundausstattung

**Stand:** 01.12.2026 · **Status:** angenommen · **Schritt:** M9

- **Anlass:** (Nutzer, P38) Salz, Pfeffer und Oregano standen bei jedem Rezept auf dem Einkaufszettel und fehlten beim Kochen im Vorrat, obwohl der Haushalt sie immer hat.
- **Entscheidung:**
  1. **Häkchen am Rezept:** `recipe.spicesBasic?: false` („Gewürze sind Grundausstattung“). Fehlt der Wert, ist es an, für alle bestehenden und neuen Rezepte. Gespeichert wird nur `false`.
  2. **Wahl am Lebensmittel:** `food.basic?: boolean`. Fehlt der Wert, gilt die Abteilung „Gewürze“ (dazu die getrockneten Kräuter aus F15); frische Kräuter (Abteilung „Kräuter“) nie.
  3. **Eine Regel, drei Stellen:** `src/domain/model/spices.ts`:
     ```ts
     export function isBasicSpice(food: Pick<Food, 'aisle' | 'basic'> | undefined): boolean {
       if (food === undefined) return false;
       return food.basic ?? food.aisle === 'gewuerze';
     }
     export function skipsSpice(recipe: Pick<Recipe, 'spicesBasic'>, food: Pick<Food, 'aisle' | 'basic'> | undefined): boolean {
       return recipe.spicesBasic !== false && isBasicSpice(food);
     }
     ```
     `buildShoppingList` nimmt solche Zutaten nicht auf; `planConsumption` überspringt sie (keine Zeile, nichts fehlt, nicht in `unmatched`); `scoreRecipe` zählt sie nie als „nicht zu bekommen“.
- **Verworfen:** ein Gewürz-Häkchen je Zutat (zu viel Pflege); Gewürze aus dem Rezept entfernen (das Rezept bleibt, wie es geschrieben ist).
- **Folgen:**
  - Der Mindestvorrat (`addKeep`, `keepTarget`) fragt nie danach: Ist das Salz leer und hat es einen Mindestvorrat, kommt es weiter auf den Zettel.
  - **Alte App im Cache:** `food.basic` und `recipe.spicesBasic` im Schnappschuss lassen eine ältere App mit `sync.failedOutdated` scheitern, bis „Jetzt laden“ getippt ist, sobald ein Haushalt einen Wert setzt (Falle P5).
  - Ein Rezept mit Häkchen aus verhält sich wie vor M9.
  - Wer den Vorschlagswert (Saison, Verfall) für Gewürze ändern will, tut das in einem eigenen Schritt; M9 ändert nur die Sperre „nicht zu bekommen“.
