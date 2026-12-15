# ADR-070 · Regeln für Formulare

**Stand:** 14.12.2026 · **Status:** angenommen · **Schritt:** Q4 (Haken, Rückfrage im Rezept-Editor); Q3, Q5 bis Q11 setzen die übrigen Regeln um

- **Anlass:** (Nutzer, P54) Die Prüfung der Formulare in Q2 fand 27 Befunde: Getipptes geht ohne Rückfrage verloren (C1), ein Konflikt verwirft Eingaben (C2), Zahlen werden je Formular anders gelesen (A3, C8), Löschen fragt mal nach und mal nicht (C4), Knopfreihen und Meldungen sind uneinheitlich. Mit dem Nutzer am 14.12.2026 abgestimmt („Festlegungen von P54“ in `docs/PLAN.md`).
- **Entscheidung:** Für jedes Formular, Seite oder Dialog, gilt:
  1. **Verlassen:** Mit ungespeicherten Änderungen fragt es vor dem Verlassen „Änderungen verwerfen?“ mit „Verwerfen“ und „Weiter bearbeiten“: bei „Abbrechen“, einem anderen Menüpunkt oder Link, Zurück im Browser, Esc in Dialogen. Beim Neuladen und Schließen fragt der Browser mit seinen eigenen Worten (`beforeunload`). Ohne Änderung keine Rückfrage.
  2. **Konflikt:** Hat jemand anderes gleichzeitig gespeichert, bleibt das Getippte stehen; im Formular steht „Inzwischen geändert“ mit „Neu laden“. Nichts lädt von selbst neu, kein Dialog schließt von selbst. „Neu laden“ fragt wie bei 1.
  3. **Zahlen:** deutsch und tolerant (`parseDecimal`): Punkt mit genau drei Ziffern danach ist ein Tausenderpunkt, sonst ist Punkt wie Komma ein Dezimalzeichen; Komma ist immer Dezimalzeichen. Textfelder mit `inputmode`, kein `type="number"`.
  4. **Löschen:** Vor jedem Löschen fragt ein Dialog („„{name}“ löschen?“ mit „Abbrechen“ und „Löschen“). Danach bleibt „Rückgängig“, wo es das gibt.
  5. **Knopfreihe:** „Speichern · Abbrechen · weitere · Löschen“; Löschen steht zuletzt.
  6. **Pflichtfelder:** „Speichern“ bleibt an; nach dem Antippen steht „Bitte ausfüllen.“ am leeren Feld mit `aria-invalid="true"`.
  7. **Ohne Verbindung:** überall „Ändern geht nur mit Verbindung.“ mit `role="status"`; die Einkaufsliste behält ihren eigenen Satz, weil Abhaken dort ohne Netz geht.
  8. **Vorschläge übernehmen:** füllen nur leere Felder; Getipptes bleibt.
  9. **Meldungen am Feld:** jede Meldung steht an ihrem Feld (`aria-invalid`, `aria-describedby`), nicht als allgemeines „Keine Verbindung“.
- **Der Haken im Router (Q4):**
  - `src/ui/leave-guard.ts` hält höchstens einen Haken: den des offenen Formulars. Das Formular vergleicht sein Formular mit dem Stand nach dem Laden bzw. Speichern (`isDirty`, per `JSON.stringify` der Momentaufnahme) und setzt den Haken nur, solange etwas geändert ist; beim Abbau nimmt es ihn weg. Nach erfolgreichem Speichern nimmt es ihn weg, bevor es weiternavigiert.
  - Der Router fragt den Haken vor dem Wechsel über Links und `navigate`. Bei Zurück/Vor hat der Browser die Adresse schon gewechselt; sagt der Haken nein, schreibt der Router die zuletzt gezeigte Adresse mit `pushState` zurück, ohne die Seite neu zu zeigen. Nach „Verwerfen“ nimmt der Router den Haken weg, bevor er wechselt. `beforeunload` ruft `preventDefault()` nur, solange ein Haken steht.
  - Die Frage ist ein eigener Baustein `ConfirmDialog` (`<dialog>`, `ask()` liefert ja/nein), einmal in der Hülle für die Rückfrage beim Verlassen; dieselbe Komponente dient später dem Löschen (Q9). Die Hülle meldet ihr `ask` mit `setLeavePrompt` an, Formulare setzen `askLeave` als Haken.
- **Verworfen:** `window.confirm()`: sieht anders aus als die App, hat keine Hinweise an den Knöpfen, sperrt die Seite und lässt sich in Browser-Tests nur als Browser-Dialog prüfen. Ein Haken je Formular in einer Liste: Es ist immer nur ein Formular offen; mehrere Haken hätten mehrere Fragen zur Folge. Eine eigene Frage beim Neuladen: Browser erlauben dort nur ihre eigene.
- **Folgen:**
  - Jedes neue Formular braucht `saved`, `dirty` und den `$effect` mit `setLeaveGuard` (Muster: `RecipeEditor.svelte`).
  - Browser-Tests, die tippen und ohne Speichern weggehen, bestätigen mit `discardChanges(page)` (`tests/e2e/helpers.ts`) oder speichern vorher; beim Neuladen mit Änderung braucht der Test `page.on('dialog', …)`.
  - Chrome schickt nach Zurück im Browser manchmal ein `close` an den eben geöffneten Dialog, obwohl er offen bleibt; `ConfirmDialog` wertet `close` nur als „nein“, wenn der Dialog wirklich zu ist.
  - Kommt man per Neuladen oder Adresse direkt in den Editor, ist Zurück ein Wechsel der Seite im Browser, kein `popstate`; dann schützt nur die Frage des Browsers (Safari auf dem iPhone zeigt sie nicht immer).
