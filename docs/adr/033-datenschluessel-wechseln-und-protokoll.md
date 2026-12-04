# ADR-033 · Datenschlüssel wechseln und Protokoll nach 30 Tagen

**Stand:** 22.11.2026 · **Status:** angenommen · **Schritt:** B1

- **Anlass:** ADR-007 ließ den Wechsel des Datenschlüssels offen. Wer Smutje betreibt, muss den Schlüssel tauschen können, wenn er in falsche Hände geraten sein könnte. Außerdem wuchs das Protokoll `changes` ohne Ende.
- **Entscheidung:**
  - **Befehl `rotate-key`** (ohne Argumente) in `src/server/cli.ts`. Er läuft **nur bei gestopptem Server**: Der Server schreibt beim Start und danach alle 60 Sekunden die Datei `smutje.running` in den Datenordner und löscht sie beim Beenden. Ist sie jünger als 180 Sekunden (Änderungszeit), bricht der Befehl ab, ohne die Datenbank zu öffnen. So erkennt ihn auch ein zweiter Container auf demselben Volume. Bleibt die Datei nach einem Absturz liegen, gilt sie nach 3 Minuten als alt.
  - **Ablauf:** alter Schlüssel aus `SMUTJE_DATA_KEY`, Datenbank öffnen (ein falscher alter Schlüssel scheitert dort), **Sicherung davor** `backups/smutje-<datum>-rotate.db`, neuen Schlüssel erzeugen, umschlüsseln, erst dann den neuen Schlüssel einmal ausgeben.
  - **Eine Transaktion** (`BEGIN IMMEDIATE`, `src/storage/sqlite/rekey.ts`): jeder Wert der Arten in `ENCRYPTED_KINDS` in `documents.data` und `changes.before`/`after` wird mit dem alten Schlüssel entschlüsselt und mit dem neuen verschlüsselt (gleiche AAD wie ADR-007); zum Schluss der Prüfwert in `meta`. Jeder Fehler, auch ein unverschlüsselter Wert in einer verschlüsselten Art (`not-encrypted <kind>/<id>`), führt zu `ROLLBACK`: Die Datenbank bleibt vollständig beim alten Schlüssel, und es erscheint kein neuer.
  - **Alte Sicherungen bleiben mit dem alten Schlüssel**: die täglichen, die vor Migrationen und die `…-rotate.db`. Der Server löscht `…-rotate.db` nie von selbst. Das Handbuch sagt, den alten Schlüssel so lange aufzuheben.
  - **Protokoll 30 Tage:** `pruneChanges` löscht Einträge in `changes`, deren `at` älter als 30 Tage ist, beim Start und täglich nach der Sicherung. Ohne Command und ohne eigenen Protokolleintrag; nur `Changes pruned: <n>` bei `n > 0`. Rückgängig für eine gelöschte Nummer verhält sich wie für eine unbekannte.
- **Verworfen:**
  - Zwei Schlüssel gleichzeitig (`keyId` je Wert) mit Umschlüsseln im laufenden Betrieb: mehr Code an der heikelsten Stelle, und ein Fehler kostet Daten.
  - Wechsel über die Oberfläche: Der Schlüssel liegt in `.env`, die der Server nicht schreibt; ein Wechsel aus der App hieße, den Schlüssel an ein Gerät zu schicken.
  - Sperre über eine Datei-Sperre (`flock`) statt `smutje.running`: geht nicht verlässlich über Container hinweg.
- **Folgen:** Nichts darf sich auf Protokolleinträge verlassen, die älter als 30 Tage sind (Verläufe nie aus `changes`, Falle P7). Ein Gerät mit älterer `since`-Nummer bekommt nur, was noch da ist, und gleicht per Knopf ganz ab. Sicherungen vor Migrationen und vor einem Wechsel löscht nur der Betreiber. Ergänzt ADR-007.
