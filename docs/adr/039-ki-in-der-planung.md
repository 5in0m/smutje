# ADR-039 · KI in der Planung

**Stand:** 25.11.2026 · **Status:** angenommen · **Schritt:** M6 · erweitert ADR-005 und ADR-029; nutzt ADR-018, ADR-019

- **Anlass:** (Nutzer, P9) Der Haushalt will Wünsche und Fragen in eigenen Worten an die Planung richten („heute keine Pasta“, „was koche ich mit dem restlichen Kürbis?“). Dafür muss die KI zum ersten Mal etwas aus Vorrat und Plan sehen; bisher ging nur hinaus, was gerade importiert wird (ADR-005).
- **Entscheidung:**
  - **Je Funktion ein Schalter.** `settings.aiPlanning` (Vorgabe `false`) schaltet „Frag Smutje“ ein; nur `admin` (`PUT /api/ai/planning`, Command `settings.update`, nicht rückgängig zu machen). Ist er aus, antwortet `POST /api/plan/ask` mit dem Befund `ai-planning-off`, bevor etwas gelesen oder gesendet wird. Der Deckel und der Schlüssel gelten wie für jeden Aufruf (ADR-029).
  - **Nur auf Knopfdruck.** Ein Tipp auf „Fragen“ ist genau ein Aufruf; nichts wiederholt sich von selbst, nichts läuft im Hintergrund.
  - **Was hinausgeht, und nur das** (`planWishInput`, `src/domain/ai/plan-input.ts`): der Text des Nutzers (höchstens 500 Zeichen), die gefragten Plätze (Datum, Kennung und Name der Mahlzeit), die Kandidaten (Kennung, Titel, Schlagworte, Minuten), bald ablaufende Lebensmittel (Name und Datum, ohne Reste, höchstens 30), Reste (Titel des Rezepts und Datum, höchstens 20) und bis zu 30 Namen von Lebensmitteln mit Saison.
  - **Was nie hinausgeht:** Namen von Personen, Mengen, Portionen, Preise, Läden, Produkte, Ernährungsart, Unverträglichkeiten, Abneigungen, Wertungen, Notizen und Quellen der Rezepte. Tests suchen nach einer erfundenen Person und einer Menge im gesendeten Text.
  - **Die KI wählt nur aus Kandidaten.** Smutje bewertet ohne KI jedes Rezept je Platz im Modus `auto` (ADR-018). Wer an irgendeinem gefragten Platz blockiert ist (hart oder weich), fällt heraus; die übrigen ordnet die höchste Punktzahl, bei Gleichstand die Rangfolge des ersten Platzes (`seedOf`), dann die Kennung; die besten 50 gehen hinaus (`pickCandidates`).
  - **Die Antwort gilt wie ein Vorschlag von außen.** Strenges Antwortschema (`aiPlanSchema`, alle Felder Pflicht, höchstens 14 Einträge). `toPlanProposal` verwirft Einträge mit fremder Kennung, fremdem Platz, zweitem Eintrag am selben Platz oder ohne Rezept und Text und zählt sie (`dropped`). Gespeichert wird ein Vorschlag `smutje.plan-proposal` mit `source: 'ai'`; Vorschau und Übernehmen laufen über `checkProposal` und denselben Weg wie „Planen lassen“ (ADR-019). Die KI hat keine Werkzeuge.
  - **Frage ohne Plan:** Hat die Antwort nur `comment`, wird nichts gespeichert; die App zeigt den Text. Das Vorschlagsformat bleibt unverändert (es verlangt mindestens eine Änderung).
  - **Belegte und vergangene Plätze** gehen nicht an die KI; bleibt keiner übrig, gibt es den Befund `no-slots`.
- **Der Weg ohne KI bleibt die Vorgabe:** „Planen lassen“, Vorschläge und Umplanen arbeiten ohne KI und ohne den Schalter. „Frag Smutje“ ist ein Zusatz; antwortet die KI nicht, verweist die App auf „Planen lassen“.
- **Verworfen:**
  - Alle Rezepte an die KI geben: Sie könnte Unverträgliches oder zu Langes wählen, und es ginge mehr hinaus als nötig.
  - Kandidaten je Platz getrennt senden: genauer, aber eine längere Eingabe und ein Format, das jeder spätere Weg (P17) nachbauen müsste. Weil blockiert an einem Platz für alle Plätze heißt, fallen bei einer ganzen Woche lange Rezepte heraus, wenn ein Wochentag kurz ist; dann fragt man einzelne Plätze.
  - Personen pseudonym mitsenden („Person 1 mag keine Pilze“): Vorlieben gehen dann doch hinaus; die Vorauswahl erledigt das ohne KI.
  - Ein eigener Command für den Schalter: `settings.update` steht schon in `NOT_UNDOABLE`.
- **Folgen:**
  - Neues Feld `aiPlanning` in den Einstellungen und damit in jedem Schnappschuss: Eine alte App im Cache zeigt `sync.failedOutdated`, bis „Jetzt laden“ getippt ist (Falle P5).
  - Handbuch „KI einrichten › Was hinausgeht“ nennt die Ausnahme „Frag Smutje“.
  - P17 (MCP, Kopieren und Einfügen) nutzt dieselbe Vorauswahl und dieselbe Prüfung; was dort hinausgeht, bestimmt ADR-036.
