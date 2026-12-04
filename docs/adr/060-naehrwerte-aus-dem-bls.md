# ADR-060 · Nährwerte aus dem Bundeslebensmittelschlüssel (BLS)

**Stand:** 02.12.2026 · **Status:** angenommen · **Schritt:** M11

- **Anlass:** (Nutzer, P40) Smutje soll zu geplanten Mahlzeiten Nährwerte zeigen (M13, M14). Dafür braucht es geprüfte Werte je 100 g für die Lebensmittel des Katalogs, ohne Dienst im Netz zur Laufzeit.
- **Quelle und Lizenz:**
  - Bundeslebensmittelschlüssel (BLS), Version 4.0 (Ausgabe 2025, Datei `BLS_4_0_2025_DE`), Herausgeber Max Rubner-Institut (MRI), Karlsruhe.
  - Seit Version 4.0 Open Data unter **CC BY 4.0** (Creative Commons Namensnennung 4.0 International). Die Seite des MRI zum BLS sagt: „Der BLS steht als Open Data zur Verfügung und ist seit Version 4.0 für alle frei zugänglich.“ Der Nutzer hat den Wortlaut am 02.12.2026 von der Seite des MRI übernommen (`https://www.mri.bund.de/de/institute/ernaehrungsverhalten/forschungsbereiche/bundeslebensmittelschluessel-bls/`) und für diesen Schritt geprüft: „Bei Verwendung ist das Max Rubner-Institut als Herausgeber zu nennen.“
  - CC BY 4.0 erlaubt das Weitergeben und Verändern, auch in einem öffentlichen AGPL-Repository, wenn der Urheber genannt, die Lizenz verlinkt und eine Änderung kenntlich gemacht wird.
  - **Quellenangabe (wörtlich, Vorgabe des MRI):** „Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 — Deutsche Nährstoffdatenbank. Karlsruhe. DOI: 10.25826/Data20251217-134202-0“
  - **Änderungshinweis:** Aus dem BLS sind acht Werte je 100 g für einzelne Einträge ausgewählt und umgerechnet (Salz aus Natrium, Zucker, Rundung auf eine Nachkommastelle). Der Hinweis steht im Kopf von `values.ts` und im Handbuch (M13).
- **Entscheidung:**
  1. **Acht Werte je 100 g**, nicht mehr (Typ `NutrientsPer100g`, `src/domain/foods/nutrients/types.ts`): Energie (kcal), Eiweiß, Fett, gesättigte Fettsäuren, Kohlenhydrate, Zucker, Ballaststoffe, Salz.
  2. **Spalten der BLS-Datei** (Kopfzeile der Tabelle, Stand 4.0):

     | Wert | Spalte | Einheit |
     | --- | --- | --- |
     | Kennung | `BLS Code` | – |
     | Name | `Lebensmittelbezeichnung` | – |
     | `kcal` | `ENERCC Energie (Kilokalorien) [kcal/100g]` | kcal |
     | `protein` | `PROT625 Protein (Nx6,25) [g/100g]` | g |
     | `fat` | `FAT Fett [g/100g]` | g |
     | `satFat` | `FASAT Fettsäuren, gesättigt, gesamt [g/100g]` | g |
     | `carbs` | `CHO Kohlenhydrate, verfügbar [g/100g]` | g |
     | `sugar` | `SUGAR Zucker (Mono- und Disaccharide), gesamt [g/100g]` | g |
     | `fiber` | `FIBT Ballaststoffe, gesamt [g/100g]` | g |
     | `salt` | `NA Natrium [mg/100g]` × 2,5 ÷ 1000 | g |

     Das Skript sucht die Spalten über den Anfang der Überschrift (`ENERCC `, `PROT625 `, …), nicht über die Stelle; fehlt eine, bricht es ab.
  3. **Sonderwerte der Datei:** `TR` (Spuren), `<LOD`, `<LOQ` und `<LOD or <LOQ` (unter der Nachweisgrenze) zählen als 0. `-` (nicht bestimmt) und alles andere Nichtzahlen-Artige führen zum Abbruch mit Code und Spalte in der Meldung; dann wird ein anderer BLS-Code zugeordnet oder das Lebensmittel bleibt ohne Wert.
  4. **Rundung:** eine Nachkommastelle, Salz = Natrium (mg) × 2,5 ÷ 1000 dann gerundet.
  5. **Zuordnung:** je Lebensmittel des Katalogs höchstens ein BLS-Code, in `src/domain/foods/nutrients/bls-codes-1.ts` (M11: `basis-*`, `snacks`) und `bls-codes-2.ts` (M12: die übrigen Teile). Rohe, unverarbeitete Form, wenn der Name nichts anderes sagt. Haushaltsartikel nie, ohne guten Treffer weglassen.
  6. **Ablage:** `src/domain/foods/nutrients/values.ts` wird vom Skript `scripts/bls-nutrients.ts` erzeugt (nie von Hand) und eingecheckt. Die Werte liegen nicht am Lebensmittel und nicht in der Datenbank. `nutrientsOf(food)` liefert sie; Haushaltsartikel und eigene Lebensmittel des Haushalts haben keine.
  7. **Die Datei selbst** (xlsx, csv) kommt nie ins Repository; sie liegt in `privat/p40/bls/`. Das Skript liest eine CSV (UTF-8), keine neue Abhängigkeit für Excel.
- **Verworfen:** Werte am Lebensmittel speichern (Katalog wird groß, Haushalt könnte sie ändern); ganzer BLS im Repository (Größe, Pflege); Abruf zur Laufzeit (kein Netz, ADR-006); Open Food Facts für Rohware (uneinheitlich).
- **Folgen:**
  - Die Quellenangabe muss überall stehen, wo Werte erscheinen (M13: Fußzeile der Nährwerte).
  - Eine neue BLS-Version erzeugt `values.ts` neu; Codes können sich ändern, das Skript bricht dann bei fehlenden ab.
  - Mehrfach verwendete Codes sind erlaubt (z. B. mehrere Namen für dieselbe Rohware).
