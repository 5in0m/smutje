# ADR-012 · Produkte, Packungen, Preise und Käufe

**Stand:** 23.11.2026 · **Status:** angenommen · **Schritt:** K1

- **Anlass:** (Nutzer, P7) Einkaufsliste und Vorrat sollen in Packungen rechnen („2 Packungen (1 kg)“), und der Preis eines Produkts soll sich direkt ändern lassen und seinen Verlauf behalten. Später werten Käufe aus (A1, A2), und Scannen braucht Strichcodes am Produkt (P15).
- **Entscheidung:**
  - **Produkt** (Art `product`) = Name, optional ein Lebensmittel (mehrere Produkte je Lebensmittel, Nutzer P6), Strichcodes (`eans`, Zeichenketten aus 8 bis 14 Ziffern, höchstens 10, je Haushalt eindeutig), optional eine **Packung** (Menge und Einheit, nie „Packung“) und der **Preisverlauf** `prices`.
  - **Preis:** ein Preis je Produkt, nicht je Laden (Nutzer, P7). Geld nur in ganzen Cent (0 bis 10 000 000). Der Verlauf liegt im Produkt selbst: je Eintrag Zeitpunkt, Konto und Cent, der neueste zuletzt, der aktuelle Preis ist der letzte; höchstens 200, der älteste fällt weg. Ein gleicher Preis wird nicht angehängt. Ändern geht nur über den eigenen Befehl `product.set-price`; `product.update` lässt `prices` unberührt.
  - **Kauf** (Art `purchase`) ist als Format festgelegt: Tag, Name, optional Lebensmittel, Produkt, Menge, Einheit, Packungen, Gesamtpreis in Cent und Herkunft (`shopping`, `basket`, `stock-in`). Bei Käufen aus der Einkaufsliste ist die Kennung die `eventId` (E3). Gebucht wird erst in E3 und P15.
  - **Packungen werden berechnet, nicht gespeichert:** Der Vorrat speichert die Gesamtmenge; „2 Packungen (1 kg)“ und der Rest kommen aus `stockInPacks`, die Einkaufsliste rundet mit `packsFor` auf ganze Packungen auf. Umgerechnet wird nur innerhalb von Masse oder Volumen, Zähleinheiten nur mit sich selbst.
  - **Vorrat ↔ Produkt:** Ein Vorratseintrag kann auf ein Produkt zeigen (`productId`); ein Produkt, auf das ein Eintrag zeigt, lässt sich nicht löschen. Ein Lebensmittel zählt beim Löschen auch seine Produkte.
  - **Verschlüsselt** wie Vorrat und Plan (ADR-007): `product` und `purchase` stehen in `ENCRYPTED_KINDS`; ihr Inhalt erscheint nie im Protokoll des Servers.
  - **Auf dem Gerät:** Produkte reisen im Bereich `pantry` mit (ADR-017) und zählen dort als Neuigkeit. Fehlt das Feld in einer alten Kopie, gilt eine leere Liste.
  - **Währung** ist die Einstellung `currency` (drei Großbuchstaben, Vorgabe `EUR`); die Seite Haushalt bietet EUR, CHF, USD und GBP.
- **Verworfen:**
  - Preis je Laden (Nutzer, P7): mehr Pflege, als ein Haushalt leistet; Läden kommen klein mit L1.
  - Preisverlauf aus dem Protokoll `changes` rechnen: das Protokoll wird nach 30 Tagen gelöscht (ADR-033).
  - Packungen im Vorrat speichern: zwei Wahrheiten für dieselbe Menge.
  - Beträge als Kommazahl: Rundungsfehler beim Summieren.
- **Folgen:** Eine ältere App im Cache scheitert am neuen Feld `products` im Vorrat und an `currency` in den Einstellungen mit „veraltet“, bis „Jetzt laden“ getippt ist. Prüfziffer und Normalform der Strichcodes fehlen noch (P15, V3). Der Zeitpunkt eines Preises wird als Tag in UTC gezeigt. Wer im Vorrat Eintrag und Preis zugleich ändert, schreibt zwei Befehle; „Rückgängig“ nimmt nur den Eintrag zurück, der Preis bleibt im Verlauf.
