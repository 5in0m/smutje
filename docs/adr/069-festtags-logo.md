# ADR-069 · Festtags-Logo auf „Heute“

**Stand:** 07.12.2026 · **Status:** angenommen · **Schritt:** Y1 (Advent), Y2 (weitere Motive)

- **Anlass:** (Nutzer, P50) Auf der Website trägt Smutje an besonderen Tagen etwas Besonderes, in der App aber nur auf „Heute“ und nie. Gewünscht ist: zum Advent Smutje mit Nikolausmütze, später weitere Anlässe.
- **Entscheidung:**
  1. An festen Tagen des Jahres zeigt „Heute“ statt des Logos ein Festtags-Bild. Nur dort; Anmeldung, Einrichtung und das App-Symbol bleiben unverändert.
  2. Maßgeblich ist das Datum des Geräts (`today()`). Die Auswahl ist eine reine Funktion (`src/ui/occasion-logo.ts`); das Datum kommt als Text hinein.
  3. Die Bilder liegen mit der App in `public/anlass/` und gehen mit dem Service Worker beim Update aufs Gerät. Kein Hochladen, keine Daten auf dem Server, nichts in der Datenbank.
  4. Termine als `MM-DD`, beide Tage eingeschlossen. Ein einzelner Tag gewinnt vor einem Zeitraum, sonst gewinnt der erste in der Liste. Kein Zeitraum über Neujahr.
  5. Die Lizenz der Festtagsbilder ist die des Logos (`assets/logo/LIZENZ.md`), nicht die AGPL.
- **Verworfen:** Bilder hochladen und per Abgleich verteilen (Upload, Prüfung, Speicher, Oberfläche, mehrere Schritte); das App-Symbol auf dem Home-Bildschirm tauschen (iOS übernimmt ein neues Symbol erst bei neuer Installation); ein Schalter zum Abschalten.
- **Folgen:**
  - Jedes Motiv liegt auf jedem Gerät (rund 100 KB je Bild im Zwischenspeicher des Service Workers).
  - Neues Motiv = Zeile in `OCCASIONS`, Text in `de.brand.occasions`, Vorlage in `assets/logo/anlass/`, `node scripts/make-occasion-logos.ts`, Update.
