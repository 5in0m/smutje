# ADR-034 · Selbst betreiben: Bau aus dem Quellcode, Image später

**Stand:** 22.11.2026 · **Status:** angenommen · **Schritt:** R1 · ergänzt ADR-006

- **Anlass:** (Nutzer, P6b) ADR-006 verspricht, dass andere Haushalte Smutje selbst betreiben können, ließ aber offen, wie sie es bekommen. Das eigene Deploy (ADR-015) baut auf dem Entwicklungsrechner und schiebt nur `dist/` und `dist-server/` auf den Server; für andere taugt das nicht.
- **Entscheidung:**
  - (Nutzer) **Erst aus dem Quellcode bauen, ein veröffentlichtes Image kommt später** (R2), sobald das Repository öffentlich ist.
  - **Eigener Dockerfile** `deploy/Dockerfile.selbst`, mehrstufig: Die Stufe `build` installiert pnpm in exakter Version mit `npm install -g` (Node ab 25 bringt kein Corepack mehr mit), dann die Abhängigkeiten aus dem Lockfile ohne Bauskripte, und baut. Die Laufzeit-Stufe gleicht `deploy/Dockerfile`: dasselbe Node-Image, nur `dist/` und `dist-server/`, Benutzer `node`.
  - **Compose ohne Reverse Proxy** `deploy/compose.selbst.yml`: Port 8080, schreibgeschützt, `tmpfs /tmp`, `no-new-privileges`, alle Capabilities weg, ein benanntes Volume, Gesundheitsprüfung wie im eigenen Deploy. Fester Projektname `smutje`, damit Container und Volume nicht vom Ordnernamen abhängen. Die `.env` liegt im Quellcode-Ordner und ist Pflicht (`env_file` mit `required: true`, Pfad relativ zur Compose-Datei, also `../.env`).
  - Von außen nur über `https` mit eigenem Reverse Proxy oder Tunnel; die Anleitung gibt dazu nur den Hinweis.
  - Anleitung in `docs/SELBST-BETREIBEN.md`; ein Shell-Test (`deploy/selbst.test.sh`) im Prüflauf prüft Härtung, Platzhalter, Node-Version und pnpm-Version und lässt Compose die Datei lesen, wenn Docker da ist.
  - `.dockerignore` im Wurzelordner hält Abhängigkeiten, Daten, Build-Ausgaben, `privat/`, `deploy*.md`, `.env`, `.git` und `.claude` aus dem Bau-Kontext. Das eigene Deploy baut aus einem Staging-Ordner und liest sie nicht.
- **Verworfen:**
  - **Ein Dockerfile für beides:** Der Bau auf dem eigenen Server bräuchte dann `pnpm install` und Netz zur Registry; die Probe aus ADR-015 würde langsamer und hinge von mehr ab.
  - **Gleich ein veröffentlichtes Image:** Das Repository ist noch nicht öffentlich (R2).
  - **Reverse Proxy mitliefern:** Jeder Haushalt hat schon einen oder braucht einen anderen (Router, NAS, Tunnel); ein mitgelieferter wäre selten der richtige.
- **Folgen:** Der erste Bau braucht Netz zur npm-Registry und ein paar Minuten. Die Node-Version steht an drei Stellen (`deploy/Dockerfile`, zweimal `deploy/Dockerfile.selbst`); der Shell-Test hält sie gleich. Wer pnpm im Projekt erneuert, ändert die Version in `deploy/Dockerfile.selbst` mit.
