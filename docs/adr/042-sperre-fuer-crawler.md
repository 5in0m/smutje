# ADR-042 · Sperre für Suchmaschinen und KI-Crawler

**Stand:** 23.11.2026 · **Status:** angenommen · **Schritt:** H5 · ergänzt ADR-006

- **Anlass:** (Nutzer, P20) Smutje ist ein privater Haushalt und soll von Suchmaschinen und KI-Crawlern weder erfasst noch gelesen werden; die Anmeldeseite soll im Tab-Titel nicht verraten, was dahintersteckt.
- **Entscheidung:**
  - `public/robots.txt` sperrt alles (`Disallow: /`) für `*` und für 15 bekannte KI-Crawler; `public/agents.txt` ist inhaltsgleich (kein anerkannter Standard, nur eine Höflichkeit gegenüber Werkzeugen, die danach suchen). Beide kommen ohne Anmeldung.
  - `<meta name="robots">` und der Header `X-Robots-Tag` tragen `noindex, nofollow, noarchive, noimageindex, noai, noimageai`; `noai` und `noimageai` sind keine Standardwerte, sondern werden nur von einzelnen Diensten gelesen.
  - Der Tab-Titel ist neutral („Anmelden“) in den Ansichten `loading`, `setup` und `login`, danach „Smutje“ (`src/ui/title.ts`). Das Logo bleibt.
  - Die Sperre ist **immer** an und nicht abschaltbar. Es steht nichts Serverspezifisches darin, ADR-006 bleibt gewahrt.
- **Verworfen:**
  - **Schalter zum Abschalten:** Ein privater Haushalt braucht keine Auffindbarkeit; ein Schalter wäre nur eine Fehlerquelle.
  - **Antwort 404 für alle Adressen ohne Anmeldung:** größerer Umbau, hier nicht nötig.
- **Folgen:** Die Header-Zeile ändert sich auf jeder Antwort. Die Namen der Crawler sind der Stand vom 23.11.2026 und veralten; Ergänzungen sind eine eigene Änderung.
- **Grenzen:** Die Sperre ist eine Bitte, die sich seriöse Dienste halten; Crawler, die `robots.txt` ignorieren, hält nur die Anmeldung auf. Den Namen in den Zertifikats-Protokollen von Let's Encrypt und im öffentlichen DNS verbirgt sie nicht (das ginge nur mit Wildcard-Zertifikat und Wildcard-DNS-Eintrag, ein eigener Schritt).
