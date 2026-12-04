# ADR-062 · Drogerie-Codes: Open Beauty Facts und Open Products Facts

**Stand:** 03.12.2026 · **Status:** angenommen · **Schritt:** V15 · ergänzt ADR-027 und ADR-056 (bleiben unverändert)

- **Anlass:** (Nutzer, P40) Open Food Facts kennt Zahnpasta, Spülmittel und andere Drogerie-Ware kaum; deren Codes bleiben beim Einlagern unbekannt.
- **Entscheidung:**
  - Kennt Open Food Facts den Code nicht (`not-found`), fragt derselbe Knopfdruck nacheinander Open Beauty Facts und Open Products Facts (gleiche API, gleiche Regeln: nur Code, `safeFetch`, https, keine Weiterleitung, 10 s, 1 MB, Schema). Andere Fehler (Zeitüberschreitung …) beenden die Suche; es wird nicht weitergefragt.
  - Die Vorschau nennt die Quelle (`source`: `off`, `obf`, `opf`): „Gefunden bei Open Beauty Facts, Lizenz ODbL“.
  - **Grenze:** Ein Tipp zählt einmal gegen „1 je Sekunde“ (so fragt jeder Dienst höchstens einmal je Sekunde). Jede einzelne Abfrage, auch die zweite und dritte desselben Tipps, zählt gegen „15 je Minute“ für alle drei zusammen. Eine einzige Grenze von 1 je Sekunde für jede Abfrage hätte die zweite Abfrage eines Tipps immer abgelehnt.
  - Weiter nie automatisch (ADR-027), nur mit dem Schalter des Haushalts. Kein neuer Schalter.
- **Verworfen:** Alle drei Dienste gleichzeitig fragen (dreifache Last, mehr Daten nach außen als nötig). Ein eigener Schalter je Dienst (mehr Bedienung ohne Gewinn).
- **Folgen:** Eine Zeile ohne Treffer kostet bis zu drei der 15 Abfragen je Minute. Der Hinweis an einem übernommenen Produkt („nachgeschlagen“) bleibt `source: 'off'`; das Datenmodell ist nicht Teil des Schritts. Der Text „Open Food Facts kennt diesen Code nicht.“ bleibt vorerst (de.ts gehört dem Schritt nur mit seinen Schlüsseln).
