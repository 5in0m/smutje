# ADR-068 · Daumen statt Sterne

**Stand:** 07.12.2026 · **Status:** angenommen · **Schritt:** M18 (Fachlogik), U28 (Oberfläche)

- **Anlass:** (Nutzer, P49) Drei Sterne sind für den Alltag zu fein abgestuft. Gewünscht sind zwei klare Urteile: 👍 und 👎.
- **Entscheidung:**
  1. Die persönliche Wertung eines Rezepts kennt nur 👍 (grün) und 👎 (rot). Das Herz („Lieblingsrezept“) bleibt unverändert.
  2. 👍 entspricht `stars: 3`, 👎 `stars: 1`. Ohne Daumen gilt das Rezept als neutral, wie bisher zwei Sterne.
  3. Ein Tipp auf den gesetzten Daumen nimmt ihn weg; ein Tipp auf den anderen Daumen wechselt.
  4. Abstand ohne Wertung (`minDaysNone`): 7 Tage. Zwei Sterne zählen wie keine Wertung. Das Feld „Abstand bei 2 Sternen“ verschwindet aus den Einstellungen.
  5. Punkte für 👍: `stars3` × Anteil der Anwesenden mit 👍. Wer 👎 gegeben hat, zählt nicht mit (das Rezept ist für diese Person ohnehin gesperrt).
- **Verworfen:** Datenmigration (`stars: 2` in `stars: 3` oder `stars: 1` umschreiben). Die Vorgaben von ADR-018 und der Vertrag bleiben gleich.
- **Folgen:**
  - Keine Migration. Gespeichert bleibt `stars`; Vertrag (`src/domain/contract/ratings.ts`), Routen, Kurzbefehl, MCP und Gerätekopie bleiben gleich.
  - Alte Wertungen mit `stars: 2` bleiben liegen und gelten überall wie keine Wertung.
  - `minDays2` bleibt im Schema, damit gespeicherte Einstellungen gültig bleiben; es wird nicht mehr gelesen. Aufräumen nur bei Bedarf.
