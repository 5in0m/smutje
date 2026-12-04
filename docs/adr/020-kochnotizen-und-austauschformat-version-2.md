# ADR-020 · Kochnotizen und Austauschformat Version 2

**Stand:** 25.11.2026 · **Status:** angenommen · **Schritt:** N1 · nutzt ADR-005, ADR-008, ADR-031; Grundlage für N2

- **Anlass:** (Nutzer, P9) Der Haushalt will zu einem Rezept festhalten, was bei ihm anders läuft („Bei uns 10 Minuten länger“), ohne dass ein erneuter Import es überschreibt.
- **Entscheidung:**
  - **Zwei neue Felder am Rezept,** getrennt von `notes` (das gehört der Quelle und wird beim Import ersetzt): `stepNotes` (je Schritt höchstens eine Notiz, `step` ab 0, Text bis 2000 Zeichen, höchstens 100) und `kitchenNotes` („Unsere Notizen“, bis 20000 Zeichen). Beide `.optional()`, damit gespeicherte Rezepte gültig bleiben. `recipeSchema` verlangt `step < steps.length` (`step-note-range`); zwei Notizen am selben Schritt gibt `duplicate-step-note`. Die Anwendungsfälle Anlegen und Ändern prüfen die Grenze ebenfalls, weil sie nur den Entwurf prüfen.
  - **Schmaler Command** `recipe.set-notes` (`PUT /api/recipes/:id/notes`, Version nötig): ersetzt nur diese beiden Felder, lässt Status und Rest unberührt, ist rückgängig zu machen. Leere Liste und `kitchenNotes: null` entfernen die Felder.
  - **Import behält die Notizen:** Beim „Übernehmen“ eines bekannten Rezepts bleiben die Notizen des Bestands (die der Vorlage zählen nicht). Notizen zu Schritten, die es danach nicht mehr gibt, wandern als „Schritt {n}: {text}“ ans Ende von `kitchenNotes`. `diffRecipe` vergleicht beide Felder nicht, damit eine Notiz nie als „Änderung“ erscheint.
  - **Editor:** Er hat ein Textfeld für alle Schritte. Beim Speichern folgt eine Notiz dem Schritt mit gleichem Text, bleibt bei einem an Ort und Stelle geänderten Schritt stehen und geht sonst nach `kitchenNotes` (`reconcileStepNotes`). Die reine Hilfe `moveStepNotes` (Einfügen, Löschen, Verschieben) steht für Oberflächen mit Knöpfen je Schritt bereit.
  - **Austauschformat Version 2:** `toExchange` schreibt `"version": 2`; gelesen werden 1 und 2, alles andere ist ein Fehler. Mela und Rezeptsammlung bleiben unberührt.
- **Verworfen:**
  - Notizen in `notes` ablegen: Ein erneuter Import ersetzt sie.
  - Die Notizen nur auf dem Gerät halten: Sie wären am anderen Gerät und in der Austauschdatei weg.
  - Eine Version 1 weiterschreiben: Notizen gingen beim Export verloren.
- **Folgen:**
  - Ein älteres Smutje lehnt Version 2 ab (Falle P9); wer zwischen Installationen tauscht, aktualisiert zuerst.
  - Neue Felder in Antworten: Eine alte App im Cache zeigt `sync.failedOutdated`, bis „Jetzt laden“ getippt ist (Falle P5).
  - **Für N2 (KI):** An die KI gehen nur das Rezept (wie beim Import erlaubt, ADR-005) und der Text, den der Nutzer dafür schreibt; keine Namen, kein Vorrat, kein Plan.
