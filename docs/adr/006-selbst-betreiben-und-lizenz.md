# ADR-006 · Selbst betreiben und Lizenz

**Stand:** 19.11.2026 · **Status:** angenommen · **Schritt:** P1

- **Anlass:** (Nutzer, 19.11.2026) Smutje soll nicht nur auf einem Server laufen. Andere Haushalte sollen ihr eigenes Smutje leicht selbst betreiben können. Damit stellten sich drei Fragen: Wo läuft es, was gehört in die Konfiguration, und unter welcher Lizenz wird es weitergegeben?
- **Entscheidung:**
  - (Nutzer) **Unterstützt wird der Container:** Docker auf einem eigenen Server, einem NAS oder einem Raspberry Pi. Klassischer Webspace nur mit PHP wird nicht unterstützt. Ohne Docker geht es auch direkt mit Node 26: `node dist-server/main.js`.
  - **Eine Installation ist ein Haushalt.** Es gibt keine Mandanten.
  - **Konfiguration nur über Umgebungsvariablen**, mit Vorgaben, die ohne Änderung funktionieren: `SMUTJE_PORT` (8080), `SMUTJE_HOST` (`0.0.0.0` im Container, sonst `127.0.0.1`), `SMUTJE_DATA_DIR` (`./data`, im Container `/data`), `SMUTJE_DATA_KEY` (Pflicht, ADR-007), `SMUTJE_STATIC_DIR` (`./dist`), `SMUTJE_PUBLIC_URL` (optional, für Cookies und Herkunftsprüfung), `SMUTJE_SETUP_CODE` (optional), `OPENROUTER_API_KEY` und `SMUTJE_AI_MODEL` (optional). Im Code und in den Vorgaben steht nichts, das zu einem bestimmten Server gehört.
  - **Alle Daten liegen in einem Ordner** (Datenbank und Sicherungen). Umziehen heißt: diesen Ordner kopieren und den Datenschlüssel mitnehmen.
  - **Updates:** neues Image bauen oder holen, neu starten. Die Migrationen laufen beim Start von selbst; vorher legt der Server eine Sicherung an. Ein Zurück auf eine ältere Fassung ist nur über die Sicherung möglich.
  - (Nutzer) **Lizenz: AGPL-3.0-or-later.** Den Wortlaut als `LICENSE` und den Eintrag in `package.json` setzt Schritt 1.
- **Verworfen:**
  - PHP-Webspace (Nutzer): Fachlogik doppelt, kein dauerhaft laufender Prozess.
  - Mehrere Haushalte in einer Installation: Rechte und Trennung der Daten, für niemanden gefragt.
  - MIT (Nutzer): Erlaubt verschlossene Fassungen, die anderen als Dienst angeboten werden.
  - „Später entscheiden“: Beiträge und Weitergabe brauchen von Anfang an eine klare Lizenz.
- **Folgen:** Die Abhängigkeiten müssen zur AGPL passen. Die Allowlist (MIT, ISC, BSD, 0BSD, Apache-2.0) tut das. Eine Installationsanleitung für andere, eine Beispiel-Compose-Datei ohne Reverse Proxy und den Weg, wie Updates zu anderen gelangen (z. B. ein veröffentlichtes Image), plant P2 mit dem Meilenstein „Veröffentlichung“. Der Deploy auf den eigenen Server bleibt in `deploy.md`.
