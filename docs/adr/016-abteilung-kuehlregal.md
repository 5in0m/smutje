# ADR-016 · Abteilung Kühlregal

**Stand:** 19.11.2026 · **Status:** angenommen · **Schritt:** 7a

- **Anlass:** Im Katalog fehlte das Kühlregal (ADR-009). Gekühlte Ware stand verstreut bei Milchprodukten, Backwaren, Konserven und so weiter.
- **Entscheidung:**
  - Die Abteilung ist der Ort im Laden, eine je Lebensmittel, festgelegt im Katalog. Der Lagerort ist der Ort zu Hause, eine Angabe je Vorratseintrag (`settings.locations`). Ein geöffneter Saft bleibt bei `getraenke` und liegt im Kühlschrank.
  - Ins Kühlregal gehört, was im Laden gekühlt liegt und bei höchstens 7–8 °C haltbar ist. `milchprodukte` geht darin auf (alle 31 Einträge). Dazu kommen Blätter-, Mürbe- und Pizzateig, Gnocchi, Spätzle, Hummus, Pesto, Pudding, Speck, Schinken, Salami, Würstchen, Chorizo, Räucherlachs und Matjes sowie die neuen Einträge Tortellini und Aufschnitt.
  - Fleisch und Fisch bleiben eigene Abteilungen für rohe Ware; Wurst, Aufschnitt und Räucherfisch gehören ins Kühlregal. Obst, Gemüse und Kräuter bleiben auch als Kühlware in ihren Abteilungen, denn nur sie haben eine Saison.
  - Die Reihenfolge in `AISLES` folgt einem Weg durch den Laden, Tiefkühl kommt an das Ende. Sie ist nur die Vorgabe; eigene Läden mit Laufweg plant P5.
  - Tortellini zählen als `vegetarian`, weil eine Käsefüllung häufig ist; bei Fleischfüllung ordnet der Nutzer die Zutat selbst zu. (Nutzer, P4)
  - Neu bei `tiefkuehl`: TK-Kräuter und Kräuterbaguette.
  - Eine Migration ist nicht nötig, weil Lebensmittel nur aus der Datei kommen.
- **Verworfen:** eine Abteilung für „Offenes“ (das ist ein Lagerort); `milchprodukte` neben dem Kühlregal behalten; Fleisch und Fisch ganz im Kühlregal aufgehen lassen.
- **Folgen:** Der Punkt „Abteilungen“ in ADR-009 ist überholt. ADR-009 bleibt unverändert, ADR-016 ersetzt diesen Punkt. Der Bericht von Schritt 7 bleibt, wie er ist. Es gibt jetzt 17 Abteilungen und 352 Lebensmittel; die Grenze im Katalogtest ist 250 bis 400.
