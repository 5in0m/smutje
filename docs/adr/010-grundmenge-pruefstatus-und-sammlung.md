# ADR-010 · Grundmenge je Person, Prüfstatus und Einlesen der Rezeptsammlung

**Stand:** 19.11.2026 · **Status:** angenommen · **Schritt:** P2

- **Anlass:** (Nutzer, 19.11.2026) Ein früher Teil des Plans soll die bestehende Rezeptsammlung des Nutzers zum Grundbestand machen. Sie besteht vor allem aus OCR-PDFs. Was nicht eindeutig erfasst werden kann, wird als „zu prüfen“ gespeichert, nach der Prüfung als „freigegeben“. Rezepte gelten „für eine Person“ und werden bei Bedarf hochgerechnet; die Vorgabe für den Haushalt ist eine Einstellung. Über 5 Personen hinaus soll nicht stur malgenommen werden.
- **Entscheidung:**
  - **Grundmenge** (`basis`) eines Rezepts, eine von zwei Arten:
    - `person`: Alle Mengen gelten für **eine Person**, genau und ungerundet (aus „für 4: 250 g“ werden 62,5 g). Die Personenzahl des Originals bleibt als `sourceServings` zur Information.
    - (Nutzer) `fixed`: feste Menge, an einer Form oder Stückzahl orientiert, z. B. `1` „Springform (26 cm)“ oder `24` „Stück“. Gilt für Kuchen, Plätzchen, Brot. Gerechnet wird in Vielfachen (½, 1, 1½, 2 …), linear.
  - (Nutzer) **Haushalt:** `householdPersons` = **2**, als Einstellung änderbar. Danach richten sich Ansicht und Plan, solange man nichts anderes wählt.
  - (Nutzer) **Ab der 6. Person:** Bis `linearUpTo` = 5 Personen zählt jede voll, jede weitere mit `extraPersonFactor` = **0,8**. Das ergibt den Faktor `n` für `n ≤ 5`, sonst `5 + (n − 5) × 0,8`, auf 2 Stellen gerundet: 6 → 5,8 · 8 → 7,4 · 10 → 9. Beide Werte sind Einstellungen. Gerundet wird erst beim Anzeigen.
  - **Prüfstatus:** `review` („zu prüfen“) und `approved` („freigegeben“). Sie ersetzen `ok`, `inbox` und `draft` aus ADR-005 und `ARCHITECTURE.md` (P1). Rezepte vom Kurzbefehl, Rezepte nach einem KI-Ausfall und alles aus der Sammlung beginnen als `review`. Im Editor angelegte und die Demo-Rezepte sind `approved`. Hinweise (`reviewNotes`, je `path`, `code`, `text?`) sagen, was zu prüfen ist. Codes: `unreadable`, `uncertain`, `missing`, `duplicate`, `basis`, `ai-failed`, `other`. Beim Freigeben werden die Hinweise entfernt.
  - (Nutzer) **Sammlung einlesen:** **Erfassungs-Sitzungen** von Claude Code lesen die PDFs aus `privat/sammlung/quelle/`. Für jeden Abschnitt von höchstens 20 Seiten schreiben sie eine Erfassungsdatei (`smutje.capture`, Version 1) nach `privat/sammlung/erfasst/`. Ein PDF reservieren sie über einen Sperrordner, damit mehrere Sitzungen gleichzeitig arbeiten können. Ein Skript prüft die Erfassungsdateien, rechnet auf eine Person um, erkennt Duplikate und baut `privat/sammlung/bestand.json` im Austauschformat. Ein Befehl lädt die Datei idempotent in die Datenbank, als ein Command. Wie die Sitzungen erfassen, steht in `docs/SAMMLUNG.md`.
  - **Duplikate:** Gleicher normalisierter Titel und gleiche Zutatenzeilen gelten als dasselbe Rezept. Es bleibt eines; die Fundstellen stehen in den Notizen. Gleicher Titel mit anderen Zutaten ergibt an beiden den Hinweis `duplicate`, und der Mensch entscheidet.
- **Verworfen:**
  - Speichern für die Personenzahl des Originals: Jedes Rezept hätte eine andere Grundlage, und Plan und Einkaufsliste müssten ständig umrechnen.
  - Kuchen je Person (Nutzer): Eine Springform lässt sich nicht sinnvoll in Zwölftel kaufen.
  - Lineares Hochrechnen für alle Personenzahlen (Nutzer): Bei vielen Essern bleibt zu viel übrig.
  - Einlesen über die eigene KI-Schnittstelle (OpenRouter): Das käme erst mit P3, kostet je Seite und braucht den fertigen Import. Die Claude-Sitzungen können sofort lesen.
  - Freigeben ohne Prüfung, wenn eine Sitzung nichts Unklares findet: Der Nutzer will „freigegeben“ erst nach einer Prüfung. Die Oberfläche bekommt stattdessen „alle ohne Hinweis freigeben“.
- **Folgen:**
  - Echte Rezepte, PDFs und Erfassungsdateien liegen nur in `privat/`; Berichte nennen nur Zahlen.
  - Die Zwischenstufe „Editor rechnet für N Personen“ ist linear: Wer ein Rezept für 4 eingibt, speichert ein Viertel.
  - Die Einkaufsliste rechnet mit demselben Personenfaktor.
  - Ein neuer Sitzungstyp „Erfassung“ steht in `CLAUDE.md`. Er arbeitet ohne Git und ohne Arbeitsordner und schreibt nur in `privat/sammlung/erfasst/`.
