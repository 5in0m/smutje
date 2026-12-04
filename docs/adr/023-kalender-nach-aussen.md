# ADR-023 · Kalender nach außen: Kennung, Umfang, Abo-Link, .ics

**Stand:** 02.12.2026 · **Status:** angenommen · **Schritt:** T2 (abgestimmt in P13)

- **Anlass:** (Nutzer, P12) Gerichte und Einkaufstermine sollen im eigenen Kalender erscheinen, auf Wunsch mit Zutaten, Einkaufsliste und einer Erinnerung zum Kochbeginn. Was den Server verlässt, wählt der Haushalt. Später kommen Sondertermine (T3), der Import (T5) und der Zwei-Wege-Abgleich mit Google und CalDAV (T6, T7) dazu; sie bauen auf denselben Kennungen auf.
- **Entscheidung:**
  1. **Kennung jedes Termins:** `UID:<key>@smutje` mit dem Schlüssel aus `CalendarItem.key` (`meal-<id>`, `trip-<id>-<datum>`, ab T3 `occasion-…`, `birthday-…`, `holiday-…`). Dazu `X-SMUTJE-KIND` und `X-SMUTJE-ID`; bei Google (T6) `extendedProperties.private = { smutjeKey }`. So erkennt jeder spätere Abgleich seine Termine wieder, ohne etwas im sichtbaren Text zu brauchen. Im Notizfeld steht als letzte Zeile nur „Aus Smutje“.
  2. **Eigener Kalender „Smutje“:** Das Abo heißt `X-WR-CALNAME:Smutje`; Google und CalDAV schreiben später nur in einen eigenen Kalender dieses Namens, nie in den Hauptkalender.
  3. **Umfang** (`CalendarOptions` in `src/domain/calendar/options.ts`): Kategorien (`meals`, `shopping`, ab T3 `occasions`), `details` (`title` · `ingredients` · `shopping`) und `cookAlarm`. Die Zutaten sind für die geplanten Personen skaliert wie auf dem Einkaufszettel (ungerundet, `formatIngredientLine`); beim Einkaufstermin stehen mit `shopping` die Zeilen des aktuellen Zettels im Status `planned`, nur Menge, Einheit und Name.
  4. **Was nie hinausgeht:** Namen von Personen und Konten, `personIds`, Zahl der Gäste, Vorlieben, Unverträglichkeiten, Wertungen, Preise, Produkte (auch nicht ihr Name auf dem Zettel), Läden, Kochnotizen, Fotos. `toIcsEvents` bekommt diese Daten gar nicht erst; ein Test sucht sie im fertigen Text.
  5. **Zeit:** Uhrzeiten in Smutje sind Ortszeit des Haushalts (`settings.timeZone`, Vorgabe `Europe/Berlin`, geprüft mit `Intl.supportedValuesOf('timeZone')` und `UTC`). Nach außen gehen sie als UTC (`20261224T170000Z`), umgerechnet mit `zonedToUtc` ohne Bibliothek; eine Uhrzeit in der Lücke der Sommerzeit zählt als nach der Umstellung, die doppelte Stunde im Herbst als die spätere (Winterzeit). Ganztägige Termine gehen als `VALUE=DATE` mit dem Folgetag als Ende. „Heute“ rechnet der Server mit `todayIn(timeZone)`.
  6. **Zeitraum:** Das Abo zeigt `heute − 28` bis `heute + 56` Tage (`CALENDAR_WINDOW`; Sondertermine ab T3 bis `+ 365`). Die Datei höchstens 366 Tage auf einmal (`400 { error: 'range' }`).
  7. **Abo-Link mit Schlüssel in der Adresse:** Kalender-Apps senden weder Header noch Cookies. Die Vorlage `calendar-feed` (Recht `calendar:read`, ADR-032) trägt ihre `CalendarOptions` (Spalte `options` in `api_keys`); andere Vorlagen lehnen `options` ab. Nur eine Route mit `keyInQuery: true` (`GET /api/calendar/feed.ics`) liest `?key=`; dort zählt weder ein Header (401) noch ein Cookie. Sonst gilt alles wie beim Bearer-Schlüssel: Fehlversuche und Sperre, `last_used_at`, Recht aus der Vorlage. Der Schlüssel darf nur lesen, zeigt nur den gewählten Umfang und ist einzeln widerrufbar. Der Server schreibt die Adresse nie ins Protokoll; wer später ein Protokoll je Anfrage einführt, kürzt `key=` auf `smk_` und 4 Zeichen.
  8. **Kochbeginn als `VALARM`** am Termin (`TRIGGER:-PT<n>M`, `DESCRIPTION:Kochen beginnen`), mit `n` = Zeit des Rezepts, sonst `unknownRecipeMinutes`; nur mit Rezept und Uhrzeit.
  9. **.ics-Datei** (`GET /api/calendar/export.ics`, nur mit Sitzung): Zeitraum mit Auswahl oder ein einzelner Termin (`?item=<key>`). Was so heruntergeladen wird, ändert sich danach nicht mehr mit dem Plan.
  10. **Import** einer `.ics`-Datei oder eines fremden Abos kommt nur als Sondertermin herein (Regeln in T5), nie als Plan-Eintrag. Den Zwei-Wege-Abgleich regelt ADR-040.
- **Verworfen:**
  - **Schlagworte im Notizfeld** als Kennung: Der Nutzer kann sie in der Kalender-App löschen oder ändern; `UID` und `X-SMUTJE-*` bleiben.
  - **Wiederholungsregeln (`RRULE`) beim Schreiben:** Einkauf und später Geburtstage werden je Termin ausgeschrieben. So stimmen ausgelassene Tage überall, und jeder Termin hat seine eigene Kennung.
  - **Bibliothek für iCal:** Smutje schreibt nur einen kleinen Teil des Formats (Rahmen, `VEVENT`, `VALARM`, Text und Falten nach RFC 5545); eine Abhängigkeit lohnt nicht.
  - **Schlüssel im Header für das Abo:** Kalender-Apps können ihn nicht setzen.
- **Folgen:**
  - Die Adresse des Abos steht in Protokollen fremder Kalenderdienste. Wer sie kennt, liest den gewählten Umfang, bis der Schlüssel widerrufen ist.
  - Google ruft ein Abo nur alle paar Stunden ab und nur von einer öffentlichen Adresse; für sofortige Änderungen kommt T6.
  - Neue Felder: `settings.timeZone` (mit Vorgabe), `ApiKeyView.options` (optional). Eine ältere App im Cache meldet beim Abgleich einmal „Jetzt laden“ (Falle P5).
