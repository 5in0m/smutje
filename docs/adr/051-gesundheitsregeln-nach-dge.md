# ADR-051 · Gesundheitsregeln nach DGE

**Stand:** 25.11.2026 · **Status:** angenommen · **Schritt:** M8 (Gruppen am Lebensmittel aus M7 gehören dazu; ergänzt ADR-018)

- **Anlass:** Vorschläge und „Planen lassen“ achteten nur auf Vorrat, Saison, Wertungen und Abstand. Eine Woche mit drei Fleischgerichten und ohne Fisch oder Hülsenfrüchte fiel nicht auf (Nutzer, P30).
- **Quellen** (Stand der Auswertung in P30, 25.11.2026):
  - DGE-Ernährungskreis 2024 und Infoblatt 2024: Fleisch und Wurst höchstens 300 g je Woche (1–2 Portionen Fleisch), Fisch 1–2 Portionen, Hülsenfrüchte mindestens 1 Portion je Woche, mindestens 1/3 Vollkorn, „mehr als ¾ pflanzlich“, „wichtig ist die Wochenbilanz“. Gilt für gesunde Erwachsene von 18 bis 65 Jahren.
  - DGE „Entwicklung von Speiseplänen für die neuen DGE-Empfehlungen“ (09/2024), Tabellen 3 und 4.
  - BZfE-Ernährungspyramide mit FAQ: Hülsenfrüchte, Fleisch, Fisch, Ei und Wurst teilen sich 7 Portionen je Woche.
  - WHO „Healthy diet“ (26.01.2026): mindestens 400 g Obst und Gemüse am Tag.
- **Entscheidung:** (Nutzer, P30)
  1. **Gruppen am Lebensmittel** nach DGE (`FOOD_GROUPS`, M7). Die Vorgaben des Katalogs stehen in einer eigenen Zuordnung (`FOOD_GROUP_DEFAULTS`), nicht im Katalog, weil eine geänderte Vorgabe die Datenbank sonst nicht erreicht. Fehlt beides, leitet `foodGroupOf` die Gruppe aus Abteilung und Ernährungsart ab.
  2. **Gezählt werden Gerichte**, nicht Gramm: je Woche Fleisch (mit Wurst) höchstens 2, Fisch 1 bis 2, Hülsenfrüchte mindestens 1. Eine Zutat macht ein Gericht dazu, wenn sie je Person mindestens 30 g wiegt; lässt sich ihre Menge nicht in Gramm umrechnen oder hat das Rezept eine feste Menge, zählt sie immer. So macht eine Sardelle in der Soße kein Fischgericht.
  3. **Woche des Plans:** Sie beginnt am Wochentag aus den Einstellungen und enthält den Tag des Platzes. Reste und Einträge ohne Rezept zählen nicht.
  4. **Punkte statt Sperre:** über der Grenze −40 (`tooMuch`), ein Gericht, das der Woche noch fehlt, +25 (`missing`), Anteil Gemüse, Obst und Hülsenfrüchte an den Hauptzutaten bis +15 (`vegShare`), Vollkorn +10 (`wholegrain`). Findet Smutje nichts Besseres, plant er trotzdem.
  5. **Vorgabe an**, mit diesen Werten; unter Einstellungen › Haushalt ändert `admin` die Zahlen oder schaltet die Regeln ab. Der Wochenplan zeigt die Zeile „Wochenbilanz“, berechnet auf dem Gerät, also auch ohne Netz.
  6. **Gültigkeit:** Handbuch und Einstellung sagen, dass die Werte für gesunde Erwachsene von 18 bis 65 Jahren gelten.
- **Nicht verwendet:** Nährstoff-Referenzwerte der DGE (Smutje kennt keine Nährwerte je Lebensmittel; P31). Eier (meist versteckt in Teig und Soßen), Milch und Nüsse (keine Hauptmahlzeiten) als Regel.
- **Verworfen:** Gramm je Person und Woche (Stückangaben wie „1 Zwiebel“ lassen sich nicht umrechnen). Sperre über der Grenze (ein leerer Platz ist schlechter als ein drittes Fleischgericht).
- **Folgen:** Neue Felder `settings.health` und vier Gewichte, je mit Vorgabe, damit gespeicherte Einstellungen gültig bleiben; neue Gründe in Vorschlägen. Umplanen (M5) und Vorschläge von außen (Z2) bewerten ohne Gesundheitsregeln. Gruppen und Wochenbilanz gehen weder an die eigene KI (ADR-039) noch an MCP (ADR-036). Nährwerte, Salz, Zucker und Werte je Alter und Geschlecht plant P31.
