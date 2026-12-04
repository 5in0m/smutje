# ADR-024 · Sondertermine und Anlässe

**Stand:** 02.12.2026 · **Status:** angenommen · **Schritt:** T3 (abgestimmt in P13)

- **Anlass:** (Nutzer, P12) Smutje soll die besonderen Tage des Haushalts kennen: Geburtstage, eigene Feiern und Mitbringpartys, Feiertage, Advent, Weihnachten und Ostern. Sie stehen im Kalender und auf Wunsch im Abo; später schlägt Smutje dazu passende Gerichte vor (T4) und liest fremde Kalender als Sondertermine ein (T5).
- **Entscheidung:**
  1. **Geburtstag an der Person:** `personSchema.birthday = { month, day, year? }` (`birthdaySchema`, Befund `birthday` für einen Tag, den es im Monat nicht gibt; der 29.02. ist erlaubt). Gesetzt mit `person.set-birthday` (jedes Konto, rückgängig). Im Kalender heißt er `Geburtstag <Name>`, mit Jahr `Geburtstag <Name> (<Alter>)`, Schlüssel `birthday-<personId>-<jahr>`, nur lesbar; geändert wird an der Person. In Jahren ohne 29.02. steht er am 28.02.
  2. **Eigene Sondertermine als Art `occasion`** (verschlüsselt, ADR-007; Bereich `plan` auf dem Gerät): Titel, Art, Tag, „Bis“, Uhrzeit, Dauer, Wiederholung (`once`, `yearly`, `weekly`), Gäste, Notiz; höchstens 500. Commands `occasion.create`, `occasion.update`, `occasion.delete`, alle rückgängig; Befunde `occasion-end` und `unknown-type`. Schlüssel `occasion-<id>-<datum>`.
  3. **Feiertage werden berechnet** (`src/domain/calendar/holidays.ts`, rein, Jahr und Bundesland als Parameter): Ostern nach der Gaußschen Osterformel, davon abgeleitet Karfreitag, Ostermontag (Ostern geht bis O+1), Christi Himmelfahrt, Pfingstmontag, Fronleichnam; der Buß- und Bettag als Mittwoch vor dem 23.11.; der 1. Advent als vierter Sonntag vor dem 25.12. Bundesweit acht gesetzliche Feiertage, dazu ohne gesetzlichen Feiertag Advent (1. Advent bis 24.12.) und Silvester. Je Bundesland (`settings.region`, fehlt: nur bundesweit) **nur landesweite** Feiertage. Schlüssel `holiday-<code>-<jahr>`, nur lesbar.
  4. **Anlassarten als Einstellung** (`settings.occasionTypes`, höchstens 30, Startwerte in `src/domain/model/occasion-types.ts`): je Art Name, Schlagworte passender Rezepte, Vorlauf in Tagen, Wörter im Titel fremder Termine. `geburtstag`, `feiertag` und `eigener` lassen sich ändern, aber nicht entfernen (Befund `type-required`); ein Termin, dessen Art fehlt, gilt als `eigener`.
  5. **Fenster eines Anlasses:** `[Beginn − Vorlauf, Ende]`; `nearOccasions` liefert für einen Tag alle Sondertermine, deren Fenster ihn enthält, mit den Tagen bis zum Beginn (0, wenn begonnen). T4 nutzt es für Vorschläge.
  6. **Nach außen** (Abo, `.ics`; Kategorie `occasions`): ein Geburtstag heißt nur „Geburtstag“, ohne Namen und Alter; Schlüssel und `X-SMUTJE-ID` tragen statt der Kennung der Person einen kurzen Hash (FNV-1a, 8 Hexziffern), damit auch die `personId` nicht hinausgeht (P13: „nie `personIds`“). Eigene Sondertermine gehen mit Titel, Tag, Uhrzeit und Dauer hinaus, nie mit Gästen oder Notiz. Das Abo zeigt Sondertermine bis `heute + 365` Tage, alles andere im üblichen Fenster.
  7. **Auf dem Gerät:** Der Schnappschuss `plan` trägt `occasions` und `birthdays` (Name, Kennung und Geburtstag der Personen mit Geburtstag; Namen sind auf dem eigenen Gerät erlaubt wie im Bereich `shopping`). Feiertage rechnet das Gerät selbst.
  8. **Abonnierter Kalender** (fremde Termine als Sondertermine, nur lesen, täglich): T5.
- **Verworfen:**
  - **Feiertage aus dem Netz** (ein Feiertagsdienst): Abhängigkeit von einem fremden Dienst und ein Netzaufruf zur Laufzeit für etwas, das sich rechnen lässt.
  - **Geburtstag als eigener Sondertermin:** zwei Stellen zum Pflegen, und der Name stünde doppelt in der Datenbank.
  - **Feiertage nur in Teilen eines Landes** (Mariä Himmelfahrt in Teilen Bayerns, Fronleichnam in Teilen Sachsens und Thüringens, Augsburger Friedensfest): bräuchten Gemeinde oder Postleitzahl; fehlen bewusst.
  - **Die `personId` im Schlüssel nach außen:** Sie ist zwar kein Name, steht aber auf der Liste dessen, was nie hinausgeht.
- **Folgen:**
  - Neue Felder: `person.birthday`, `settings.region`, `settings.occasionTypes` (mit Vorgabe), im Schnappschuss `plan` `occasions` und `birthdays`. Eine ältere App im Cache meldet beim Abgleich einmal „Jetzt laden“ (Falle P5).
  - Wer einen Geburtstag ändert, ändert ein Dokument der Art `person`; das zählt nicht als Neuigkeit im Bereich `plan`. Der Geburtstag erscheint auf dem Gerät mit dem nächsten Abgleich des Plans.
  - Nach dem Speichern der Haushalts-Einstellungen zeigt auch der Bereich `plan` eine Neuigkeit, weil Bundesland und Anlässe dort gebraucht werden.
