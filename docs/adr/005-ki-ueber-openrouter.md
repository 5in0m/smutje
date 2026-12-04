# ADR-005 · KI über OpenRouter: Modell, Kosten, Ausfall

**Stand:** 19.11.2026 · **Status:** angenommen · **Schritt:** P1

- **Anlass:** ADR-002 legt OpenRouter auf dem Server fest. Offen waren das Modell, der Kostenrahmen und das Verhalten, wenn die KI nicht antwortet.
- **Entscheidung:** (Nutzer, nach Empfehlung)
  - **Modell:** **eines für Text und Bilder.** Es soll günstig sein, Bilder lesen und strukturierte Antworten nach JSON-Schema liefern können. Die Kennung ist eine Einstellung des Servers (`SMUTJE_AI_MODEL`), kein fester Wert im Code. Welche Vorgabe gilt, entscheidet der Schritt, der den KI-Adapter baut: nach der dann aktuellen Preisliste von OpenRouter und mit dem Nutzer. Ein zweites Modell nur für Bilder kommt erst, wenn eines nicht reicht.
  - **Schlüssel:** `OPENROUTER_API_KEY` steht nur in `.env` auf dem Server. Ohne Schlüssel läuft Smutje ohne KI (siehe Ausfall).
  - **Kostendeckel:** standardmäßig **5 € im Monat**, einstellbar von 0 (KI aus) bis 100 €. Die App fordert die Kosten jeder Antwort mit an (`usage`) und zählt sie je Kalendermonat in der Datenbank. Ist der Deckel erreicht, gibt es bis zum Monatsende keine KI-Aufrufe. Zusätzlich setzt man bei OpenRouter selbst ein Guthaben-Limit für den Schlüssel; das steht im Handbuch.
  - **Was die KI bekommt:** nur Rezeptinhalte, Seitentext, Fotos und Freitext, die gerade importiert werden, außerdem die Liste der Lebensmittel-Kennungen zum Zuordnen. Nie Namen, Konten oder Vorlieben.
  - **Was zurückkommt:** nur JSON nach dem Schema aus `src/domain/` (`z.toJSONSchema`). Es wird mit `zod` geprüft; bei einem Fehler wird es verworfen. Die KI hat keine Werkzeuge und keine Schreibrechte. Je Aufruf gelten höchstens 60 Sekunden, Bilder höchstens 5 MB, Text höchstens 100 000 Zeichen.
  - **Ausfall:** Links mit eingebetteten Rezeptdaten (schema.org/JSON-LD) werden ohne KI übernommen. Alles andere wird als **Entwurf** gespeichert (Status `draft`), mit Rohtext oder Bild als Notiz, und der Nutzer macht es im Editor fertig. Es wird nicht automatisch wiederholt.
- **Verworfen:** KI-Aufrufe aus dem Browser (ADR-002). Ein festes Modell im Code: Preise und Angebot ändern sich schnell. Ein Deckel nur bei OpenRouter: Die App soll ihn auch selbst kennen und anzeigen können. Automatische Wiederholung: Kosten ohne Rückmeldung.
- **Folgen:** Die Netzwerkziele des Servers bleiben wie in `ARCHITECTURE.md` §11. Tests nutzen erfundene, abgelegte Antworten. Der KI-Adapter (`src/importers/ai/`) und die Kostenzählung entstehen in einem Schritt, den P2 plant.
