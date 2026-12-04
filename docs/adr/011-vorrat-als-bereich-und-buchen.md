# ADR-011 · Vorrat als Bereich und Buchen

**Stand:** 21.11.2026 · **Status:** angenommen · **Schritt:** V1

- **Anlass:** P6 plant Vorrat, Einkaufszettel und Buchen. Vor dem ersten Baustein (V1) steht fest, wie der Vorrat auf dem Gerät liegt, was „gekauft“ bewirkt und wie ein Doppelkauf behandelt wird.
- **Entscheidung:**
  - (Nutzer) Der Vorrat ist ein vierter Bereich auf dem Gerät (`pantry`, neben `recipes`, `plan`, `shopping`; ADR-017). Er hat einen eigenen Schnappschuss (`GET /api/sync/pantry`) mit Einstellungen und Einträgen, damit der Vorrat ohne Netz lesbar ist. Geändert wird nur mit Verbindung. Dokumentart `pantry-item`, verschlüsselt (ADR-007).
  - (Nutzer) Vorrat bei „gekauft“: Abhaken ist nur ein Statuswechsel auf dem Gerät. Das Senden bucht auf dem Server in einem Command den Kauf und den Vorrat (E3), mit Rückgängig. Vor dem Senden zeigt die App, was gebucht wird. Ein eigener Vorgang „Eingeräumt“ entfällt; Lagerort und Haltbar bis ändert man danach im Vorrat.
  - (Nutzer) Doppelkauf: Hakt eine zweite Person denselben Artikel unabhängig ab (zwei Ereignisse mit gleichem `basedOn`, beide `bought`), bucht der Server nur das zuerst empfangene. Die Konfliktansicht (E2) bietet „Beide haben gekauft“ und „Nur einmal“.
  - (Nutzer, P4) Lagerort aus der Abteilung, nur als Vorschlag: `kuehlregal` → `kuehlschrank`, `tiefkuehl` → `tiefkuehler`, sonst `vorratsschrank`; fehlt die Kennung in den Einstellungen, der erste Lagerort (`suggestLocation`).
  - „Läuft bald ab“ ist eine reine Funktion mit dem heutigen Datum als Parameter und der Schwelle `soonDays` aus den Einstellungen (`expiryState`, `expiringSoon`); gespeichert wird nichts davon. Ein Eintrag ohne Menge ist erlaubt (Menge offen).
  - Der Schnappschuss liefert die Einträge nach Name und Kennung; sortiert nach Ablauf wird in der Oberfläche mit dem heutigen Datum des Geräts.
  - Löschen übergibt die Version in der Adresse (`?version=`), wie bei Rezepten, denn ein DELETE hat keinen Körper.
- **Verworfen:** Stilles Buchen beim Abhaken (der Nutzer will sehen, was gebucht wird; ein Tipp übernimmt); Vorrat nur mit Netz (im Laden zählt, was zu Hause liegt); Vorrat als Teil des Rezept-Schnappschusses (jeder Abgleich lüde alles, und die alte App scheiterte bei jeder Änderung des Formats); Ablaufzustand speichern (würde täglich veralten).
- **Folgen:** Erweiterung von ADR-017: vierter Bereich. Eine alte App im Cache kennt `pantry` nicht; Neuigkeiten für den Bereich zeigt erst V2. Produkte (K1) kommen in denselben Bereich und erweitern den Schnappschuss; das ist ein neues Feld in einer strengen Antwort (Falle „Alte App im Cache“).
