# ADR-001 · Werkzeugkette und Prüfbefehl

**Stand:** 19.11.2026 · **Status:** angenommen · **Schritt:** 0

- **Anlass:** Das Projekt braucht von Anfang an eine Werkzeugkette, mit der jeder weitere Schritt in seinem eigenen Arbeitsordner gebaut und mit einem einzigen Befehl geprüft werden kann. Das Web-Profil des Harness bringt sie fertig mit: Typen, Lint, Format, Unit- und Browser-Tests, Audit, Lizenzprüfung, CSP und eine leere lauffähige Seite.
- **Entscheidung:** Das Web-Profil wird übernommen; geändert wurden nur Projektname (`smutje`, Nutzer), Titel und Ignore-Listen.
  - Direkte Abhängigkeiten (alle nur zum Entwickeln, exakt gepinnt, Lizenz laut `pnpm licenses list --json`):

    | Paket | Version | Lizenz |
    | --- | --- | --- |
    | `@eslint/js` | 10.0.1 | MIT |
    | `@playwright/test` | 1.64.1 | Apache-2.0 |
    | `@sveltejs/vite-plugin-svelte` | 7.3.1 | MIT |
    | `@types/node` | 26.6.6 | MIT |
    | `eslint` | 10.14.0 | MIT |
    | `eslint-plugin-svelte` | 3.24.0 | MIT |
    | `globals` | 17.14.0 | MIT |
    | `prettier` | 3.9.10 | MIT |
    | `prettier-plugin-svelte` | 4.1.1 | MIT |
    | `svelte` | 5.57.3 | MIT |
    | `svelte-check` | 4.7.8 | MIT |
    | `typescript` | 6.0.3 | Apache-2.0 |
    | `typescript-eslint` | 8.72.1 | MIT |
    | `vite` | 8.3.6 | MIT |
    | `vitest` | 5.1.0 | MIT |

  - pnpm (`pnpm-workspace.yaml`): Mindestreife 7 Tage (`minimumReleaseAge: 10080`), `savePrefix: ''` (exakte Versionen), keine Bauskripte von Abhängigkeiten (`onlyBuiltDependencies: []`). Lockfile wird committet.
  - Audit-Ausnahme: `GHSA-g3hv-75wg-m249` (minimatch, nur innerhalb von ESLint; ESLint verlangt noch Hauptversion 10, behoben ist sie erst in 11; gelangt nie in die App). (Nutzer) Bleibt, bis ESLint eine behobene Version nutzt. Die frühere Ausnahme `GHSA-gcqx-w48m-w2h4` trat nicht mehr auf und wurde entfernt.
  - Lizenzen: Allowlist MIT, ISC, BSD-2-Clause, BSD-3-Clause, 0BSD, Apache-2.0 (`scripts/check-licenses.ts`).
  - Schichtregel: `domain` → `storage` → `app` → `ui`, erzwungen von `eslint/layers.js`.
  - Sicherheitsregeln im Lint: kein `eval` und Verwandte, kein Schreiben von HTML-Zeichenketten ins DOM, kein `{@html}`, kein `Math.random` in `src/`.
  - Format: Prettier prüft Code und Konfiguration. (Nutzer) Markdown ist ausgenommen (`*.md` in `.prettierignore`), damit Tabellen in der Doku kompakt bleiben und die Plan-Tabelle nicht umformatiert wird.
  - Browser-Tests: Port aus dem Ordnerpfad (`PORT_BASE` + FNV-1a % `PORT_RANGE`, siehe `harness.conf`), höchstens 2 Arbeiter, `retries: 0`, `forbidOnly`, `reducedMotion`. Matrix aus `playwright.config.ts`: `chrome`, `firefox`, `safari`, `tablet` (iPad), `phone-safari` (iPhone), `phone-chrome` (Android).
  - Ein Prüfbefehl: `pnpm verify` (Typen, Lint und Format, Unit-Tests, Audit, Lizenzen, Browser-Tests), eine Zeile je Teil, Exit-Code entscheidet.
- **Verworfen:** Eine eigene Werkzeugkette neu schreiben: mehr Aufwand, gleiches Ergebnis. Doku mit Prettier formatieren: sehr breite Tabellen und Änderungen an jeder Zeile, die eine Sitzung anfasst.
- **Folgen:** Keine eingebettete Schrift bis zur Gestaltung; die legt P1 fest. Der Server-Teil kommt nach ADR-002 in eigenen Schritten. `deploy/` gilt bis dahin nur für die statische Seite. Browser lassen sich in der Sandbox von Claude Code nicht starten; Browser-Tests und damit `pnpm verify` laufen außerhalb der Sandbox.
