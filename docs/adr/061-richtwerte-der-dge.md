# ADR-061 · Richtwerte der DGE in der Wochenbilanz

**Stand:** 03.12.2026 · **Status:** angenommen · **Schritt:** M14

- **Anlass:** (Nutzer, P40) Neben den Nährwerten der geplanten Woche (M13) soll der Richtwert der DGE stehen, ohne Urteil.
- **Quelle:** Deutsche Gesellschaft für Ernährung (DGE), Referenzwerte für die Nährstoffzufuhr, Referenzwerte-Tool, Export des Nutzers vom 02.12.2026; nur eine kleine Tabelle als Auszug (Energie nach Altersgruppe, Geschlecht und PAL 1,4 · 1,6 · 1,8; Natrium, Ballaststoffe, Fett, Kohlenhydrate, gesättigte Fettsäuren) in `src/domain/nutrition/dge.ts`, mit Quellenangabe im Kopf. Die Datei des Nutzers kommt nie ins Repository.
- **Entscheidung:**
  1. `referenceFor(person, today)` ist rein; das Datum ist ein Parameter. Alter aus dem Geburtsjahr am Geburtstag; ohne Jahr gilt 25 bis unter 51 Jahre, ohne Geschlecht der Mittelwert beider Werte, auf 10 kcal gerundet, ohne Bewegung `low` (PAL 1,4). Fehlt PAL 1,8 (1 bis unter 4 Jahre), gilt PAL 1,6. Fett: die Obergrenze des Bereichs.
  2. `weekNutrition` (rein) gibt den Durchschnitt je Person und Tag aus den geplanten Gerichten mit Rezept (Summe je Eintrag, geteilt durch `persons`, geteilt durch die Tage mit mindestens einem Gericht) und den Mittelwert der Referenzen aller Personen des Haushalts. Ohne Personen gilt die Standardperson.
  3. Salz-Richtwert = Natrium × 2,5 ÷ 1000. **Eiweiß und Zucker ohne Richtwert:** die DGE nennt Eiweiß je kg Körpergewicht (Gewicht wird nicht erfasst) und Zucker nur als freien Zucker (der BLS liefert Gesamtzucker).
  4. Anzeige nur bei eingeschalteter Gesundheit (`settings.health.on`), ohne Farben, mit dem Hinweis „Nur geplante Mahlzeiten“. Kein Einfluss auf Vorschläge und auf die Regeln aus M8.
  5. Geschlecht und Bewegung liegen verschlüsselt an der Person und gehen nie hinaus (ADR-007). Die Weboberfläche liest die Personen für die Zeile nur online (`/api/people`); ohne Netz gilt die Standardperson.
- **Verworfen:** Ampelfarben und Bewertung (Nutzerwunsch: kein Urteil); Richtwerte für Vitamine und Mineralstoffe (nicht gefordert); Personen in die Offline-Kopie des Plans aufnehmen (würde Geschlecht und Alter auf dem Gerät und im Vertrag verbreiten).
- **Folgen:** Eine neue Ausgabe der DGE-Werte ändert nur `dge.ts` und den Test. Ohne Netz kann der Richtwert vom Haushalt abweichen.
