# ADR-037 · Vorschläge von außen, Kopieren und Einfügen

**Stand:** 25.11.2026 · **Status:** angenommen · **Schritt:** Z2 (abgestimmt in P17; ergänzt ADR-019)

- **Anlass:** Ein KI-Assistent des Haushalts (Claude über MCP, ADR-036) soll Pläne vorschlagen können, etwa die Abendessen der nächsten Woche. Ab Z4 kommt derselbe Vorschlag auch als Text aus einem beliebigen Chat. Was von außen kommt, ist nicht vertrauenswürdig, und nichts darf den Plan still ändern (ARCHITECTURE.md §7).
- **Entscheidung:**
  - **Format** `smutje.plan-proposal` Version 1 (ADR-019) **ohne `source`**: `externalProposalSchema = planProposalSchema.omit({ source: true })`, streng. Der Server setzt `source: 'external'`; nennt die Eingabe selbst eine Quelle, wird sie verworfen.
  - **Prüfung auf dem Server**, in `submitExternalProposal` (`src/app/assistant/propose.ts`): Schema → Obergrenze → `checkProposal` gegen den Bestand von heute (Tage vor heute, unbekannte Mahlzeiten, Rezepte, Reste, Personen und Einträge, Gekochtes). **Nur was übrig bleibt, wird gespeichert**; die übrigen Änderungen nennt die Antwort mit Index und Code. Bleibt nichts, wird nichts gespeichert (`nothing-left`).
  - **Versionen:** Der Server nimmt die Versionen der Einträge, die `move` oder `remove` nennen, selbst aus der Datenbank (`entryVersions`), nie vom Absender. Beim Übernehmen prüft `proposal.apply` sie wie bei jedem Vorschlag; hat sich ein Eintrag geändert, wird nichts übernommen (`409`).
  - **Herkunft** am gespeicherten Vorschlag: `from: { channel: 'mcp' | 'paste', keyName? }`, optional, damit gespeicherte Vorschläge gültig bleiben. Bei MCP ist `keyName` der Name des Schlüssels (höchstens 60 Zeichen). Die Vorschau zeigt „Von „<Name>“ (KI-Assistent)“, „Aus einem Chat eingefügt“ oder „Von außen“; Vorschläge von Smutje und der eigenen KI zeigen keine Herkunft.
  - **Rechte:** Werkzeug `propose_plan` nur mit `proposals:write` (Vorlage `assistant-propose`), nicht nur lesend (`readOnlyHint: false`). Eine Anfrage nach außen gibt es dabei nicht; geschrieben wird nur der Vorschlag (`proposal.create`), als das Konto des Schlüssels.
  - **Obergrenze:** höchstens 20 offene Vorschläge mit `source: 'external'` (`MAX_OPEN_EXTERNAL`); der 21. → `too-many-proposals`. Vorschläge verfallen wie alle nach 14 Tagen.
  - **Speichern ohne Planen:** `saveProposal` in `src/app/proposals.ts` speichert einen fertigen Vorschlag; „Planen lassen“ (M4), „Frag Smutje“ (M6) und Vorschläge von außen nutzen denselben Weg. **Eigene und externe KI sind gleichrangig:** Jeder Vorschlag wartet einzeln, keiner hat Vorrang.
  - **Übernehmen:** Was aus einem Vorschlag von außen übernommen wird, zählt als von Hand geplant (`origin: 'manual'`, M4). Ein Vorschlag von außen darf auch Einträge nennen, die von Hand geplant sind (P9).
  - **Kopieren und Einfügen** (Z4) nimmt denselben Weg mit `channel: 'paste'` und ohne Schlüssel.
  - **Werkzeug nicht erlaubt:** Ein Werkzeug, das die Vorlage nicht erlaubt, steht nicht in `tools/list`; sein Aufruf ist wie ein unbekanntes Werkzeug ein JSON-RPC-Fehler `-32602` (nicht der Werkzeugfehler `forbidden`, wie ADR-036 noch nennt). So verrät der Server einem Schlüssel nicht, welche Werkzeuge es sonst gibt.
- **Verworfen:**
  - Die KI schreibt direkt in den Plan: Nichts wird still geändert (§7, ADR-019).
  - Der Vorschlag bleibt nur im Chat: Der Haushalt sähe ihn auf dem anderen Gerät nicht.
  - Den ganzen Vorschlag verwerfen, wenn eine Änderung nicht passt: Die KI soll aus der Antwort lernen; was passt, kann der Haushalt trotzdem übernehmen.
- **Folgen:** Eine alte App im Cache scheitert an der Vorschau eines Vorschlags mit `from` (strenge Antwort, Falle P5), bis „Jetzt laden“ getippt ist; Vorschläge ohne `from` sieht sie weiter. Z4 nutzt `submitExternalProposal` mit `channel: 'paste'`.
