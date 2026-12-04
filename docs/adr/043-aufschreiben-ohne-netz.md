# ADR-043 · Aufschreiben ohne Netz

**Stand:** 24.11.2026 · **Status:** angenommen · **Schritt:** E7 · erweitert ADR-017 und ADR-028, ergänzt ADR-013

- **Anlass:** (Nutzer, P22) Auf dem iPhone stehen zwei Fragen im Mittelpunkt: „Was muss ich kaufen?“ und „Was will ich noch aufschreiben?“. Im Laden fällt oft erst ohne Empfang ein, was noch fehlt. Bisher ging „Was fehlt?“ nur mit Verbindung; ohne Netz waren nach ADR-017 und ADR-028 nur Statuswechsel und Körbe änderbar.
- **Entscheidung:**
  - **Ohne Netz ändern** (erweitert ADR-017, ADR-028): außer Statuswechseln und Körben jetzt auch **einen Eintrag der Einkaufsliste aufschreiben**.
  - **Format** (`src/domain/contract/shopping.ts`, `pendingAddSchema`): `{ format: 'smutje.shopping-add', id, listId, key, name, foodId?, productId?, at }`. `id` ist eine UUID des Geräts und zugleich die Kennung in `pending`; `key` ist der Schlüssel der Zeile (`lineKey`), auf dem Gerät mit derselben Regel berechnet wie auf dem Server (gewähltes Lebensmittel, Lebensmittel des Produkts oder `mappedFood`). `at` ist die Uhr des Geräts, nur zur Anzeige.
  - **Auf dem Gerät:** Der Eintrag liegt als eigene Änderung in `pending` (`area: 'shopping'`) und steht sofort auf der Liste, mit der Pille „ungesendet“. Er lässt sich abhaken wie jede Zeile (Ereignis mit `basedOn: null` auf seinen `key`). „Zurücknehmen“ nimmt zuerst das letzte eigene Ereignis, ohne Ereignisse den Eintrag selbst. Steht der `key` schon auf der Liste, erscheint er nicht doppelt.
  - **Senden:** Reihenfolge Körbe → wartende Einträge → Ereignisse. Je Eintrag `POST /api/shopping/lists/:id/lines` mit `{ name, key, foodId?, productId? }` **ohne** `version`. Erfolg entfernt den Eintrag; `404` (Liste weg, weil es einen neuen Zettel gibt) entfernt den Eintrag und seine Ereignisse mit Meldung; ein Netzfehler lässt alles stehen. Danach gehen die Ereignisse wie bisher hinaus; der Server kennt die Zeile dann schon.
  - **Idempotent über den Schlüssel:** Ohne `version` schreibt der Server gegen die aktuelle Version. Gibt es die Zeile mit dem berechneten Schlüssel schon (derselbe Eintrag zweimal gesendet, oder ein anderes Gerät hat ihn aufgeschrieben), gilt das als angenommen: Antwort mit der aktuellen Version und der letzten Nummer des Protokolls als `tx`, geschrieben wird nichts. Mit `version` bleibt `duplicate-line` wie bisher. Weicht der Schlüssel des Geräts vom berechneten ab, gilt der berechnete; das Gerät gleicht danach ab.
  - **Ohne Versionsprüfung,** weil Hinzufügen vertauschbar ist: Zwei Geräte, die verschiedene Einträge aufschreiben, stören sich nicht.
  - Ins Protokoll des Servers kommen weder Name noch Lebensmittel (ADR-007).
- **Verworfen:**
  - Ein neues Ereignis im Format der Statuswechsel („Zeile angelegt“): würde `shoppingEventSchema`, die Buchung und die Konfliktregeln berühren.
  - Senden mit der Version des Zettels vom Gerät: Jede fremde Änderung am Zettel seit dem letzten Abgleich ließe den Eintrag mit `409` scheitern, obwohl Hinzufügen nichts überschreibt.
  - Die Kennung des Eintrags als Kennung der Zeile: Zeilen werden über ihren Schlüssel wiedererkannt (Falle „Zettel und Plan“, P6), nicht über eine Kennung.
- **Folgen:**
  - Gibt es beim Senden einen neuen Zettel, geht der Eintrag verloren und wird gemeldet („… wurde nicht übernommen, weil es einen neuen Zettel gibt.“); man schreibt ihn neu auf.
  - Menge oder Produkt eines wartenden Eintrags lassen sich erst nach dem Senden über das Menü ändern.
  - Wie Statuswechsel und Körbe liegen wartende Einträge unverschlüsselt auf dem Gerät (ADR-017) und bleiben beim Abmelden, bis sie gesendet sind.
  - `addLineRequest` nimmt das alte Format mit `version` weiter an; die Antwort ist unverändert, eine App im Cache von vor E7 merkt nichts.
