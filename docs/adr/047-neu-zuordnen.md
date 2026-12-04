# ADR-047 · Alles neu zuordnen

**Stand:** 25.11.2026 · **Status:** angenommen · **Schritt:** F12

- **Anlass:** Ändert sich der Katalog (F5 bis F11), behalten schon zugeordnete Zutaten ihr altes Lebensmittel: „Kokosmilch“ steht weiter auf `milch`, obwohl es `kokosmilch` nun gibt. „Zuordnung nachholen“ (ADR-031, E4) fasst nur an, was kein Lebensmittel hat. Das erste Konto will alles auf Knopfdruck neu rechnen lassen (P26).
- **Entscheidung:** (Nutzer, P26)
  - **Regeln je Text** (Zutat oder Vorratseintrag), mit `normalizeName`: leer → unverändert. In „Ohne Lebensmittel“ (`ignoredTerms`) → die Zuordnung fällt weg. Treffer über gemerkte Schreibweise oder Regel (`matchFoodWithSource`) → dieses Lebensmittel. Sonst bleibt das bisherige, wenn es noch existiert, sonst keines.
  - **Schutz von Handentscheidungen nur über `learned`.** Was jemand von Hand gewählt hat, steht bei abweichender Schreibweise als gemerkte Schreibweise am Lebensmittel; sie wird vor den Regeln geprüft. Wo der Text dem Namen gleicht, findet die Regel es ohnehin. Ein Feld „von Hand“ an der Zutat gibt es nicht.
  - **Nicht geschützt** ist eine `foodId` aus einer Smutje-Datei (Vorschau `via: 'source'`), die weder gemerkt noch von einer Regel gefunden wird: Sie bleibt nur, wenn das Lebensmittel existiert.
  - **Umfang:** Rezepte und Vorrat ohne Produkt und ohne Rest (V9). Produkte, offene Einkaufszettel und Plan bleiben. „Zuordnung nachholen“ lässt künftig ebenfalls Reste aus.
  - **Umzug im Vorrat:** nur, wenn der Eintrag dort liegt, wo das **alte** Lebensmittel hingehört (ohne altes: der Standardort); dann zieht er an den Ort des neuen. Anderswo bleibt er.
  - **Ablauf:** Befehl `foods.reassign`, `GET`/`POST /api/foods/reassign` (nur das erste Konto) und `assign-foods --all`. Ein Schreibvorgang mit Versionen je Dokument, bei Konflikt wird nichts geschrieben. Kein Dialog; Rückgängig wie bei `foods.backfill`. Technisch kann jedes Konto den Lauf über `POST /api/undo` mit der Nummer zurücknehmen, den Hinweis mit der Nummer sieht nur das erste Konto. Das bleibt bewusst so (beantwortet die offene Frage aus dem Bericht von E4).
- **Verworfen:** Ein Feld „von Hand“ an der Zutat (ändert das Datenformat und träfe eine alte App im Cache, Falle P5). „Ohne Treffer entfernen“ (ein Lebensmittel, das der Nutzer selbst angelegt hat, ginge verloren).
- **Folgen:** Vorschau mit Beispielen, Abwählen einzelner Änderungen und das Neuzuordnen von Produkten gibt es nicht. Die Einkaufsliste wird danach neu erzeugt, wenn sie die neuen Abteilungen zeigen soll.
