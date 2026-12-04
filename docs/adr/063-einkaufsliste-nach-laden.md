# ADR-063 · Einkaufsliste nach Laden

**Stand:** 02.12.2026 · **Status:** angenommen · **Schritt:** L2

- **Anlass:** (Nutzer, P40) Die Einkaufsliste soll sich nach Läden ordnen lassen, damit man im Laden nur sieht, was es dort gibt.
- **Entscheidung:**
  - **Sortierung „Laden“** (`ShoppingSort` `'store'`, `groupLines` mit der Liste der Läden): Abschnitte je Laden (`id: 'store:<id>'`), der gewählte Laden zuerst, dann nach Name; am Ende `store:none` „Überall“. Jeder Abschnitt folgt der Abteilungsreihenfolge seines Ladens, „Überall“ der des gewählten. Leere Abschnitte fallen weg; „Nicht gekauft“ und „Archiviert“ bleiben wie in jeder Sortierung.
  - **Zuteilung** (`storeOfLine`, rein, `src/domain/model/stores.ts`), nur nach „Das kaufe ich hier“, nie nach Preis: (1) die Handwahl, also das jüngste `storeId` des Ereignisses `planned`; (2) der auf dem Gerät gewählte Laden, wenn er das Lebensmittel führt; (3) der erste andere Laden nach Name, der es führt; (4) „Überall“.
  - **„Kein Laden“:** `storeId: null` an einem Ereignis `planned` setzt die Handwahl zurück und stellt die Zeile unter „Überall“. `storeId` ist dafür `nullable().optional()`; `plannedStoreId` liefert `string | null | undefined`, das erste Ereignis auf dem Weg zurück mit `storeId !== undefined` entscheidet, auch `null`. Der Server nimmt `null` nur mit `planned` an (`bad-transition` sonst), wie jedes `storeId`.
  - **Menü der Zeile:** ein Knopf „Bei {Laden} kaufen“ je Laden, der das Lebensmittel führt und dem die Zeile nicht gehört; nach einer Handwahl zusätzlich „Kein Laden“. Das ersetzt „Anderswo planen“ (ADR-014) mit seinem einen Ziel.
  - Erinnerungen (ADR-025) und Google Tasks (ADR-041) bleiben eine flache Liste ohne Läden.
- **Verworfen:** Zuteilung nach Preis (nicht gefordert, Preise je Laden gibt es nicht). Läden in Erinnerungen und Tasks (nach außen gehen nie Läden). Ein eigenes Ereignis für „Kein Laden“ (`planned` mit `storeId` hat schon Abgleich, Konflikt und Rückgängig).
- **Folgen:** Eine alte App kennt `storeId: null` nicht und lehnt den Schnappschuss womöglich ab, bis „Jetzt laden“ getippt ist (Falle P5, so gewollt). `otherStore` bleibt als reine Funktion bestehen, wird aber von der Oberfläche nicht mehr gebraucht.
