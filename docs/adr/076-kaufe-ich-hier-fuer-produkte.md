# ADR-076 · „Kaufe ich hier“ auch für Produkte

**Stand:** 19.12.2026 · **Status:** angenommen · **Schritt:** L3

- **Anlass:** (Nutzer, P62) Unter „Das kaufe ich hier“ ließen sich nur Lebensmittel eintragen; Produkte sind dem Nutzer wichtiger. Die Zuteilung der Einkaufsliste nach Laden (ADR-063) sah nur auf das Lebensmittel einer Zeile, obwohl sie ein Produkt tragen kann.
- **Entscheidung:**
  - Neues Feld **`productIds`** am Laden (fehlt = keine) ist die einzige Quelle der Zuordnung; Produkt und Lebensmittel bekommen kein eigenes Feld.
  - **Vorrang:** `carryingStores` nimmt die Läden des Produkts der Zeile, wenn es welche hat, sonst die des Lebensmittels, sonst keine. Die Reihenfolge der Zuteilung aus ADR-063 bleibt.
  - Command **`store.buy-here`** (`PUT /api/stores/buy-here`) setzt für ein Lebensmittel oder Produkt in einem `write`, welche Läden es führen. Es schreibt jeden Laden, dessen Liste sich ändert, mit dessen aktueller Version; „Rückgängig“ nimmt alles auf einmal zurück.
  - **Löschen räumt auf:** `food.delete` und `product.delete` nehmen die Kennung im selben `write` aus allen Läden (`withoutInStores`).
  - `store.create` und `store.update` lehnen unbekannte Produktkennungen mit `unknown-product` ab.
- **Verworfen:**
  - Ein Feld „Läden“ an Produkt und Lebensmittel: zwei Quellen für dieselbe Zuordnung.
  - Produkt und Lebensmittel eines Ladens zusammenzählen: ein Produkt aus einem anderen Laden würde trotzdem beim Lebensmittel landen.
- **Folgen:** Die Zuteilung nach ADR-063 bleibt sonst unverändert. Alte Läden ohne das Feld sind gültig. Tote Kennungen von vor L3 bleiben, bis der Laden-Editor sie abwählt. Oberfläche in L4.
