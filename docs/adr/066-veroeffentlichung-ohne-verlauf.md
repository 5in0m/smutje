# ADR-066 · Veröffentlichung als getrenntes Repository ohne Verlauf

**Stand:** 04.12.2026 · **Status:** angenommen · **Schritt:** R3 · ergänzt ADR-006, ADR-034

- **Anlass:** (Nutzer, P45) ADR-006 und ADR-034 versprechen, dass andere Haushalte Smutje aus dem Quellcode bauen und selbst betreiben. Dafür muss der Quellcode öffentlich sein. Dieses Repository ist aber auch die Werkstatt: Plan, Berichte, Sitzungsregeln und eine Entwicklungshistorie mit erfundenen Testwerten.
- **Entscheidung:**
  - (Nutzer) **Getrenntes öffentliches Repository ohne Verlauf**, ein Commit je Veröffentlichung mit Tag `v<MAJOR.MINOR.PATCH>`. Die Werkstatt bleibt, wie sie ist.
  - (Nutzer) **Umfang:** alles aus dem Hauptzweig außer den Werkstatt-Dateien in `.publishignore` (ein Pfad je Zeile, keine Muster). Die Harness-Skripte unter `scripts/` gehen mit.
  - (Nutzer) **Ein Skript:** `scripts/publish.sh <version>` exportiert per `git archive`, entfernt die Werkstatt-Dateien, setzt die Version nur im Export in `package.json`, prüft und committet in einen lokalen Klon unter `privat/oeffentlich/smutje`. Es pusht nie; hochladen tut der Nutzer selbst. `--probe` erzeugt nur den Export zum Durchsehen.
  - (Nutzer) **Prüfungen vor jedem Commit**, ein Befund bricht ab: eine lokale Sperrliste (`privat/oeffentlich/sperrliste.txt`, ausgegeben werden nur Datei und Zeile), persönliche Pfade, Mail-Adressen (nur noreply von GitHub, Beispiel-Domains und eine feste Liste erfundener Adressen aus Tests), gitleaks, tote relative Links in Markdown und `pnpm verify --schnell` in einer Kopie des Exports. Die Commit-Adresse muss eine noreply-Adresse von GitHub sein.
  - **gitleaks** v8.30.1 (MIT) als Docker-Image `ghcr.io/gitleaks/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f`, gepinnt per Digest, nicht als Abhängigkeit im Projekt. Regeln: Standard plus Ausnahmen in `.gitleaks.toml` (Werte mit „erfunden“, zwei feste Testwerte, das Alphabet für erzeugte Passwörter, das Lockfile). Neue Ausnahmen nur nach Rückfrage beim Nutzer.
  - (Nutzer) **Versionen:** In der Werkstatt bleibt `0.0.0`; jede Veröffentlichung ist größer als die letzte. Unten auf der Seite Einstellungen stehen Version und ein Link „Quellcode (AGPL)“ aus `package.json` (`repository.url`, R4, AGPL §13).
- **Verworfen:**
  - **Dieses Repository öffentlich stellen:** Werkstatt-Dateien und Historie würden mit veröffentlicht; die Historie nachträglich zu bereinigen ist fehleranfällig.
  - **Muster in `.publishignore`:** Eine Liste fester Pfade ist leichter zu prüfen; ein zu breites Muster entfernt still Code.
  - **gitleaks als npm- oder Systempaket:** neue Abhängigkeit für alle; das Image läuft nur beim Veröffentlichen.
- **Folgen:** Wer veröffentlicht, braucht Docker und die Sperrliste. Neue Testwerte, die wie Geheimnisse aussehen, sollten „erfunden“ im Wert tragen, sonst hält gitleaks die Veröffentlichung an. Der Test der Git-Sperre läuft im öffentlichen Repository nicht (`.claude/` fehlt), der Test von `publish.sh` nimmt dort eine eigene kleine Liste. Ein neues gitleaks-Image wird von Hand gepinnt (Version, Digest, hier eintragen).
