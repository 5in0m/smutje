# ADR-048 · Packungseinheit und Inhalt

**Stand:** 25.11.2026 · **Status:** angenommen · **Schritt:** K2

- **Anlass:** Ein Produkt kannte nur seinen Inhalt (`pack = { amount, unit }`, K1, ADR-012), in der Oberfläche „Packungsgröße“; überall stand „Packung“. Wein kauft man als Flasche, Chips als Tüte. Ein neu gescanntes Produkt hat keinen Inhalt, sein Vorrat bekam keine Menge, und Kochen, Vorschläge und Einkaufsliste rechneten nicht damit. Preise gab es nur je Packung (P27).
- **Entscheidung:** (Nutzer, P27)
  1. **Vorrat bleibt eine Zahl:** Ein Vorratseintrag speichert die Gesamtmenge in der Einheit des Inhalts. Packungen und „offen“ werden berechnet (`stockView`), nie gespeichert: „2 Flaschen à 750 ml“, „1 Flasche + 300 ml offen“.
  2. **Produkt ohne Inhalt:** Sein Vorrat zählt in Packungen (`amount` = Zahl, `unit` = `countUnitOf(packUnit)`); für die Planung heißt das nur „vorhanden“. Bekommt das Produkt einen Inhalt, rechnet **derselbe** Befehl (`product.update`, `product.apply-lookup`) dessen Zähl-Einträge um (`3 flasche` → `2250 ml`), mit Versionen je Dokument und Rückgängig. Reste (V9) bleiben, wie sie sind.
  3. **Scannen eines unbekannten Codes** fragt „Packung“ und „Inhalt (optional)“ (K4). Open Food Facts bleibt nur per Knopf (ADR-027). Produkte ohne Inhalt stehen unter „Inhalt fehlt“ (K4).
  4. **Reihenfolge** `F12 → K2 → K3 → K4 → T1`, nichts parallel.
  5. **Verbrauch:** „1 Flasche“ (eine Packung weniger) und „Alles“; ¼, ½, ¾ übrig gelten für die offene Packung; „Oder übrig“ bleibt (K4).
  6. **Preise:** gespeichert bleibt der Preis je Packung mit Verlauf. Der **Grundpreis** (€ je kg, je l, je Stück) wird berechnet (`basePrice`, ganze Cent mit `Math.round`) und angezeigt. Auswertung (A1, A2) unverändert.
  7. **Rezepte:** Ist die Einheit einer Zutat die Zähleinheit eines Produkts desselben Lebensmittels mit Inhalt („1 Flasche“ und Produkt „Flasche, 750 ml“), rechnet Smutje mit dem Inhalt (K3). g ↔ ml nie.
  8. **Eigene Liste `PACK_UNITS`** nur für Produkte: Packung, Flasche, Dose, Glas, Tüte, Beutel, Becher, Schale, Netz, Kasten, Karton, Tube, Stück. Am Produkt `packUnit` (optional; fehlt = `packung`). `UNIT_CODES` bleibt bei 17 Codes (ADR-008 nennt 16; seit F5 gibt es `flasche`). `countUnitOf` gibt die gleichnamige Einheit (`flasche`, `dose`, `becher`, `packung`, `stueck`), sonst `packung`.
- **Verworfen:** Packungen und Rest am Vorratseintrag speichern (Kochen, Einkaufsliste und Vorschläge müssten zwei Darstellungen kennen). Inhalt als Pflicht (an der Kasse weiß man ihn oft nicht). Packungseinheiten in `UNIT_CODES` (eine alte App im Cache scheiterte an neuen Werten, und Rezepte bekämen „Tüte“ als Einheit). Grundpreis speichern (ändert sich mit jedem Preis, ist abgeleitet).
- **Folgen:**
  - **Alte App im Cache:** `packUnit` im Schnappschuss `pantry` lässt eine ältere App mit „Veraltet“ (`sync.failedOutdated`) scheitern, bis „Jetzt laden“ getippt ist. Antworten der Befehle bleiben unverändert; die App holt nach jeder Produktänderung den Vorrat neu.
  - **Umrechnen im selben Befehl:** Ändert jemand einen Zähl-Eintrag, während ein anderer den Inhalt nachträgt, scheitert das Speichern des Produkts mit Konflikt, und nichts wird geschrieben.
  - Packungseinheit und Inhalt sind Teil des Produkts und damit verschlüsselt (ADR-007); die Sichten für fremde KI geben Produkte weiter nicht heraus.
  - Der Vorrats-Editor zeigt mit Produkt „Flaschen“ mit `−`/`+` und „Angebrochen, Rest“ statt Menge und Einheit, solange die Menge zum Produkt passt; sonst Menge und Einheit wie bisher.
