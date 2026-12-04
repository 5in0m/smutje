# ADR-056 · Open Food Facts nach Code

**Stand:** 01.12.2026 · **Status:** angenommen · **Schritt:** V13 · ergänzt ADR-027 (bleibt unverändert)

- **Anlass:** (Nutzer, P38) Beim Einlagern, im Korb und beim Erfassen taucht ein unbekannter Code auf, zu dem es noch kein Produkt gibt; das Nachschlagen aus ADR-027 gab es nur an einem gespeicherten Produkt. Ebenso soll das neue Produkt, sobald ein Code im Feld steht, nachschlagen können.
- **Entscheidung:**
  - Der Knopf „Bei Open Food Facts nachschlagen“ steht auch an der Zeile eines unbekannten Codes (Einlagern, Korb, Erfassen) und am Formular des neuen Produkts, ohne dass ein Produkt gespeichert sein muss.
  - Neue Route `POST /api/products/lookup` mit `{ code }` (Normalform, `eanSchema`) und derselben Vorschau wie bisher. Sie nutzt dieselbe Abruf-Funktion wie die Route am Produkt, also **dieselben Grenzen** (1 je Sekunde, 15 je Minute für den ganzen Server). Der Anwendungsfall `lookupByCode` ist der gemeinsame Teil; `previewLookup` ruft ihn mit dem ersten Code des Produkts auf.
  - Weiter **nie automatisch, nie beim Scannen von selbst**, nur auf Knopfdruck, nur mit Verbindung und nur mit dem Schalter des Haushalts. Hinaus geht nur der Code.
  - **„Übernehmen“ schreibt nichts:** Es füllt Name, Inhalt und Lebensmittel der Zeile bzw. des Formulars. Gespeichert wird erst beim Senden des Korbs bzw. beim Speichern des Produkts.
- **Verworfen:** Nachschlagen beim Scannen von selbst (ADR-027: nie). Ein Produkt vorab anlegen, nur um nachzuschlagen (würde Daten schreiben, die der Nutzer noch nicht bestätigt hat).
- **Folgen:** Ein Abruf je Tipp; die Grenzen gelten für beide Routen zusammen. `ARCHITECTURE.md` §11 nennt die Zeile mit unbekanntem Code. Ein Browser-Test des Nachschlagens gibt es weiter nicht (kein Netz in Tests); Server und Funktionen sind mit erfundenen Antworten getestet.
