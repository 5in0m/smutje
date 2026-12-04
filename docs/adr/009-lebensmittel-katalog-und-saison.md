# ADR-009 · Lebensmittel-Katalog und Saison

**Stand:** 19.11.2026 · **Status:** angenommen, in Teilen ersetzt durch ADR-022 (Verfügbarkeit, Lebensmittel in der Datenbank) · **Schritt:** 7

- **Anlass:** Einkaufsliste, Vorrat und Vorschläge brauchen feste Lebensmittel statt freier Texte. Dafür braucht Smutje einen Katalog und eine Regel, die „rote Zwiebeln“ oder „Kirschtomaten“ dem richtigen Eintrag zuordnet.
- **Entscheidung:**
  - **Eigene Zusammenstellung:** `src/domain/foods/catalog.de.ts` hat 348 Einträge, aus allgemeinem Wissen geschrieben. Es wurde keine fremde Tabelle abgeschrieben; Saison, Abteilung und Ernährungsart sind eigene Einschätzungen. Lizenz wie das Projekt (AGPL-3.0-or-later, ADR-006).
  - **Saison:** Monate, in denen das Lebensmittel in Deutschland im Freiland oder unbeheizt geerntet wird. Lagerware zählt nicht (Kartoffeln im Februar sind keine Saison). Nur Obst, Gemüse und Kräuter haben eine Saison; Importware wie Zitrone, Banane oder Ingwer hat `[]`. Das heutige Datum ist immer ein Parameter (`inSeason`, `seasonalFoods`).
  - **Ernährungsart:** `vegan`, `vegetarian`, `fish` oder `meat` je Lebensmittel; `combinedDiet` nimmt die strengste, `fitsDiet` prüft gegen die Ernährungsweise einer Person. Käse zählt als vegetarisch, Gelatine und Gummibärchen als `meat`, Worcestersauce und Fischsauce als `fish`.
  - **Abteilungen:** Es gibt keine eigene Kühlregal-Abteilung; Tofu und pflanzliche Milch stehen bei `milchprodukte`, Haushaltswaren (Folie, Spülmittel) bei `sonstiges`.
  - **Zuordnen (`matchFood`):** Text wird normalisiert (klein, Klammern und Satzzeichen weg). Gesucht wird der Reihe nach: der ganze Text, dann ohne die ersten, dann ohne die letzten Wörter; jeweils auch in einfacher Einzahlform (`-en`, `-n`, `-s`, `-e` weg). Findet das nichts, gilt das Wortende: Das letzte, dann das erste Wort darf auf einen Schlüssel ohne Leerzeichen mit mindestens 4 Zeichen enden (Kirschtomaten → Tomate). Sorten bekommen deshalb keinen eigenen Eintrag. Ein Schlüssel, der zwei Lebensmitteln gehört, ist ein Fehler beim Aufbau des Index.
- **Verworfen:**
  - Eine fremde Lebensmitteltabelle übernehmen: Lizenz und Herkunft unklar.
  - Unscharfes Suchen (Tippfehler, Wortähnlichkeit): schwer zu testen und liefert stille Fehlgriffe; gelernte Schreibvarianten des Haushalts und KI-Zuordnung kommen mit P4.
  - Lagerware in die Saison einrechnen: Dann wäre fast alles ganzjährig und der Saisonvorschlag nutzlos.
- **Folgen:**
  - Das Wortende kann danebenliegen (ein Wort, das zufällig auf einen Schlüssel endet); was nicht passt, bleibt ohne `foodId` und wird vom Nutzer oder später von P4 zugeordnet.
  - Eigene Lebensmittel des Haushalts, gelernte Schreibvarianten und die Anzeige der Abteilungen fehlen bewusst noch (P4).
  - Eine geänderte Saison oder Ernährungsart ist eine Änderung der Datei und kein Datenbankeintrag.
