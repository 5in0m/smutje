# ADR-072 · Teil-Einheiten und Mehrzahl

**Stand:** 17.12.2026 · **Status:** angenommen · **Schritt:** K10

- **Anlass:** Rezepte schreiben „2 Zweige Thymian“, „3 Lorbeerblätter“, „2 Stangen Staudensellerie“ und „Saft von 1 Zitrone“. Smutje kannte dafür keine Einheit; die Zeile wurde eine Zahl ohne Einheit oder der Saft eine eigene Zutat. Die Ausgabe schrieb „3 Zehe“.
- **Entscheidung:** (Nutzer, P57)
  1. Neue Zähl-Einheiten `zweig` (auch „Stiel“, „Stängel“), `blatt`, `stange` mit Richtwerten für Kräuter, Lauch, Sellerie, Spargel, Rhabarber, Zimt, Zitronengras und Lorbeer; wie `zehe` über `measures.gPerUnit` in Gramm umrechenbar.
  2. Die Felder `bare`, `buy` und `piece` kommen schon jetzt an `measures` (ohne Wirkung), damit eine alte App im Cache nur einmal „Jetzt laden“ braucht. K11 bis K13 nutzen sie.
  3. Mehrzahl wird beim Schreiben berechnet (`unitWord`): ab Menge über 1 oder bei einer Spanne („3 Zehen“, „2–3 Blätter“); der Parser liest sie zurück.
  4. „Saft/Abrieb/Schale/Zesten von 1 Zitrone“ wird 1 Zitrone mit der Anmerkung „Saft“ usw.
- **Verworfen:** `knolle` und `kopf` als Einheit (ganze Stücke zählen später als `stueck` mit eigenem Namen, K11). Die Mehrzahl speichern statt berechnen.
- **Folgen:** Eine alte App im Cache scheitert einmal mit `sync.failedOutdated`. ADR-008 bleibt unverändert. Gespeicherte Rezepte mit „Saft einer Zitrone“ behalten ihre Zuordnung, bis „Alles neu zuordnen“ läuft (ADR-047).
