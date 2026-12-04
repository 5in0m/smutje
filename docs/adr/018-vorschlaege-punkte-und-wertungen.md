# ADR-018 · Vorschläge, Punkte und Wertungen

**Stand:** 25.11.2026 · **Status:** angenommen · **Schritt:** M3 · nutzt ADR-011, ADR-022; Grundlage für ADR-019 und ADR-039

- **Anlass:** (Nutzer, P9) Smutje soll für einen Platz im Plan (Tag und Mahlzeit) Rezepte vorschlagen, die zu Vorrat, bald ablaufenden Lebensmitteln, Jahreszeit, Wertungen und verfügbarer Zeit passen. Der Nutzer soll sehen, warum ein Rezept oben steht, und die Gewichtung selbst ändern können.
- **Entscheidung:**
  - **Punkte statt Raten.** Jedes Rezept bekommt Punkte aus Gründen. Die Punkte je Grund sind Gewichte in den Einstellungen (`settings.planWeights`, nur `admin`), Startwerte:

    | Gewicht | Startwert | Wirkung |
    | --- | --- | --- |
    | `expiring` | 30 | je Lebensmittel, das bald abläuft (nach `soonDays`) und am Kochtag noch gut ist |
    | `expiringMax` | 2 | höchstens so viele davon zählen |
    | `pantryShare` | 20 | mal Anteil der Lebensmittel im Vorrat (auch „Immer da“) |
    | `seasonShare` | 15 | mal Anteil mit Saison unter denen mit Saisonangabe |
    | `favorite` | 10 | Lieblingsrezept einer anwesenden Person (einmal) |
    | `stars3` | 20 | bei Mittel 3 Sterne, linear ab 2 (`round(stars3 × (m − 2))`) |
    | `dislike` | 25 | Abzug je anwesender Person, die ein Lebensmittel nicht mag |
    | `tooSoon` | 30 | Abzug, wenn es das Rezept zu kurz vorher oder nachher gibt |
    | `minDays3` · `minDays2` · `minDaysNone` | 1 · 14 · 7 | Mindestabstand in Tagen nach Sternen, ohne Wertung |
    | `leftover` | 50 | Reste (M4) |
    | `occasion` | 0 | reserviert für Anlässe (T4 setzt 30) |
    | `replanMove` · `replanDrop` · `replanExpires` | 1 · 2 · 5 | Umplanen (M5) |

  - **Harte und weiche Regeln.** `intolerance` (Unverträglichkeit einer anwesenden Person) und `diet` (Ernährungsart) schließen immer aus, auch von Hand. `veto` (eine anwesende Person gibt 1 Stern), `unavailable`, `too-long` (Zeit des Rezepts, sonst `unknownRecipeMinutes`, über den Minuten zum Kochen des Tages; 0 = jedes Rezept) und `fixed-basis` (feste Menge wie ein Kuchen) schließen nur aus, wenn Smutje plant; von Hand stehen diese Rezepte mit rotem Hinweis hinter allen ohne Hinweis.
  - **Veto und Sterne.** Ein Stern ist ein Veto, kein schlechter Wert: Er zählt nicht ins Mittel der Sterne.
  - **Mindestabstand.** Je anwesender Person gilt ihr eigener Abstand aus der Wertung, sonst der nach ihren Sternen; maßgeblich ist der größte. Gezählt werden andere Einträge mit diesem Rezept von heute − 60 bis Tag + 60, nie der Eintrag, an dem man gerade ist.
  - **Verfügbarkeit am Kochtag mit „genug im Vorrat“.** Ist ein Lebensmittel am Kochtag kaum zu bekommen (`isAvailable`, nie `inSeason`), blockiert das Rezept nur, wenn nicht genug davon im Vorrat liegt: Bedarf = Menge × Personenfaktor (feste Menge × 1) gegen die Summe der Einträge derselben Einheitenfamilie; ein Eintrag ohne vergleichbare Menge reicht.
  - **Startwert.** Bei gleichen Punkten entscheidet eine Mischung der Kennungen mit `createRandom(seed)`, danach die Kennung. Ohne Startwert in der Anfrage gilt `seedOf(date, mealId)` (FNV-1a, 32 Bit). Gleiche Eingaben ergeben dieselbe Reihenfolge; nie `Math.random` oder die Uhr.
  - **Gerechnet wird auf dem Server** (`POST /api/plan/suggest`), weil Wertungen und Personen nicht auf dem Gerät liegen. Bewertung (`scoreRecipe`) und Rangfolge (`rankRecipes`) sind reine Funktionen in `src/domain/planner/`.
  - **Hinweise mit Namen.** Ein Block trägt in der Antwort seine Angaben (`{ code, params }`, etwa die Person beim Veto oder die Minuten), damit die Oberfläche einen Satz bilden kann; die Namen bleiben im eigenen Haushalt.
- **Verworfen:**
  - Wahrscheinlichkeiten oder Lose statt Punkten: nicht erklärbar und nicht wiederholbar.
  - Ein Stern als niedriger Wert im Mittel: Wer etwas nicht mag, will es nicht nur seltener sehen.
  - Rechnen auf dem Gerät: Wertungen und Vorlieben lägen dann als Kopie auf jedem Gerät.
- **Folgen:**
  - Neues Feld `planWeights` in den Einstellungen und im Schnappschuss: Eine alte App im Cache scheitert mit „Jetzt laden“, bis sie neu geladen ist (Falle P5).
  - M4 (Planen lassen), M5 (Umplanen) und M6 (KI) nutzen dieselben Funktionen; Anlässe (T4) bekommen das Gewicht `occasion`.
