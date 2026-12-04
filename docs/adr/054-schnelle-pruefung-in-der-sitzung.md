# ADR-054 · Schnelle Prüfung in der Sitzung, volle beim Landen

**Stand:** 27.11.2026 · **Status:** angenommen · **Schritt:** H6

- **Anlass:** (Nutzer, 27.11.2026) Jeder Schritt wartete zweimal auf alle Browser-Tests: einmal in der Sitzung, einmal beim Landen. Ein voller Lauf dauert gut 8 Minuten, davon etwa 7 in sechs Browsern.
- **Entscheidung:**
  1. `pnpm verify --schnell` (oder `VERIFY_SCHNELL=1`) lässt die Teile „browser tests“ und „container“ aus und meldet je `skip  <name> (schnell)`; alles andere läuft wie bisher.
  2. Die Bau-Sitzung prüft mit `pnpm verify --schnell` und lässt die berührten Browser-Tests nur in Chrome laufen (`APP_E2E_BROWSERS=chrome`).
  3. `scripts/session-land.sh` prüft vor dem Einfügen alles, mit allen Browsern. Sind alle geänderten Dateien Doku (unter `docs/` oder `*.md`), läuft es mit `VERIFY_SCHNELL=1`, also ohne Browser-Tests.
  4. `CLAUDE.md` (Rezept, Schritt 6; Befehle) und `.claude/rules/sparsam.md` (Browser-Tests, Kontaktbogen, kleine Änderungen an der Oberfläche) sind angepasst.
- **Verworfen:** Weniger Browser in der Matrix (bleibt bei sechs). Browser-Tests beim Landen ganz weglassen.
- **Folgen:**
  - Grün in der Sitzung heißt nicht grün beim Landen; Firefox und Safari zeigen Fehler erst dort (Skill `flake`, dann derselbe Spec allein im betroffenen Browser).
  - Der Hauptzweig bleibt geprüft, weil `session-land.sh` vor dem Einfügen alles prüft.
