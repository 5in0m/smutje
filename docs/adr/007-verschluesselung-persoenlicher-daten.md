# ADR-007 · Zusätzliche Verschlüsselung persönlicher Daten

**Stand:** 19.11.2026 · **Status:** angenommen · **Schritt:** P1

- **Anlass:** (Nutzer, 19.11.2026) Speiseplan und Verlauf, die tatsächlichen Vorräte und vor allem die Vorlieben und Unverträglichkeiten der Personen sollen auf dem Server nur zusätzlich verschlüsselt liegen. Wer an die Datenbankdatei oder eine Sicherung kommt, soll diese Daten nicht lesen können.
- **Entscheidung:**
  - (Nutzer) **Verschlüsselung mit einem Server-Schlüssel**, nicht Ende-zu-Ende. Der Server entschlüsselt beim Lesen; Vorschläge, Einkaufsliste, Kurzbefehl und ein späterer MCP-Zugang arbeiten wie geplant.
  - **Was verschlüsselt wird:** die Dokumentarten `plan-entry`, `pantry-item`, `shopping-extra` und `person`, und zwar der Inhalt (`documents.data`) und der Verlauf (`changes.before` und `changes.after`). Unverschlüsselt bleiben Rezepte, Einstellungen, Kennungen, Versionsnummern, Zeitpunkte, Command-Namen und die Tabellen der Konten (der Anmeldename wird zum Suchen gebraucht; Passwörter sind ohnehin nur als Hash da).
  - **Verfahren:** AES-256-GCM aus `node:crypto`, für jeden Wert ein neuer Zufalls-IV mit 12 Byte. Zusätzliche Daten (AAD) sind `<kind>/<id>` für Dokumente und `change/<kind>/<id>` für den Verlauf. So lässt sich ein verschlüsselter Wert nicht unbemerkt in ein anderes Dokument kopieren. Gespeichert wird `enc1.<keyId>.<iv>.<tag>.<daten>` (base64url). `keyId` sind die ersten 16 Hex-Zeichen von SHA-256 über den Schlüssel.
  - (Nutzer) **Schlüssel ist Pflicht:** `SMUTJE_DATA_KEY`, 32 Byte als base64url (43 Zeichen), nur in `.env` auf dem Server (Rechte 600), nie in der Datenbank, nie im Datenordner, nie im Protokoll. Fehlt er, startet der Server nicht und nennt den Befehl `node dist-server/cli.js generate-key`, der einen neuen Schlüssel ausgibt.
  - **Falscher Schlüssel:** Beim ersten Start legt der Server einen verschlüsselten Prüfwert in der Tabelle `meta` ab. Passt der Schlüssel bei einem späteren Start nicht dazu, startet der Server nicht, statt Daten zu verschlüsseln, die niemand mehr lesen kann.
  - **Sicherungen** sind Kopien der Datenbank; die verschlüsselten Teile bleiben darin verschlüsselt. Das Handbuch sagt deutlich: **Schlüssel getrennt von den Sicherungen aufbewahren** (z. B. in der Passwortverwaltung). Ohne Schlüssel sind Plan, Vorrat und Personen auch aus der Sicherung verloren.
  - **Entwicklung und Tests:** `pnpm dev` und `pnpm cli` nehmen einen Entwicklungsschlüssel aus `data/dev-key.txt` und legen ihn an, wenn er fehlt. Das geschieht nur in den Entwicklungsskripten unter `scripts/`, nie im Server-Code. Die Browser-Tests nutzen einen festen Testschlüssel.
- **Verworfen:**
  - Ende-zu-Ende-Verschlüsselung (Nutzer): Der Server könnte keine Vorschläge und keine Einkaufsliste mehr rechnen, Kurzbefehl und KI würden schwierig, und ein vergessenes Passwort hieße: Daten weg.
  - Verschlüsselung der ganzen Datenbankdatei (SQLCipher): braucht ein natives Paket mit Bauskript.
  - Schlüssel aus den Passwörtern der Konten ableiten: Der Server könnte ohne angemeldete Person nichts lesen, und jeder Passwort-Reset bräuchte eine Umschlüsselung.
  - Freiwilliger Schlüssel (Nutzer): wird leicht vergessen.
- **Folgen:** Wer den Server und `.env` kontrolliert, kann mitlesen; davor schützt nur Ende-zu-Ende. Suchen und Filtern in diesen Dokumentarten geschieht nach dem Entschlüsseln im Speicher. Ein Befehl zum Wechseln des Schlüssels (`rotate-key`) fehlt noch; ihn plant P2. Das Protokoll des Servers enthält nie Inhalte dieser Dokumente. Gebaut wird die Verschlüsselung in Schritt 3, die Verdrahtung mit Schlüsselpflicht und `generate-key` in Schritt 4.
