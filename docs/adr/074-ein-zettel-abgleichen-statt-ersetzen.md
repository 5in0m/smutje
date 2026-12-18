# ADR-074 · Ein Einkaufszettel, abgeglichen statt ersetzt

**Stand:** 17.12.2026 · **Status:** angenommen · **Schritt:** E18

- **Anlass:** (Nutzer, P58) Ein neuer Zeitraum oder ein zweites „Zettel erstellen“ löschte den Zettel samt Ereignissen und legte einen mit neuer `id` an. Selbst aufgeschriebene Zeilen gingen verloren; Häkchen und Einträge, die ein Gerät ohne Netz noch nicht gesendet hatte, lehnte der Server danach ab (`unknown-list`). Außerdem blieb eine gekaufte Zeile „gekauft“, auch wenn der Plan mehr davon brauchte.
- **Entscheidung:**
  - **Es gibt einen Zettel, der nie ersetzt wird.** `POST /api/shopping/lists` gleicht bei vorhandenem Zettel nur dessen Zeitraum ab (Antwort 201, gleiche `id`); `replace` wird angenommen und übergangen, `open-list` gibt es nicht mehr. `POST …/refresh` darf `from` und `to` (nur zusammen) mitschicken und ändert so den Zeitraum.
  - **Alles Neurechnen geht über `reconcileLines`** (`src/domain/model/shopping-reconcile.ts`), je Schlüssel (L gespeicherte, F neu gerechnete Zeile):
    1. L fehlt, F da: neu (`added`, `openedAt` = jetzt).
    2. Strittig: bleibt mit Ereignissen; mit F gilt dessen Menge.
    3. Erledigt (gekauft, verworfen), neuer Zeitraum: mit F wieder offen ohne Ereignisse (`reopened`), ohne F fällt sie weg, auch eine eigene (`removed`).
    4. Erledigt, gleicher Zeitraum: ohne F bleibt sie im Archiv; mit F nur dann wieder offen, wenn F ein Lebensmittel und eine Menge hat, nicht `inPantry` ist und sich von L unterscheidet; sonst bleibt sie gekauft (mit Änderung, falls F anders ist).
    5. Offen: mit F gilt F (Menge, Produkt, Rezepte); ohne F bleibt eine eigene Zeile, eine aus dem Plan entfällt samt Ereignissen.
    - Eine eigene Zeile, deren Schlüssel der Plan braucht, bekommt die Werte aus dem Plan, bleibt aber `manual` und behält `addedAt`.
  - **`openedAt`** an der Zeile: seit wann sie offen ist (neu oder wieder offen); fehlt es, gilt `addedAt`, sonst `createdAt` des Zettels. Jeder Vergleich zweier Zeilen lässt es weg (`sameLine`). Gebraucht nur von Google Tasks (E19).
  - **Mehrere Haushaltsmitglieder:** Die zuletzt übernommene Änderung des Zeitraums gilt.
  - Löst in ADR-013 ab: „Ein neuer Zettel ersetzt den alten samt Ereignissen …“ und den Satz zu „Zettel erneuern“.
- **Verworfen:**
  - Neuen Zettel anlegen und eigene Zeilen hinüberkopieren: neue `id`, ungesendete Häkchen und Einträge würden abgelehnt, Erinnerungen und Aufgaben müssten neu angelegt werden.
  - Ein Zettel je Person oder Zeitraum.
  - Ein Zeitraum, der nur wächst: Kürzen bräuchte einen eigenen Knopf.
  - Gekaufte Zeilen nie abräumen: Die Grenze von 500 Zeilen wäre nach einigen Monaten erreicht.
  - Im gleichen Zeitraum jede gekaufte Zeile mit Bedarf wieder öffnen: Zeilen ohne Lebensmittel oder Menge stünden gleich nach dem Kauf wieder offen.
- **Folgen:** Oberfläche in E20, Google Tasks in E19. Eine alte App im Cache liest den Zettel mit `openedAt` erst nach „Jetzt laden“. Eine eigene Zeile, deren Schlüssel der Plan braucht, zeigt die Menge aus dem Plan. Browser-Tests teilen einen Zettel, der wächst (Falle P58). Ein vom Nutzer gewähltes Produkt überlebt den Abgleich weiter nicht (ADR-013).
