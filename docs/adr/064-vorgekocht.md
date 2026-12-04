# ADR-064 · Vorgekocht

**Stand:** 03.12.2026 · **Status:** angenommen · **Schritt:** J4 · ergänzt ADR-011 und ADR-045

- **Anlass:** (Nutzer, P43) Man kocht oft auf Vorrat: heute gekocht, morgen oder später gegessen, auch aus dem Tiefkühler. „Gekocht“ meinte bisher „gekocht und gegessen“ zugleich.
- **Entscheidung:**
  - „Vorgekocht“ zieht wie „Gekocht“ die Zutaten ab und legt das Gericht als Rest in den Vorrat: Name „Vorgekocht: <Titel>“, Portionen, Ort nach Wahl. Haltbar: im Tiefkühler `frozenDays` (Vorgabe 120), sonst `leftoverDays`.
  - Der Plan-Eintrag bekommt das Feld `prepared` (Protokoll der Abzüge und die Kennung des Gerichts) und bleibt `cooked: false`; er gilt als „bereit“. Einkaufsliste, Umplanen und die Prüfung von Vorschlägen fragen `toCook` statt `!cooked`.
  - „Gegessen“ (`markCooked`) an einem bereiten Eintrag nimmt nur die Portionen aus dem Gericht (wie bei einem Rest, M4); die Zutaten gehen nicht ein zweites Mal ab. „Gekocht zurücknehmen“ gibt die Portionen zurück, `prepared` bleibt.
  - „Vorgekocht zurücknehmen“ (`plan.unprepared`) bucht die Zutaten zurück und löscht das Gericht; nur solange der Eintrag nicht gegessen ist.
  - Ohne Plan (`recipe.prepared`) entsteht nur das Gericht im Vorrat, kein Plan-Eintrag; Rückgängig über den `tx`.
  - Nur mit Verbindung, wie „Gekocht“ (ADR-045).
- **Verworfen:** ein neuer Status statt eines Feldes. Alte Einträge blieben ungültig lesbar, und `cooked` verlöre seine klare Bedeutung „gegessen“.
- **Folgen:**
  - Wird ein bereiter Plan-Eintrag gelöscht, bleibt das Gericht im Vorrat.
  - Ältere Apps im Cache kennen `prepared` nicht und zeigen den Eintrag als offen (Falle P5: neues Feld, alter Cache); die Verträge der bisherigen Routen wachsen nur um Felder der Vorschau.
