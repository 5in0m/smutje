# ADR-046 · Gekauft, aber nicht in den Vorrat

**Stand:** 24.11.2026 · **Status:** angenommen · **Schritt:** E8 · ergänzt ADR-013 und ADR-017, berührt ADR-028 nicht

- **Anlass:** (Nutzer, P23) Nach dem Einkauf landet jeder gekaufte Artikel beim Senden im Vorrat. Manches wird aber gleich verbraucht oder soll später mit mehr Angaben erfasst werden. Der Kauf soll trotzdem zählen (Preis, Auswertung).
- **Entscheidung:**
  - **Feld:** Ein Ereignis der Einkaufsliste kann `toPantry: false` tragen (`shoppingEventSchema`, `src/domain/model/schema.ts`). Dann bucht der Server den Kauf (Preis, Auswertung), aber **keinen** Vorratseintrag.
  - **Regeln:** Das Feld gibt es nur als `false` (fehlt es, gilt „in den Vorrat“) und nur zusammen mit `status: 'bought'`; sonst lautet der Befund `to-pantry-status`. Es kommt vom Gerät und gilt nur für das Ereignis, das bucht.
  - **Buchung** (`planBooking`): Je gebuchtem Ereignis entsteht wie bisher ein Kauf. Ein Vorratseintrag entsteht nur bei `toPantry !== false`. Die Zeile gilt trotzdem als gebucht: Ein zweites Ereignis derselben Zeile ohne `again` bucht nichts mehr. Die Antwort des Servers bekommt kein neues Feld; `booked.pantryItems` ist dann kleiner als `booked.purchases`.
  - **Auf dem Gerät:** Die Auswahl trifft man in der Zusammenfassung vor dem Senden. Sie ändert das wartende Ereignis in `pending` als Ganzes (`LocalStore.replacePending`, eine Transaktion), solange es nicht gesendet ist.
  - **Schema:** `deviceEventSchema` baut nicht mehr auf `shoppingEventSchema.omit(…)` auf, weil Zod 4 `.omit()` nach `.refine()` verweigert. Stattdessen gibt es `shoppingEventBase` (ohne Regel) und `toPantryRule`; beide Schemas wenden die Regel an.
- **Verworfen:** Ein eigener Status „verbraucht“. Er hätte die Statusfolge (ADR-017) und die Konfliktregeln berührt.
- **Folgen:**
  - Eine App von vor E8 kennt das Feld nicht: Ein gespeichertes Ereignis damit lässt sie mit `sync.failedOutdated` scheitern (strenges Schema, Falle P5). Nach dem Update einmal „Neue Version laden“ (steht im Handbuch).
  - Die Auswahl gilt nicht für Körbe: Sie werden vor dem Senden bestätigt (ADR-028).
  - Die Menge eines Artikels im Vorrat lässt sich vor dem Senden nicht ändern, sondern danach im Vorrat.
