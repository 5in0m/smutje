# Smutje selbst betreiben

Mit dieser Anleitung betreibst du dein eigenes Smutje für deinen Haushalt: auf einem Server, einem NAS oder einem Raspberry Pi. Am einfachsten holst du das fertige Image, für Intel- und AMD-Rechner und für ARM-Rechner wie den Raspberry Pi (64 Bit). Du kannst es auch selbst aus dem Quellcode bauen; das dauert beim ersten Mal ein paar Minuten. Alle Daten bleiben auf deinem Gerät.

Alle Befehle laufen im Quellcode-Ordner, auch mit dem fertigen Image. Sie beginnen mit `docker compose -f deploy/compose.selbst.yml`; unten steht dafür kurz **`dc`**. Wer mag, legt sich das als Abkürzung an:

```
alias dc='docker compose -f deploy/compose.selbst.yml'
```

Ist Compose bei dir ein eigenes Programm, heißt es `docker-compose` statt `docker compose`; sonst ist alles gleich.

## Was du brauchst

- Docker mit Compose (Compose ab Version 2.24).
- 1 GB freien Speicher für Image, Bau und Daten.
- Für das fertige Image einen Rechner mit 64 Bit (`amd64` oder `arm64`).
- Einen Rechner, der durchläuft. Smutje ist nur erreichbar, solange er an ist.

## Herunterladen

Es gibt zwei Wege. In beiden brauchst du den Quellcode-Ordner, denn darin liegen `deploy/compose.selbst.yml` und später deine `.env`.

- **Fertiges Image (empfohlen):** Auf der Seite des Repositorys unter „Tags“ das Quellcode-Archiv der neuesten Version herunterladen und entpacken. Gebaut wird nichts; das Image holt Docker beim Starten von `ghcr.io/5in0m/smutje`.
- **Selbst bauen:** Den Quellcode als Archiv herunterladen und entpacken oder mit `git clone` holen. Gebaut wird beim Starten mit `--build`.

Danach in den Ordner wechseln.

## Datenschlüssel erzeugen und aufbewahren

Smutje verschlüsselt alles Persönliche (Speiseplan, Vorrat, Einkaufszettel, Personen) mit einem Datenschlüssel. **Ohne ihn sind diese Daten verloren, auch aus jeder Sicherung.** Wie du ihn aufbewahrst und später wechselst, steht im Handbuch unter „Datenschlüssel aufbewahren und wechseln“ (`docs/HANDBUCH.md`).

Erst die `.env` anlegen (nächster Abschnitt), dann den Schlüssel erzeugen:

```
dc run --rm smutje node dist-server/cli.js generate-key
```

Beim ersten Mal holt der Befehl zuerst das Image; gibt es keins, baut er es. Am Ende steht eine Zeile mit 43 Zeichen. Trage sie in die `.env` ein (`SMUTJE_DATA_KEY=<die 43 Zeichen>`) und lege sie zusätzlich in deiner Passwortverwaltung ab.

## `.env` anlegen

```
cp deploy/env.beispiel .env
chmod 600 .env
```

Die Datei liegt im Quellcode-Ordner, neben `deploy/`. Nur du darfst sie lesen (Rechte 600). Darin stehen:

- `SMUTJE_DATA_KEY`: der Datenschlüssel, Pflicht.
- `SMUTJE_PUBLIC_URL`: nur, wenn Smutje über `https://` erreichbar ist (siehe unten), sonst leer lassen.
- `SMUTJE_SETUP_CODE`: bleibt auskommentiert; dann erzeugt Smutje den Einrichtungscode selbst.

## Starten

Mit dem fertigen Image:

```
dc pull && dc up -d
```

Selbst gebaut:

```
dc up -d --build
```

Smutje läuft dann auf Port 8080: im selben Netz unter `http://<name-oder-adresse-des-rechners>:8080`, auf dem Rechner selbst unter `http://localhost:8080`. Es startet nach einem Neustart des Rechners von selbst wieder.

## Erstes Konto

Solange es kein Konto gibt, schreibt Smutje beim Start einen Einrichtungscode ins Protokoll:

```
dc logs smutje
```

Dort steht eine Zeile `Setup code: XXXX-XXXX-XXXX-XXXX`. Öffne Smutje im Browser; die Seite zeigt „Smutje einrichten“. Gib den Code ein, dazu Anmeldename, deinen Namen und ein Passwort mit mindestens 10 Zeichen. Weitere Konten legst du an, wie es im Handbuch unter „Weitere Konten“ steht (`docker compose exec` dort heißt hier `dc exec`).

## Von außen erreichbar machen

Smutje bringt **keinen** Reverse Proxy und kein Zertifikat mit. Ohne weiteres ist es nur in deinem Netz erreichbar, über `http`.

Willst du es von unterwegs nutzen, dann **nur über `https`**: mit einem eigenen Reverse Proxy (etwa Caddy, Traefik oder nginx) oder einem Tunnel vor Port 8080. Trage die Adresse dann in die `.env` ein (`SMUTJE_PUBLIC_URL=https://…`) und starte neu. Gib Port 8080 nie ungeschützt ins Internet frei.

