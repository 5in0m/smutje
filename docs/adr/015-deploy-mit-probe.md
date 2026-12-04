# ADR-015 · Deploy mit Probe, Container-Prüfung nur mit Docker

**Stand:** 19.11.2026 · **Status:** angenommen · **Schritt:** H2

- **Anlass:** In Schritt 2 stand `env_file` in `deploy/docker-compose.yml` in einer Form, die Compose nicht versteht. Aufgefallen ist das erst beim Deploy. `deploy/**` war vorher nie geprüft worden, und der Deploy hat die alte Version getauscht, bevor der Rauchtest lief. Ein kaputtes Abbild hätte die Seite also lahmgelegt.
- **Entscheidung:**
  - **Probe vor dem Tausch:** `scripts/deploy-server.sh` überträgt die neue Version nach `<app>.neu`, baut dort das Abbild `<app>:neu` und startet es als `<app>-probe`. Die Probe läuft mit denselben Sicherheitsoptionen wie der echte Container, aber mit einem eigenen, leeren Volume, ohne Proxy-Netz und ohne Labels. `deploy/smoke.sh` prüft sie von innen: `/api/health`, die Seite und eine Skriptdatei mit dem richtigen Inhaltstyp. Erst bei grüner Probe wird getauscht; bei roter läuft die alte Version weiter.
  - **Nach dem Tausch** prüft `deploy/smoke.sh` den echten Container, dann folgt der Test von außen. Scheitert einer davon, nennt das Skript den Befehl zum Zurücktauschen und endet mit Exit-Code 1.
  - **Prüfteil `container` in `pnpm verify`** nur, wenn `docker info` antwortet: `scripts/container-check.sh` baut und startet den Container lokal wie die Probe. Ohne Docker zeigt der Prüflauf `skip  container (kein Docker)`, das zählt nicht als Fehler; im Bericht steht dann „Container ungeprüft“.
  - **Shell-Tests im Prüflauf:** `guard-git.test.sh`, `session-land.test.sh` und `deploy/smoke.test.sh` laufen als Teil `shell tests`.
  - Kein neues Paket. Ein Container-Werkzeug auf dem Mac bleibt dem Nutzer freigestellt (Colima, MIT; Podman, Apache-2.0). (Nutzer, 19.11.2026) Auf dem Entwicklungsrechner läuft inzwischen Colima, der Teil `container` läuft dort also mit.
- **Verworfen:**
  - Zweiter Container hinter dem Proxy mit Umschalten (blau/grün): braucht Labels und Proxy-Regeln je Farbe, zu viel für eine Installation mit einem Haushalt.
  - Docker zur Pflicht für `pnpm verify`: würde Sitzungen ohne Docker blockieren, auch in Schritten, die `deploy/**` gar nicht berühren.
  - Automatisches Zurückschalten: Ein halb gestarteter Container mit gemeinsamem Volume ist schwer sicher zurückzunehmen; ein Mensch entscheidet besser.
- **Folgen:** Der Deploy dauert etwas länger (Bau und Start der Probe); der zweite Bau kommt aus dem Cache. Scheitert Schritt 6 oder 7, bleibt das Zurückschalten Handarbeit. Die Namen in `container-check.sh` tragen den Port des Arbeitsordners, damit parallele Sitzungen sich nicht stören. Braucht der Server später Pflichtvariablen (Datenschlüssel, ADR-007), muss `container-check.sh` erfundene Werte mitgeben.
