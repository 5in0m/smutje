# ADR-004 · Konten, Anmeldung und Reset

**Stand:** 19.11.2026 · **Status:** angenommen; Dauer der Sitzung ersetzt durch ADR-017, Schnittstelle durch ADR-032 · **Schritt:** P1

- **Anlass:** ADR-002 verlangt eine Anmeldung auf dem Server. Offen war: ein gemeinsames Konto oder eines je Person, wie das erste Konto entsteht und wie man ohne Passwort wieder hineinkommt.
- **Entscheidung:**
  - (Nutzer) **Ein Konto je Person.** Jede Änderung trägt das Konto, das sie gemacht hat. Getrennt davon gibt es **Personen** (die „Crew“): Name, Ernährungsweise, mag nicht, verträgt nicht, Lieblingsrezepte. Jedes Konto gehört zu einer Person; eine Person kann ohne Konto sein (z. B. ein Kind). Eine Installation ist **ein Haushalt** (ADR-006).
  - **Rollen:** `admin` (das erste Konto; darf Konten anlegen und Einstellungen ändern) und `member`.
  - **Erstes Konto:** Gibt es noch kein Konto, schreibt der Server beim Start einen **Einrichtungscode** ins Protokoll (4 Gruppen à 4 Zeichen aus `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`). Nur mit diesem Code legt die Seite „Smutje einrichten“ das erste Konto an. So kann niemand eine frisch installierte Instanz übernehmen. Für Tests und automatische Installationen kann `SMUTJE_SETUP_CODE` den Code vorgeben.
  - **Passwörter:** mindestens 10, höchstens 200 Zeichen. Gespeichert wird nur ein `scrypt`-Hash aus `node:crypto` (N = 32768, r = 8, p = 1, 32 Byte, Salz 16 Byte, `maxmem` 64 MiB) in der Form `scrypt$32768$8$1$<salz-base64>$<hash-base64>`. Verglichen wird mit `timingSafeEqual`.
  - **Sitzung:** Zufallstoken mit 32 Byte (base64url) im Cookie `smutje_session` (`HttpOnly`, `SameSite=Strict`, `Path=/`, `Max-Age` 30 Tage, `Secure` hinter https). In der Datenbank liegt nur der SHA-256-Hash des Tokens. Benutzt man die Sitzung, verlängert sie sich, höchstens einmal am Tag.
  - **Schutz vor fremden Seiten:** Schreibende Anfragen brauchen `Content-Type: application/json`. Ein mitgeschickter `Origin`-Header muss zum eigenen Host passen.
  - **Zu viele Versuche:** höchstens 5 Fehlversuche je Anmeldename und 50 insgesamt in 15 Minuten, sonst `429` mit Wartezeit.
  - **Reset-Weg von Anfang an:** ein Befehl im Container, `node dist-server/cli.js reset-password <anmeldename>`. Er setzt ein neues Zufallspasswort mit 20 Zeichen, zeigt es einmal an und beendet alle Sitzungen dieses Kontos. `list-accounts` listet die Konten, `add-account <anmeldename> <name>` legt ein weiteres an. Notfallweg ohne Oberfläche: `docker compose exec <dienst> node dist-server/cli.js reset-password <anmeldename>`.
  - **Schnittstelle:** ersetzt durch ADR-032 (Schlüssel der Schnittstelle, Vorlagen und Rechte).
- **Verworfen:** Ein gemeinsames Konto (Nutzer): keine Vorlieben je Person, und man sieht nicht, wer was geändert hat. Basic Auth am Reverse Proxy: keine Abmeldung, kein Konto je Person, und nicht jeder, der Smutje selbst betreibt, hat einen solchen Proxy. Anmeldung über fremde Dienste (OAuth): ein neues Netzwerkziel, und es bräuchte ein Konto dort. Argon2: nur als natives Paket mit Bauskript.
- **Folgen:** Personendaten sind Anmeldename, Name und Vorlieben. Sie gehen nie an die KI (`ARCHITECTURE.md` §11). Eine Oberfläche zum Verwalten der Konten (anlegen, löschen, Passwort ändern) plant P2; bis dahin geht das über die Befehle oben.