Ohne `https` gehen zwei Dinge nicht: Die Kamera zum Scannen von Strichcodes gibt der Browser nur über `https` frei, und mit `SMUTJE_PUBLIC_URL=https://…` gilt das Anmelde-Cookie nur über `https` (`Secure`).

## Sicherungen

Smutje sichert die Datenbank beim Start und danach alle 24 Stunden; die neuesten 7 Sicherungen bleiben. Vor jeder Änderung am Aufbau der Datenbank entsteht eine weitere. Sie liegen im Datenbereich (Volume `smutje_smutje-data`) unter `backups/`.

Liegen sie nur dort, gehen sie mit dem Rechner verloren. Kopiere sie regelmäßig weg, etwa auf ein anderes Gerät:

```
dc exec -T smutje tar -C /data -cf - backups > smutje-sicherungen.tar
```

**Den Datenschlüssel nie neben die Sicherungen legen.** Wer beides hat, kann alles lesen.

## Update

Mit dem fertigen Image:

```
dc pull && dc up -d
```

Selbst gebaut:

1. Den Quellcode erneuern: `git pull` oder das neue Archiv über den alten Ordner entpacken (die `.env` bleibt).
2. `dc up -d --build`

Hast du einmal selbst gebaut und willst zurück zum fertigen Image, genügt `dc pull && dc up -d`; das geholte Image ersetzt das gebaute.

Beim Start sichert Smutje die Datenbank und passt ihren Aufbau von selbst an. Danach im Browser „Jetzt laden“ tippen, wenn „Eine neue Version von Smutje ist da.“ erscheint.

## Zurück auf eine ältere Fassung

Eine ältere Fassung kann eine neuere Datenbank nicht lesen. Zurück geht es nur über eine Sicherung, die vor dem Update entstand:

1. Mit dem fertigen Image: in `deploy/compose.selbst.yml` in der Zeile `image:` das `latest` durch die ältere Version ersetzen, etwa `ghcr.io/5in0m/smutje:0.1.0`, dann `dc pull`. Selbst gebaut: die ältere Fassung des Quellcodes holen.
2. `dc stop`
3. Die Sicherung zurückspielen, `<datei>` durch ihren Namen ersetzen (`dc run --rm smutje ls /data/backups` zeigt sie):
   ```
   dc run --rm smutje sh -c 'cp /data/backups/<datei> /data/smutje.db && rm -f /data/smutje.db-wal /data/smutje.db-shm'
   ```
4. `dc up -d`, selbst gebaut `dc up -d --build`.

Was nach der Sicherung geändert wurde, ist dann weg. Solange in der Zeile `image:` eine feste Version steht, holt `dc pull` keine neuere; für das nächste Update wieder `latest` eintragen.

## Herkunft prüfen

Jedes fertige Image baut GitHub aus dem veröffentlichten Quellcode und hängt eine Herkunftsbescheinigung an: Sie belegt, aus welchem Repository und welchem Stand es entstand. Prüfen kannst du sie mit dem Programm `gh` (GitHub CLI), `<version>` durch die Version ersetzen:

```
gh attestation verify oci://ghcr.io/5in0m/smutje:<version> --owner 5in0m
```

## Schlüssel wechseln

Steht im Handbuch unter „Datenschlüssel aufbewahren und wechseln“. Dort heißt `docker compose` hier `dc`, und `<dienst>` ist `smutje`.

## Umziehen

Mitnehmen musst du zwei Dinge: den Datenbereich und den Datenschlüssel.

1. Auf dem alten Rechner: `dc stop`, dann
   ```
   dc run --rm -T smutje tar -C /data -cf - . > smutje-daten.tar
   ```
2. Auf dem neuen Rechner: Quellcode holen, die `.env` mit **demselben** Schlüssel anlegen, dann
   ```
   dc run --rm -T smutje tar -C /data -xf - < smutje-daten.tar
   dc up -d
   ```
   Selbst gebaut: `dc up -d --build`.

## Wenn etwas nicht geht

- **Was ist los?** `dc logs smutje` zeigt, was Smutje meldet. `dc ps` zeigt, ob es läuft und gesund ist.
- **Startet nicht, `missing-data-key`:** In der `.env` fehlt `SMUTJE_DATA_KEY`.
- **Startet nicht, `does not match this database`:** In der `.env` steht ein anderer Schlüssel als beim Anlegen. Den richtigen eintragen.
- **Passwort vergessen:** `dc exec smutje node dist-server/cli.js reset-password <anmeldename>`. Das neue Passwort erscheint einmal.
- **Einrichtungscode verloren:** `dc restart smutje`; solange es kein Konto gibt, steht ein neuer im Protokoll.
- Weitere Fälle stehen im Handbuch unter „Wenn etwas nicht geht“.

## Lizenz

Smutje steht unter der AGPL-3.0-or-later (`LICENSE`). Wenn du Smutje veränderst und anderen über das Netz anbietest, musst du ihnen deinen Quellcode zugänglich machen. Ausgenommen ist das Logo: Du darfst es unverändert für deine eigene Installation verwenden, für alles andere vorher fragen (`assets/logo/LIZENZ.md`).
