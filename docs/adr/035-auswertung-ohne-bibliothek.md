# ADR-035 · Auswertung mit eigenem SVG, ohne Diagrammbibliothek

**Stand:** 23.11.2026 · **Status:** angenommen · **Schritt:** A1 · ergänzt ADR-012, ADR-017

- **Anlass:** Die Auswertung der Einkäufe (A1, später A2: Heatmap, Produkt × Monat, Ausgaben) braucht Diagramme. Smutje lädt nichts von fremden Servern, Abhängigkeiten kommen nur mit Grund, und die Oberfläche soll in beiden Farbmodi und mit Vorleser bedienbar sein.
- **Entscheidung:**
  - **Eigenes SVG.** Diagramme sind Svelte-Bausteine mit eingebettetem SVG. Die Maße rechnet eine reine Hilfsdatei (`src/ui/stats-chart.ts`: Zeilenhöhe 32 px, Balkenbreite = `count / maxCount`, gekürzte Beschriftung), die mit Zahlen getestet wird. Die Breite folgt dem Bildschirm über Prozentangaben im SVG, nicht über eine skalierte `viewBox`, damit die Schrift auf dem Telefon so groß bleibt wie im Text.
  - **Zugänglich.** Das Diagramm hat `role="img"` und eine Zusammenfassung in Sätzen („Spaghetti wurde 3-mal gekauft.“); darunter stehen dieselben Zahlen als Liste für Vorleser und Tastatur.
  - **Farbstufen als Token.** Balken nutzen `--chart-1` in `theme.css` und `theme.ts`, hell `#3D8A62`, dunkel `#6DBA8F`; der Kontrast-Test verlangt mindestens 3:1 gegen Seite und Fläche. Weitere Stufen (`--chart-2` …) legt A2 nach demselben Muster an.
  - **Verbindung nötig.** Die Käufe bleiben auf dem Server (verschlüsselt, ADR-007) und kommen nicht in die Kopie auf dem Gerät. `GET /api/stats/purchases?from=&to=` liefert die Käufe eines Zeitraums, neueste zuerst, höchstens 50 000 (`truncated` sagt, ob es mehr gab); gezählt und gruppiert wird auf dem Gerät mit reinen Funktionen in `src/domain/model/stats.ts`, das heutige Datum ist ein Parameter. Ohne Verbindung zeigt die Seite einen Hinweis.
- **Verworfen:**
  - **Diagrammbibliothek** (etwa Chart.js, ECharts, D3): neue Abhängigkeit mit eigener Pflege und Prüfung, oft Canvas statt zugänglichem SVG, eigene Farb- und Schriftlogik neben den Tokens; für Balken und Kacheln nicht nötig.
  - **Zählen auf dem Server:** spart Daten, aber jede neue Ansicht bräuchte eine eigene Route; die Rohdaten eines Zeitraums reichen für alle Ansichten von A2.
  - **Käufe im Abgleich auf das Gerät:** macht die Auswertung offline lesbar, vergrößert aber die Kopie auf dem Gerät und widerspricht dem schmalen Abgleich (ADR-017).
- **Folgen:** A2 baut Heatmap und Produkt × Monat auf derselben Route und denselben reinen Funktionen. Wie viele Produkte die Rangliste zeigt (zehn), steht als Konstante in `stats-chart.ts` und kann später eine Einstellung werden.
