# ADR-044 · Zentrale und Backschaft

**Stand:** 24.11.2026 · **Status:** angenommen · **Schritt:** U2 · ergänzt ADR-017

- **Anlass:** (Nutzer, P23) Smutje wird an zwei Orten gebraucht. Am Mac, PC und Tablet pflegt der Smutje des Haushalts Lebensmittel, Produkte und Rezepte und plant Wochen voraus. Am Telefon braucht jedes Haushaltsmitglied das Nötige für heute: einkaufen, kochen, kurz etwas aufschreiben, die eigenen Vorlieben pflegen. Bisher entschied nur die Breite (900 px), welche Leiste erscheint. Ein iPad hochkant bekam die Telefon-Leiste, und ein Gerät ließ sich nicht umstellen.
- **Entscheidung:**
  - **Zwei Ansichten:**
    - **Zentrale** für Pflegen und Planen.
    - **Backschaft** für heute und jetzt.
  - **Regel:**
    - Automatisch gilt ab 700 px Breite **und** 560 px Höhe die Zentrale, sonst die Backschaft (`WIDE_QUERY` in `src/ui/view-mode.ts`).
    - Ein gedrehtes Telefon bleibt so Backschaft, ein iPad ist hoch und quer Zentrale.
    - Unter „Ich › Dieses Gerät“ lässt sich je Gerät „Automatisch“, „Zentrale“ oder „Backschaft“ festlegen. Die Wahl gilt sofort.
  - **Ein Schalter für die Oberfläche:** `Shell.svelte` setzt `html[data-mode]` auf `zentrale` oder `backschaft`. Leiste, Abstände und Lage der Hinweise fragen nur dieses Attribut ab, nie `@media (min-width: …)`. Ohne Attribut (vor dem Start) gilt die Backschaft. Breakpoints für Inhalte (Raster im Plan, Spalten) bleiben erlaubt.
  - **Leisten:**
    - Backschaft, unten, genau fünf gleich breite Punkte: Heute · Einkauf · Rezepte · Vorrat · Ich.
    - Zentrale, links: Heute · Plan · Rezepte · Lebensmittel · Produkte · Vorrat · Einkauf · Läden · Auswertung · Einstellungen, am unteren Ende „Ich“.
    - Den Plan erreicht man in der Backschaft über „Heute“.
    - Seiten ohne eigenen Punkt heben ihren Zugang hervor: In der Backschaft gehören Einstellungen, KI, Läden und Auswertung zu „Ich“, Lebensmittel und Produkte zum Vorrat, der Plan zu „Heute“.
  - **Seite „Ich“ (`/ich`):**
    - „Ich bin“: die Person auf diesem Gerät.
    - „Meine Vorlieben“ dieser Person.
    - „Mein Konto“.
    - „Dieses Gerät“ mit dem Umschalter.
    - „Einstellungen“ und „Abmelden“.
    - Zahnrad und „Abmelden“ auf „Heute“ entfallen.
  - **Nur auf dem Gerät:**
    - Die Wahl der Ansicht (`viewMode`) und „Ich bin“ (`personId`) liegen in `DeviceMeta`, nicht auf dem Server. Kein neues Feld am Konto, damit `/api/me` gleich bleibt (Falle „Alte App im Cache, neuer Server“).
    - Nach dem Abmelden bleibt die Ansicht, denn sie gehört zum Gerät. Die Person wird vergessen, denn sie gehört zum Konto.
    - Die Personen für „Ich bin“ kommen aus `GET /api/people`, denn der Schnappschuss `shopping` kennt nur Konten. Ohne Verbindung steht dort derselbe Hinweis wie bei den Einstellungen.
- **Verworfen:**
  - Unterscheidung nach Gerätetyp (User-Agent): unzuverlässig, ein iPad meldet sich als Mac.
  - Person am Konto auf dem Server: später möglich, wenn mehrere Geräte einer Person das brauchen.
  - Nur die Breite wie bisher: Ein gedrehtes Telefon (844 × 390) wäre Zentrale, und ein Gerät ließe sich nicht umstellen.
- **Folgen:**
  - Eine neue Seite bekommt in `activeItem` ihren Bereich, sonst hebt die Leiste „Einstellungen“ bzw. „Ich“ hervor.
  - Die Inhaltsbreite ist in der Backschaft `46rem`, in der Zentrale `60rem`; U4 ändert sie für Liste und Ansicht nebeneinander.
  - Beim ersten Bild nach dem Laden gilt kurz die Regel nach Größe, bis die gespeicherte Wahl gelesen ist.
  - Browser-Tests entscheiden mit `isZentrale(page)` (700 × 560 px) statt mit 900 px. Das iPad der Testmatrix (810 × 1080) ist jetzt Zentrale.
