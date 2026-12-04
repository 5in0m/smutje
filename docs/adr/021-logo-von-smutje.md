# ADR-021 · Logo von Smutje

**Stand:** 20.11.2026 · **Status:** angenommen · **Schritt:** O2

- **Anlass:** (Nutzer, P10) Das Logo des Nutzers soll das Symbol der App werden, auf dem Home-Bildschirm und im Browser-Tab, und auf der Anmeldeseite und auf „Heute“ erscheinen.
- **Entscheidung:**
  - **Herkunft:** Das Logo hat der Nutzer gestellt (Smutje mit Mütze und Kochlöffel vor einem Leuchtturm, Marineblau und Salbeigrün auf cremefarbenem Grund). Es liegt unverändert als `assets/logo/smutje-logo.jpg` (516 × 516 px).
  - **Lizenz:** Das Logo ist von der Lizenz des Codes (AGPL-3.0) ausgenommen. Wer Smutje selbst betreibt, darf es unverändert für seine Installation verwenden; für alles andere gilt: vorher fragen. Der Wortlaut steht in `assets/logo/LIZENZ.md`.
  - **Bilder aus einer Vorlage:** `scripts/make-icons.ts` rendert mit dem Chromium von Playwright (keine neue Abhängigkeit) aus der Vorlage die Symbole 180 (Home-Bildschirm des iPhone), 192, 512, 512 „maskable“ (Logo auf 80 % mit 10 % Rand auf `#F7F5F0`), 32 (Browser-Tab) und `logo-320.png` für die Oberfläche. Das Skript läuft nur von Hand; die PNG-Dateien liegen in `public/` und sind eingecheckt. Nichts wird nachgezeichnet.
  - **Farben der App bleiben vorerst:** Marineblau und Tomatenrot. Ob Salbeigrün als Akzent dazukommt, prüft P6b.
- **Verworfen:**
  - Das Logo nachzeichnen oder als SVG neu bauen: Es wäre nicht mehr das Logo des Nutzers.
  - Die Bilder bei jedem Build erzeugen: Der Build bräuchte dann einen Browser, und die Bilder änderten sich ohne Anlass.
- **Folgen:**
  - Jeder, der Smutje selbst betreibt, bekommt das Logo mit der App ausgeliefert. Wer es ersetzen will, ersetzt die Dateien in `public/`.
  - Das Logo gehört zu `public/` und damit in den Cache des Service Workers (ADR-017).
