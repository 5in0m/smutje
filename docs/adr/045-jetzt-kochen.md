# ADR-045 · Jetzt kochen und Kochen ohne Plan-Eintrag

**Stand:** 24.11.2026 · **Status:** angenommen · **Schritt:** J1 · ergänzt ADR-011, lässt ADR-017 unverändert

- **Anlass:** (Nutzer, P23) Am Telefon wird nach Plan oder spontan gekocht. Beim Kochen hakt man die Zutaten ab, die man wirklich nimmt; abgezogen werden soll nur das. Oft wird auch ein Rezept gekocht, das gar nicht im Plan steht. Bisher zog „Gekocht“ (ADR-011) immer alle Zutaten eines Plan-Eintrags ab, und ohne Plan-Eintrag gab es kein „Gekocht“.
- **Entscheidung:**
  - **Kochmodus auf dem Gerät:** Die Häkchen liegen nur auf dem Gerät (`DeviceMeta.cooking`, J2), nicht auf dem Server.
  - **Abgezogen wird nur Abgehaktes,** nach der Vorschau des Servers: `GET /api/plan/:id/cooking?zutaten=0,2,5` bzw. `GET /api/recipes/:id/cooking?personen=…&vielfaches=…&zutaten=…` rechnet mit `planConsumption` und `only` (Indizes in `recipe.ingredients`). Der Vorrat auf dem Gerät kann veraltet sein; seine Prüfung „Nicht alles im Vorrat“ (`missingForCooking`) ist nur eine Warnung, die man übergehen kann.
  - **Kochen ohne Plan-Eintrag:** `POST /api/recipes/:id/cooked` (Command `plan.cook-now`) legt im selben Schreibvorgang einen gekochten Plan-Eintrag an (`origin: 'manual'`, mit `cookLog`) und zieht die bestätigten Mengen ab. Datum und Mahlzeit schickt das Gerät; die Mahlzeit nach Uhrzeit liefert `mealAt`. Der Eintrag zählt für „zuletzt gekocht“, „Gekocht zurücknehmen“ und Rückgängig wirken auf ihn wie auf jeden gekochten Eintrag.
  - **Ein Kern:** `markCooked` und `cookNow` nutzen dieselbe Funktion für Abziehen, Rest und `cookLog`.
  - **„Gekocht“ nur mit Verbindung.** Die Regel für das Arbeiten ohne Netz (ADR-017) bleibt unverändert; die Häkchen bleiben bis dahin auf dem Gerät.
- **Verworfen:**
  - „Gekocht“ ohne Netz als wartende Änderung: ein eigener, großer Schritt (Konflikte mit dem Vorrat), auf Wunsch des Nutzers nicht jetzt.
  - Kochen ohne Plan-Eintrag ohne Spur im Plan: Es zählte dann nicht für „zuletzt gekocht“ und ließe sich nicht zurücknehmen.
- **Folgen:**
  - Bestehende Verträge bleiben unverändert (Falle „Alte App im Cache, neuer Server“); neu sind nur die Abfrage `zutaten` und die beiden Rezept-Routen.
  - Ein spontan gekochtes Rezept steht danach als gekochter Eintrag im Plan; wer ihn nicht will, nimmt „Gekocht“ zurück und löscht den Eintrag oder macht ihn rückgängig.
