# Smutje – Architektur & Spezifikation

Abschnitte ohne Vermerk sind der bewährte Standard und gelten, bis eine ADR etwas anderes festlegt.

Stack (§4), Oberfläche (§8) und Teststrategie (§12) beruhen auf dem **Web-Profil** des Harness (ADR-001). Dazu kommt der Server-Teil mit Datenbank, Anmeldung, KI und Verschlüsselung persönlicher Daten (ADR-002 bis ADR-005, ADR-007). Smutje lässt sich von jedem Haushalt selbst betreiben (ADR-006). Die Geräte arbeiten auch ohne Netz und gleichen nur auf Knopfdruck ab (ADR-017).

---

## 1. Vision

Smutje ist der Speise-, Koch- und Haushaltsplan-Assistent eines Haushalts, wie der Schiffskoch, der alles im Blick hat. Er fragt: Was macht die Mannschaft glücklich? Was hält sie gesund? Was kann ich sinnvoll bevorraten, disponieren und verbrauchen? Wie reagiere ich spontan auf Änderungen, Gelüste, Angebote, zufällige Zutaten oder Reste? (Worte des Nutzers)

Dazu sammelt Smutje Rezepte, behält die Vorräte im Blick, plant die Woche, macht daraus die Einkaufsliste und schlägt Gerichte vor. Alles läuft privat auf einem eigenen Server. Geplant wird mit dem, was da ist: Vorräte, Lebensmittel, die bald ablaufen, und was gerade Saison hat, gehen zuerst in die Vorschläge ein. Rezepte kommen mit wenig Aufwand herein (Link teilen, Foto, Text, Mela-Export). Eine KI bringt sie in einheitliche Datensätze; von Hand lässt sich alles im Editor nachbessern.

Gelungen ist er, wenn

- ein Rezept aus einem Link oder Foto ohne Abtippen im Bestand landet, auch direkt aus dem Teilen-Menü des iPhones,
- die Woche in wenigen Minuten geplant ist und die Einkaufsliste daraus von selbst entsteht, ohne das, was schon im Vorrat ist,
- (Nutzer, P14) der Vorrat stimmt, ohne dass jemand Listen führt: Im Laden landet, was gescannt in den Korb kommt, auch ohne Netz; zu Hause wird der Bestand einmal erfasst und Neues eingelagert; Kochen zieht ab, was verbraucht ist, und nichts zählt doppelt,
- weniger weggeworfen wird, weil Lebensmittel mit nahem Verfallsdatum rechtzeitig im Plan auftauchen,
- die Vorschläge die Vorlieben und Unverträglichkeiten jeder Person in der Crew beachten,
- spontane Fragen eine Antwort bekommen: „Was koche ich mit dem Rest Lauch?“ oder „Worauf habe ich Lust?“,
- alle im Haushalt auf ihren Geräten denselben Stand sehen, sobald sie abgleichen, und die Einkaufsliste im Laden auch ohne Netz funktioniert,
- (Nutzer, P12) Mahlzeiten mit Uhrzeit, Einkauf und Sondertermine im eigenen Kalender stehen und Smutje vor Geburtstagen, Weihnachten oder einer Mitbringparty rechtzeitig Passendes vorschlägt,
- niemand außerhalb des Haushalts an die Daten kommt; Plan, Vorrat und Vorlieben liegen auch auf dem Server nur verschlüsselt. (Nutzer, P12) Schaltet der Haushalt eine Anbindung an Kalender oder Erinnerungen ein, geht nur der Umfang hinaus, den er gewählt hat,
- ein anderer Haushalt sein eigenes Smutje mit wenigen Befehlen aufsetzen kann.

## 2. Begriffe

| Begriff | Bedeutung |
| --- | --- |
| Haushalt | die Menschen, die gemeinsam planen; eine Installation von Smutje gehört genau einem Haushalt |
| Person | ein Mitglied der Crew mit Name, Ernährungsweise, „mag nicht“, „verträgt nicht“ und Lieblingsrezepten; nicht jede Person hat ein Konto. (Nutzer, P8) Je Rezept freiwillig eine Wertung: Sterne 1–3 und ein Mindestabstand in Tagen; plant P9 |
| Konto | Anmeldung einer Person (Anmeldename, Passwort), Rolle `admin` oder `member` |
| Rezept | ein Gericht mit Titel, Grundmenge, Zutaten, Zubereitungsschritten, Zeiten, Schlagworten, Quelle und Prüfstatus |
| Grundmenge | wofür die Mengen eines Rezepts gelten: **je Person** (Vorgabe) oder eine **feste Menge** wie „1 Springform (26 cm)“ oder „24 Stück“ (Kuchen, Plätzchen, Brot); ADR-010 |
| Personenfaktor | womit Mengen je Person malgenommen werden: bis 5 Personen die Personenzahl, jede weitere zählt 0,8 (6 → 5,8; 10 → 9); Einstellung |
| Zutat | eine Zeile eines Rezepts: Menge (auch als Spanne), Einheit, Name, wie geschrieben, Lebensmittel, Hinweis (z. B. „gehackt“), Gruppe (z. B. „Für die Soße“) |
| Einheit | eine feste Liste (§6); Gramm und Kilogramm sowie Milliliter, Liter, TL und EL lassen sich ineinander umrechnen, die übrigen nicht; über die Maße eines Lebensmittels auch Masse ↔ Volumen und Stück, Zehe, Bund, Scheibe ↔ Masse (ADR-057) |
| Zu prüfen | Status `review`: aus der Sammlung, vom Kurzbefehl oder ohne KI aufbereitet; Hinweise sagen, was zu prüfen ist |
| Freigegeben | Status `approved`: nach Prüfung durch einen Menschen; im Editor angelegte Rezepte sind es gleich |
| Hinweis | eine Prüfnotiz am Rezept (`reviewNotes`): Feld, Art (unleserlich, unsicher, fehlt, Duplikat, Menge geschätzt, KI-Ausfall, sonst) und Text |
| Sammlung | die bestehende Rezeptsammlung des Nutzers (OCR-PDFs), aus der der Grundbestand entsteht; nur in `privat/sammlung/` |
| Erfassung | eine Claude-Sitzung, die PDFs der Sammlung nach `docs/SAMMLUNG.md` in Erfassungsdateien überträgt |
| Wochenplan | welches Rezept (oder welcher freie Eintrag) an welchem Tag zu welcher Mahlzeit, für wie viele Personen (bei fester Menge: welches Vielfache) |
| Mahlzeit | ein Platz im Tag; Vorgabe Frühstück, Mittag, Abend, als Einstellung änderbar. (Nutzer, P8) Je Mahlzeit, ob sie geplant wird, und eine Uhrzeit mit Wunschfenster und spätestem Zeitpunkt (z. B. Abend 18–19 Uhr, nicht nach 19 Uhr); plant P9. (Nutzer, P12) Jeder Plan-Eintrag hat eine Uhrzeit (Vorgabe aus der Mahlzeit) und eine Dauer, damit er ein eigener Kalendertermin sein kann |
| Kalender | (Nutzer, P12) Ansicht in Smutje mit Plan-Einträgen, Einkauf und Sonderterminen nach Datum und Uhrzeit; dort wird auch die Woche geplant. (Nutzer, P13) Teil von „Plan“ mit den Ansichten Woche und Monat (T1) |
| Einkaufstermin | (Nutzer, P13) Tag, Uhrzeit und Dauer zum Einkaufen, auf Wunsch jede Woche; getrennt vom Einkaufszettel (Art `shopping-trip`, T1) |
| Sondertermin | (Nutzer, P12) ein besonderer Tag des Haushalts: Geburtstag, Feiertag, Feier, Mitbringparty oder eigener; vom Haushalt eingestellt, Feiertage je Bundesland berechnet. (P13) Geburtstag als Feld an der Person, eigene als Art `occasion`, dazu Termine eines abonnierten Kalenders (T3, T5) |
| Anlass | (Nutzer, P12) Art eines Sondertermins mit Schlagworten und Vorlauf in Tagen (z. B. Weihnachten → `plaetzchen`, `festessen`); macht Vorschläge in der Woche davor oder am Tag. (P13) Anlassarten sind Einstellungen mit Startwerten (T3, T4) |
| Abo-Link | (Nutzer, P12) geheime, widerrufbare Adresse, unter der eine Kalender-App die Termine von Smutje abonniert; nur lesen. (P13) Schlüssel der Vorlage `calendar-feed` mit gewähltem Umfang (T2) |
| Anbindung | (Nutzer, P12) Abgleich mit einem fremden Dienst: Google Kalender, CalDAV (iCloud, Nextcloud …), Google Tasks, Apple Erinnerungen über Kurzbefehl; je einzeln eingeschaltet, Vorgabe aus, Umfang wählt der Haushalt. (Nutzer, P13) Abgleich höchstens stündlich; Änderungen von außen kommen als Vorschlag (T5–T9) |
| Lebensmittel | das, was Zutat, Vorrat und Saison verbindet (z. B. „Zwiebel“), mit Schreibvarianten, Abteilung, Saisonmonaten und Ernährungsart; Katalog im Repository |
| Abteilung | Gruppe der Einkaufsliste, wie im Laden (Obst, Gemüse, Kühlregal …); nicht zu verwechseln mit dem Lagerort zu Hause (ADR-016) |
| Haushaltsartikel | (Nutzer, P29) Drogerie-, Haushalts- und Gartenartikel (Zahnpasta, Toilettenpapier, Blumenerde): ein Lebensmittel mit Merkmal `household`, mit Schreibvarianten und Abteilung, ohne Saison, Ernährungsart und Ablaufdatum; nur für Vorrat, Einkauf, Produkte und Läden, nie in Rezepten, Vorschlägen, KI-Planung oder MCP (D1, D2, ADR-049) |
| Laden | ein Supermarkt oder Händler des Haushalts mit Sortiment und Laufweg; sortiert die Einkaufsliste (L1, ADR-014) |
| Vorrat | was im Haushalt da ist: Name, Lebensmittel, Menge, Einheit, Lagerort, optional Verfallsdatum |
| Produkt | (Nutzer, P7) ein Lebensmittel in der Packung, wie der Haushalt es kauft (z. B. Spaghetti, 500 g), mit aktuellem Preis (K1, ADR-012). (Nutzer, P14) Hat einen oder mehrere Strichcodes; ein gescanntes Produkt darf zuerst nur Code und/oder Name haben und wird später zugeordnet |
| Strichcode | (Nutzer, P14) EAN-13 oder EAN-8 auf der Packung, auch als GTIN in einem QR-Code (GS1 Digital Link); immer Ziffern als Zeichenkette; die Datenbank des Haushalts lernt jeden Code einmal, auf Wunsch mit Hilfe von Open Food Facts (per Knopf); V3, V5, V6 |
| Korb | (Nutzer, P14) was im Laden gescannt in den Einkaufswagen kam; liegt auf dem Gerät, auch ohne Netz, und geht erst nach Prüfung und Bestätigung beim Verlassen des Ladens in den Vorrat; V4 |
| Erfassen | (Nutzer, P14) Bestandsaufnahme des Vorrats zu Hause, vor allem einmal zu Beginn; mit Scan oder von Hand; zählt nicht als Kauf; je Lagerort, nur mit Verbindung; V8 |
| Einlagern | (Nutzer, P14) Neues, das nicht schon über den Korb gebucht ist (z. B. Spontankäufe), zu Hause in den Vorrat aufnehmen; zählt als Kauf; derselbe Vorgang wie der Korb, auch ohne Netz; V3, V4 |
| Preis | (Nutzer, P7) der aktuelle Preis eines Produkts, schnell änderbar; jede Änderung bleibt mit Datum im Verlauf; ein Preis je Produkt, nicht je Laden (K1) |
| Kauf | (Nutzer, P7) ein Eintrag der Einkaufsliste, der als gekauft in den Vorrat ging; Grundlage der Auswertung (K1, E3) |
| Immer da | ein Vorrat ohne Menge (Salz, Öl, Gewürze), der nie auf die Einkaufsliste kommt |
| Lagerort | Vorgabe Kühlschrank, Tiefkühler, Vorratsschrank, als Einstellung änderbar |
| Verfallsdatum | Mindesthaltbarkeits- oder Verbrauchsdatum eines Vorrats; „läuft bald ab“ gilt ab einer einstellbaren Zahl von Tagen vorher (Vorgabe 3) |
| Saison | Monate, in denen ein Lebensmittel in Deutschland frisch geerntet wird; eigene Tabelle im Katalog |
| Einkaufsliste | aus dem Wochenplan berechnete Zutaten abzüglich Vorrat, nach Abteilung, plus freie Einträge; jeder Eintrag hat einen Status: geplant, gekauft, nicht gekauft, verworfen (ADR-017) |
| Vorschlag | ein Rezept, das Smutje für einen freien Platz anbietet, passend zu Vorrat, Verfallsdatum, Saison und Crew |
| Planungsart | (Nutzer, P8) vollautomatisch, einzelne Tage, von Hand mit Vorschlägen oder ad hoc umplanen; plant P9 |
| Kochnotiz | (Nutzer, P8) was der Haushalt nach dem Kochen zu einem Rezept festhält: Notiz an einem Schritt oder Freitext; über einen Chat mit KI, die Änderungen nur vorschlägt; plant P9 |
| Import | ein Rezept aus einer Quelle übernehmen: Link, Foto, Freitext, Mela-Export |
| Austauschformat | das JSON-Format für Rezepte, in das alle Importe übersetzen und das der Export schreibt (§6) |
| Command | eine Änderung an den Daten, mit Protokolleintrag; lässt sich rückgängig machen |
| Bereich | ein Teil der Daten, den das Gerät als Ganzes abgleicht: Rezepte, Plan, Einkauf (ADR-017) |
| Abgleich | ein Bereich wird auf Knopfdruck vom Server geholt; ungesendete Änderungen gehen dabei zuerst hinaus (ADR-017) |
| Stand | Zeitpunkt des letzten Abgleichs eines Bereichs auf diesem Gerät |
| Schnittstelle | Zugang ohne Weboberfläche, z. B. für Kurzbefehle auf dem iPhone oder später MCP |
| Einrichtungscode | einmaliger Code im Protokoll des Servers, mit dem das erste Konto angelegt wird |

Die Begriffe dieser Tabelle gelten überall: in Code, Oberfläche und Handbuch.

## 3. Zielplattformen & Auslieferung

| Ziel | Ergebnis | Einsatz |
| --- | --- | --- |
| Web-App | `dist/` (statische Dateien und Service Worker `sw.js`) | iPhone, iPad, Mac und Computer, Android-Telefon |
| Server-Teil | `dist-server/main.js` und `dist-server/cli.js`, ein Container mit Node 26 (ADR-003) | Datenbank, Anmeldung, KI-Aufrufe, Schnittstelle; liefert auch `dist/` aus |
| Schnittstelle | HTTP-Endpunkte unter `/api/` | Weboberfläche; Kurzbefehle auf dem iPhone mit eigenen Schlüsseln (S1, S2, ADR-032); (Nutzer, P6b) MCP für externe KI-Assistenten: (P17) `POST /api/mcp`, zustandslos, nur mit Schlüssel der Vorlagen `assistant-read` und `assistant-propose` (Z1–Z5, ADR-036); (Nutzer, P30) oder mit einer Verbindung per OAuth, die nur lesen darf (Z6, Z7, ADR-052) |

- **Browser-Matrix:** Chrome, Firefox und Safari am Rechner, iPad (Safari), iPhone (Safari), Android-Telefon (Chrome). Was hier steht, wird in den Browser-Tests abgedeckt.
- **Ausgaben:** nur eine, geschützt; keine öffentliche Ansicht.
- **Ohne Netz (ADR-017):** Die App liegt nach dem ersten Aufruf im Cache des Geräts und startet auch ohne Verbindung. Auf dem iPhone gehört sie auf den Home-Bildschirm; nur dort bleiben die Daten sicher erhalten, denn Safari löscht sonst Website-Daten nach 7 Tagen ohne Nutzung.
- **Selbst betreiben (ADR-006):** Jeder Haushalt betreibt seine eigene Installation: Docker auf einem Server, NAS oder Raspberry Pi oder direkt mit Node 26. Die Konfiguration kommt nur aus Umgebungsvariablen (§10). Name und Adresse der eigenen Installation stehen in `deploy.md`, nie im Repository.

## 4. Tech-Stack

Alle Pakete: aktuelle stabile Version zum Projektstart, **exakt gepinnt**. Bei Lizenzen außerhalb von MIT/ISC/BSD/Apache-2.0 vorher fragen. Smutje selbst steht unter AGPL-3.0-or-later (ADR-006).

| Bereich | Standard | Begründung |
| --- | --- | --- |
| Sprache / Build | TypeScript (strict), Vite | Modern, schnell, sauberer Produktions-Build; Vite bündelt auch den Server (`--ssr`) |
| Paketmanager | pnpm mit `minimumReleaseAge` ≈ 7 Tage | Blockiert Build-Skripte von Abhängigkeiten; schützt vor frisch kompromittierten Paketen |
| UI | Svelte 5 | Kleine Bundles, wenig Laufzeitcode |
| Tests | Vitest, Playwright | Unit-, Integrations- und Browser-Tests inkl. WebKit und Geräte-Emulation |
| Lint / Format | ESLint (typescript-eslint strict-type-checked), Prettier | `--max-warnings 0` |
| Lizenzen | `pnpm licenses list --json` + Prüfskript mit Allowlist | Keine Zusatzabhängigkeit |
| Schrift | Systemschrift des Geräts (`system-ui`), nichts eingebettet | Lädt nichts aus dem Netz, keine Lizenz nötig; auf dem iPhone die Apple-Schrift |
| Server | Node.js 26, `node:http` mit eigenem kleinem Router (ADR-003) | Keine Abhängigkeit, gleiche Sprache wie die Oberfläche |
| Datenbank | SQLite über `node:sqlite`, eine Datei, WAL (ADR-003) | Eingebaut, kein Bauskript, Sicherung und Umzug als Datei |
| Prüfung | `zod` 4.6.7 (ADR-003) | Eine Quelle für Typen, Prüfung und das JSON-Schema der KI |
| Passwörter | `scrypt` aus `node:crypto` (ADR-004) | Eingebaut |
| Verschlüsselung | AES-256-GCM aus `node:crypto` mit Pflicht-Schlüssel `SMUTJE_DATA_KEY` für Plan, Vorrat, Einkaufszettel und Personen (ADR-007) | Eingebaut; Datei und Sicherungen allein verraten nichts Persönliches |
| KI | Schnittstelle nach dem Muster von OpenAI, Vorgabe OpenRouter, nur vom Server aus; Anbieter, Schlüssel und Modell als Einstellung in der App, Deckel 5 € im Monat (ADR-005, ADR-029) | ein Schlüssel für verschiedene Modelle |

**Bewusst nicht gewählt:**

- Daten nur im Browser jedes Geräts: Der Haushalt soll überall denselben Stand sehen (ADR-002).
- Fremde Rezept- oder Cloud-Dienste als Datenablage: Die Daten bleiben auf dem eigenen Server.
- KI-Aufrufe direkt aus dem Browser: Der Schlüssel darf das Gerät nicht erreichen.
- Push-Dienste und Hintergrund-Sync des Browsers: fremdes Netzwerkziel bzw. Laden ohne Knopfdruck (ADR-017). Bibliotheken für den Service Worker (z. B. Workbox): neue Abhängigkeit für wenige Zeilen.
- PHP für klassischen Webspace, `better-sqlite3`, PostgreSQL, Web-Frameworks für den Server (ADR-003).
- Eingebettete Schrift: Sie bringt keinen Gewinn, der eine Lizenzausnahme rechtfertigt.

## 5. Architektur

### Schichten

```
domain                  reine Fachlogik, Schemas und Typen (zod), Schnittstellen der Adapter (ports.ts)
    ↓
storage · importers     Adapter nach außen: SQLite mit Verschlüsselung; Rezeptseiten, Mela, KI. Alles Eingehende wird geprüft.
    ↓
app                     Anwendungsfälle, Commands, Rückgängig
    ↓
server · ui             HTTP-Server und Befehle (verdrahtet Adapter und app) · Oberfläche, Texte in i18n
```

- Importe nur in Pfeilrichtung. Gleichrangige Schichten importieren einander nicht. `eslint/layers.js` erzwingt das, `eslint/layers.test.ts` prüft die Regel selbst. Rangfolge: `domain` 0, `storage` und `importers` 1, `app` 2, `server` und `ui` 3 (Schritt 1).
- **`ui` importiert nur `domain`.** Die Oberfläche spricht mit dem Server nur über HTTP (`src/ui/api/`). So gelangt kein Server-Code in den Browser.
- **`domain` importiert kein Paket außer `zod`** (Tests zusätzlich `vitest`). Sie kennt weder DOM noch Framework, weder Node noch Uhr, und ist vollständig getestet.
- **Adapter:** `domain` beschreibt ihre Schnittstellen (`src/domain/ports.ts`), `storage` und `importers` setzen sie um, `app` kennt nur die Schnittstellen, `server` verdrahtet alles. Weboberfläche, Kurzbefehl und ein späterer MCP-Zugang rufen dieselben Anwendungsfälle auf. (P17) Was an eine externe KI geht, bauen schmale Sichten in `src/app/assistant/`; der MCP-Verteiler liegt in `src/server/mcp/` und hat keine Fachlogik (ADR-036).
- **Zeit, Zufall, Kennungen** kommen als Parameter in `app` und `domain` (`ctx.now`, `ctx.newId`, Startwert). Erzeugt werden sie nur in `server` (`new Date()`, `crypto.randomUUID()`).

### Datenfluss

Eingabe → HTTP → Command in `app` → Prüfung gegen das Schema → Storage-Adapter (Transaktion mit Versionsprüfung, Protokolleintrag) → Antwort mit neuer Version und laufender Nummer → das Gerät aktualisiert das betroffene Dokument in seiner Kopie.

- **Eine Quelle der Wahrheit:** die SQLite-Datenbank auf dem Server. Jedes Gerät hält eine Kopie je Bereich zum Anzeigen, geholt nur auf Knopfdruck (ADR-017). Abgeleitetes (Einkaufsliste, Mengen für n Personen, „läuft bald ab“, „hat Saison“, Ernährungsart eines Rezepts) wird mit Funktionen aus `domain` berechnet, nicht gespeichert.
- **Commands:** Jede Änderung ist ein Command mit Namen (z. B. `recipe.update`). Seine Dokumentänderungen laufen in einer Transaktion und stehen mit Zustand davor und danach im Protokoll `changes`. Ein Import oder eine Sammeländerung ist ein Command, also ein „Rückgängig“.
- **Rückgängig/Wiederholen:** `POST /api/undo` mit der laufenden Nummer schreibt den Zustand davor zurück, als neuer Command `undo`, nur wenn sich die Dokumente seitdem nicht geändert haben (sonst `409`). Wiederholen ist das Rückgängigmachen dieses `undo`. Die Oberfläche merkt sich die Nummern der eigenen Commands der Sitzung.
- **Gleichzeitige Änderungen:** Jedes Dokument trägt eine Versionsnummer, beginnend bei 1. Ein Command nennt die gelesene Version; weicht sie ab, antwortet der Server `409` mit der aktuellen Version, und die Oberfläche zeigt „Inzwischen geändert“ mit „Neu laden“. Nichts wird still überschrieben.
- **Abgleich der Geräte (ADR-017):** nur auf Knopfdruck, je Bereich. Eine leise Abfrage zeigt, was auf dem Server neu ist, lädt aber nichts (unten).

### Offline auf dem Gerät (ADR-017)

- **App im Cache:** Ein eigener Service Worker (`src/ui/sw/sw.ts`, gebaut als `dist/sw.js`) legt beim Installieren alle Dateien des Builds in den Cache `smutje-<version>`. Seiten kommen als `index.html` aus dem Cache, Dateien unter `/assets/` ebenso. `/api/` geht nie durch den Cache. Er wird nur im Produktions-Build registriert.
- **Neue Version:** wird im Hintergrund geladen und wartet. Die App zeigt „Eine neue Version von Smutje ist da“ mit „Jetzt laden“; erst dieser Tipp aktiviert sie (Nachricht `activate-update`, dann neu laden). Nie von selbst.
- **Speicher:** IndexedDB `smutje`, unverschlüsselt (Nutzer), mit `meta` (Gerätekennung, Konto, letzter Kontakt, eigene `tx`), `areas` (Schnappschuss je Bereich mit `seq` und Stand) und `pending` (ungesendete Änderungen). Ein Bereich wird in einer Transaktion als Ganzes ersetzt, erst nach der Prüfung gegen das Schema; bei jedem Fehler bleibt der alte Stand. Gespeichert ist eine Änderung erst nach `oncomplete`.
- **Bereiche:** `recipes` (Rezepte mit Lebensmitteln), `plan` (Plan-Einträge, W1), `shopping` (Zettel, Ereignisse, Läden, Personen, E1–L1), `pantry` (Vorrat und Produkte, V1, K1). Die Auswertung ist kein Bereich und braucht Verbindung. Jeder hat seinen Knopf und seinen Stand; die Einstellungen kommen mit jedem Schnappschuss (`GET /api/sync/<bereich>`), die Lebensmittel mit dem der Rezepte (ADR-022). Ohne Knopfdruck holt das Gerät nichts. Ausnahmen, beide vom Nutzer ausgelöst: nach der Anmeldung auf einem leeren Gerät einmal alles; nach eigenem Speichern, Löschen oder Rückgängig nur das Betroffene.
- **Leise Abfrage:** jede Minute, solange die App sichtbar ist und Netz hat, dazu bei Rückkehr in die App und beim Ereignis `online`: `GET /api/changes?since=<kleinste seq der abgeglichenen Bereiche>`, Zeitlimit 5 s, höchstens 3 Seiten. Daraus rechnet `summarizeChanges` je Bereich die Zahl der geänderten Dokumente und ihre Kennungen, ohne eigene `tx`. Angezeigt wird „{n} neu auf dem Server“, bei der Einkaufsliste zusätzlich die Warnung am betroffenen Artikel. Fehler bleiben still; nur die Anzeige „Ohne Verbindung“ erscheint.
- **Kontakt und Sperre:** Jede erfolgreiche Antwort mit Sitzung ist Kontakt. Nach 14 Tagen ohne Kontakt (`deviceDataLocked`) ist die Ansicht gesperrt; `pending` bleibt. Die Sitzung gilt 14 Tage und verlängert sich bei Benutzung.
- **Offline ändern:** nur Statuswechsel der Einkaufsliste, (Nutzer, P15, ADR-028) Körbe: Korb im Laden und Einlagern zu Hause, und (Nutzer, P22) Einträge der Einkaufsliste aufschreiben (ADR-043). Ein Korb liegt als Ganzes in `pending` (`basketId`, Zeilen mit `eventId`, Code oder Produkt, Menge, Lagerort, Haltbar bis, Foto), lässt sich bis zum Senden zurücknehmen und wird beim Senden in **einem** Command gebucht, idempotent über `basketId` und `eventId`. Neue Produkte vom Gerät tragen bis dahin die `eventId` ihrer ersten Zeile; der Server vergibt die echte Kennung und legt bei gleichem Code zusammen. Höchstens 5 ungesendete Körbe und 10 Fotos je Gerät. Für die Einkaufsliste gilt: Sie landen sofort in `pending` und gehen erst mit dem Knopf des Bereichs hinaus: als Ereignisse `{ eventId, basedOn, status, at }`, in einem Paket, idempotent über `eventId`. Gelöscht wird auf dem Gerät erst nach der Bestätigung. Den eigenen, ungesendeten Wechsel kann man frei zurücknehmen. Ein aufgeschriebener Eintrag wartet als eigene Änderung (`smutje.shopping-add`, mit dem Schlüssel der Zeile) und geht beim Senden nach den Körben und vor den Ereignissen über `POST /api/shopping/lists/:id/lines` ohne `version` hinaus, idempotent über den Schlüssel; gibt es einen neuen Zettel, wird er abgelehnt und gemeldet (ADR-043). (Nutzer, P23) Ein wartendes „gekauft“ kann `toPantry: false` tragen; das setzt der Nutzer in der Zusammenfassung vor dem Senden (ADR-046). Der **Kochmodus** liest Rezept, Vorrat und Plan vom Gerät, die Häkchen liegen in `meta` (`DeviceMeta.cooking`); „Gekocht“ braucht Verbindung und ist keine wartende Änderung (ADR-045).
- **Konflikt:** zwei Ereignisse mit demselben `basedOn`. Beide bleiben mit Zeitstempel und Person erhalten, der Eintrag trägt eine Warnung, bis jemand auflöst. Entschieden wird nach `basedOn`, nie nach der Uhr.
- **Alte App, neuer Server:** Passt eine Antwort nicht zum Schema, steht „Diese App-Version passt nicht mehr zum Server“; die Daten auf dem Gerät bleiben. Endpunkte, die ungesendete Änderungen annehmen, verstehen ältere Formate weiter.

## 6. Datenmodell

Die Schemas stehen in `src/domain/model/schema.ts` (zod). Die Typen werden daraus abgeleitet (`z.infer`), nicht von Hand doppelt geschrieben. Alle Objekte sind streng: Unbekannte Felder werden abgelehnt. Grenzen stehen in Klammern.

**Grundtypen:** `Id` = UUID-Zeichenkette (vergibt der Server) · `FoodId` = Kürzel aus `a–z`, `0–9`, `-` (1–60), z. B. `zwiebel` · `LocalDate` = `JJJJ-MM-TT` · `Timestamp` = ISO 8601 in UTC · `UnitCode` = eine der Einheiten unten.

**Einheiten** (`src/domain/model/units.ts`):

| Code | Familie | in Grundeinheit |
| --- | --- | --- |
| `g`, `kg` | Masse | 1 g, 1000 g |
| `ml`, `l`, `tl`, `el` | Volumen | 1 ml, 1000 ml, 5 ml, 15 ml |
| `stueck`, `zehe`, `bund`, `scheibe`, (K10) `zweig`, `blatt`, `stange` | Anzahl, je eigene | über das Gewicht je Lebensmittel (`measures.gPerUnit`, ADR-057, ADR-072) |
| `prise`, `dose`, `packung`, `becher`, `flasche`, `tasse`, `handvoll` | Anzahl, je eigene | nicht umrechenbar (Packungen über den Inhalt eines Produkts, ADR-048) |

**Einheit beim Rechnen** (P57, ab K11, ADR-073): Eine Zutat oder ein Vorratseintrag ohne Einheit zählt in der Einheit aus einem Wort im Namen („Knoblauchzehen“ → `zehe`, „Knolle Knoblauch“ → `stueck`), sonst in `measures.bare` des Lebensmittels (Knoblauch `zehe`), sonst als `stueck`. Ohne Lebensmittel bleibt sie ohne Einheit. Gespeichert wird, wie geschrieben. Auf dem Zettel steht ein Lebensmittel in `measures.buy` (Knoblauch Knolle, Kräuter Bund), wenn jeder Bedarf dorthin umrechenbar ist; das ganze Stück heißt nach `measures.piece` („Knolle“, „Kopf“).

| Objekt | Felder |
| --- | --- |
| **Ingredient** (Zutat) | `amount?` (> 0, ≤ 100 000) · `amountMax?` (≥ `amount`, nur mit `amount`) · `unit?` · `name` (1–200, wie geschrieben) · `foodId?` · `note?` (≤ 200) · `group?` (≤ 100) |
| **RecipeSource** | `kind`: `link` · `mela` · `photo` · `text` · `editor` · `pdf` · `url?` (http/https, ≤ 2000) · `key?` (≤ 200, Schlüssel für wiederholten Import) |
| **RecipeBasis** (Grundmenge) | `{ kind: 'person' }` (Mengen für eine Person) · `{ kind: 'fixed', amount (> 0, ≤ 1000), unit (1–40, z. B. „Springform (26 cm)“) }` |
| **ReviewNote** (Hinweis) | `path` (≤ 200, `''` = ganzes Rezept) · `code`: `unreadable` · `uncertain` · `missing` · `duplicate` · `basis` · `ai-failed` · `other` · `text?` (≤ 500) |
| **RecipeDraft** (Rezept ohne Kennung, Austauschformat) | `title` (1–200) · `basis` · `sourceServings?` (ganz, 1–100; Personenzahl des Originals, nur zur Information) · `ingredients` (≤ 200; bei `person` Mengen für eine Person, ungerundet) · `steps` (≤ 100, je 1–5000) · `prepMinutes?`, `cookMinutes?`, `totalMinutes?` (ganz, 0–10 000) · `tags` (≤ 30, je 1–40, ohne Doppelte) · `notes?` (≤ 10 000, aus dem Import) · `source` · `reviewNotes` (≤ 50) · (P9, N1) `stepNotes?` (≤ 100 × `{ step` (Index, < Zahl der Schritte) `, text` (1–2000) `}`, je Schritt höchstens eine) · `kitchenNotes?` (1–20 000, „Unsere Notizen“; bleibt bei erneutem Import) |
| **Recipe** | `RecipeDraft` + `id` + `status`: `review` · `approved` |
| **PlanEntry** | `id` · `date` · `mealId` · `recipeId?` · `text?` (≤ 200; `recipeId` oder `text` muss da sein) · `persons` (ganz, 1–100) · `multiple?` (0,25–20, nur bei fester Menge) · `cooked` · (P9, M1) `time?` (`HH:MM`, Vorgabe Beginn der Mahlzeit) · `minutes?` (5–600, Vorgabe Länge des Fensters) · `personIds?` (≤ 20; wer mitisst, fehlt = alle Personen) · `origin?` `manual` · `auto` (fehlt = `manual`; nur `auto` darf Umplanen bewegen) · (M4) `leftoverId?` (Rest aus dem Vorrat; dann `text` „Rest von …“ und nie `recipeId`) |
| **PantryItem** (Vorrat) | `id` · `name` (1–200) · `foodId?` · `amount?` (> 0) · `unit?` · `locationId` · `bestBefore?` · `staple?` (bis V10 „immer da“, seit V10 ohne Wirkung, wird beim Start entfernt; ADR-053) · `productId?` (K1) · (P15) `photoId?` (V7) · `leftover?` `{ recipeId, portions }` für „Rest von <Rezept>“, dann ohne Menge (V9) |
| **Product** (Produkt, K1) | `id` · `name` (1–200) · `foodId?` · `eans` (≤ 10, je 8–14 Ziffern als Zeichenkette, ohne Doppelte; ein Code gehört zu höchstens einem Produkt) · `pack?` (`amount` > 0, `unit` außer `packung`) · `prices` (≤ 200 × `{ at, by, cents }`, neuester zuletzt; der aktuelle Preis ist der letzte; Beträge in ganzen Cent) · (P15) Codes in Normalform (`parseScan`, V3) · `lookup?` `{ at, source: 'off' }` (V6) |
| **Photo** (Foto, P15, V7) | `id` · `mime` `image/jpeg` · `base64` (Bild höchstens 1 MB, längste Seite höchstens 1024 px, ohne Metadaten) · `width` · `height`; nie in einem Schnappschuss, nur über `photoId` |
| **PantryWaste** (Weggeworfenes, P15, V9) | `id` · `date` · `name` · `foodId?` · `productId?` · `amount?` · `unit?` · `portions?`; für eine spätere Auswertung |
| **Purchase** (Kauf, K1, E3) | `id` (bei Käufen aus der Einkaufsliste die `eventId`) · `date` · `name` · `foodId?` · `productId?` · `amount` · `unit?` · `packs?` · `totalCents?` · `origin`: `shopping` · `basket` · `stock-in` |
| **ShoppingList** (Zettel, E1) | `id` · `createdAt` · `from` · `to` · `lines` (≤ 500 × Zeile: `key` · `name` · `foodId?` · `amount?` · `unit?` · `productId?` · `productName?` · `pack?` · `packs?` · `unitPriceCents?` · `aisle` · `inPantry` · `manual` · `recipeIds`) |
| **ShoppingEvent** (Statuswechsel, E1) | `id` (= `eventId`, vom Gerät) · `listId` · `key` · `basedOn` (`null` beim ersten) · `resolves?` · `status`: `planned` · `bought` · `not-bought` · `discarded` · `again?` · `storeId?` (L1) · (Nutzer, P23) `toPantry?` (nur `false`, nur bei `bought`: Kauf ja, Vorrat nein; E8, ADR-046) · `at` (Uhr des Geräts) · `by?`, `receivedAt?` (setzt der Server) |
| **Store** (Laden, L1) | `id` · `name` (1–60) · `aisleOrder` (Abteilungen, ohne Doppelte) · `foodIds` (≤ 2000, „kaufe ich hier“) · (Nutzer, P40; L2, ADR-063) Die Einkaufsliste teilt jede Zeile einem Laden zu, berechnet, nicht gespeichert: Handwahl („Anderswo planen“, Ereignis `planned` mit `storeId`; `storeId: null` heißt „kein Laden“), sonst der gewählte Laden, wenn er das Lebensmittel führt, sonst der erste andere nach dem Alphabet, sonst „Überall“. Preise zählen nicht. |
| **Person** | `id` · `name` (1–60) · `diet`: `all` · `pescetarian` · `vegetarian` · `vegan` · `dislikes` (FoodId, ≤ 100) · `intolerances` (FoodId, ≤ 100) · `favorites` (Id, ≤ 500) · (P13, T3) `birthday?` · (Nutzer, P40; M10, ADR-059) `avoidGroups?` (≤ 30 × `{ group: AllergenCode, except: FoodId[] (≤ 100) }`) · (Nutzer, P40; M13) `sex?`: `f` · `m` · `activity?`: `low` · `mid` · `high` (PAL 1,4 · 1,6 · 1,8); das Alter kommt aus dem Geburtsjahr |
| **Rating** (Wertung, P9, M2) | `id` · `personId` · `recipeId` · `stars?` (1–3: 1 mag ich nicht, 2 ab und zu, 3 Lieblingsessen) · `minDays?` (0–365, Mindestabstand, weiche Regel); mindestens eines; je Person und Rezept höchstens eine |
| **PlanProposal** (Vorschlag, P9, M4) | gespeichert als `{ id, createdAt, proposal, entryVersions }`; `proposal` im Format `smutje.plan-proposal` Version 1: `source` `planner` · `ai` · `external` · `comment?` (≤ 2000) · `changes` (1–100 × `add { date, mealId, recipeId? | text?, leftoverId?, persons?, personIds?, time?, reasons?, reason? }` · `move { entryId, date, mealId, … }` · `remove { entryId, … }`); offen höchstens 14 Tage (ADR-019) |
| **Food** (Lebensmittel) | `id` (FoodId) · `name` (1–60) · `synonyms` (≤ 30, je 1–60) · `aisle` · `season` (Monate 1–12, aufsteigend, ohne Doppelte; leer = keine Saison; Ernte im Freiland in Deutschland) · `available` (Monate 1–12, aufsteigend, ohne Doppelte, mindestens einer; im Laden zu bekommen; enthält alle Monate von `season`; ADR-022) · `diet`: `vegan` · `vegetarian` · `fish` · `meat` · (P6a, I3) `learned?` (≤ 200, je 1–60; gelernte Schreibvarianten des Haushalts, normalisiert; bleibt bei „Auf Vorgabe zurücksetzen“) · (V10) `keep?` `{ min?, unit? }` („Darf nie leer sein“, Mindestmenge mit Einheit oder ohne; Packungseinheit zählt nur geschlossene Packungen, über alle Lagerorte; ADR-053) · `locationId?` (eigener Lagerort, sonst aus der Abteilung; beide bleiben bei „Auf Vorgabe zurücksetzen“) · (P38, K5) `measures?` `{ gPerMl?, gPerUnit?: { stueck?, zehe?, bund?, scheibe?, zweig?, blatt?, stange? }, bare?, buy?, piece?: { one, many } }` („1 ml wiegt … g“, „1 Stück wiegt … g“; `bare` eine Zähl-Einheit, `buy` `g`, `ml` oder eine Zähl-Einheit, `piece` je 1–20 Zeichen, ab K10; fehlt es, gelten die Startwerte über `measuresOf`, Getränke 1 g/ml; ADR-057, ADR-072, ADR-073) · (Nutzer, P40; M10, ADR-059) `allergens?` (AllergenCode, ohne Doppelte) |
| **Settings** | `meals` (1–6 × `{id, name}`; (P9, M1) dazu `planned` (Vorgabe `true`), `from?`, `to?`, `latest?` (`HH:MM`, `from ≤ to ≤ latest`), `cookMinutes?` (7 × 0–600, Mo–So; fehlt = keine Grenze)) · `weekStart` (1–7, 1 = Montag) · `soonDays` (0–30) · `locations` (1–20 × `{id, name}`) · `aiMonthlyBudgetEur` (0–100, 0 = KI aus; gesetzt auf der Seite „KI“, nur `admin`) · `householdPersons` (1–20) · `scaling`: `linearUpTo` (1–20), `extraPersonFactor` (0,1–1) · `currency` (drei Großbuchstaben, Vorgabe `EUR`, K1) · `ignoredTerms?` (≤ 200, normalisierte Begriffe, die der Import keinem Lebensmittel zuordnet, z. B. „wasser“; F2) · (P9) `unknownRecipeMinutes` (5–600, Vorgabe 45; M1) · `planWeights` (Gewichte der Vorschläge und des Umplanens, ganze Zahlen; M3, ADR-018) · `aiPlanning` (Vorgabe `false`; M6) · (P30) `health` (`on`, `meatMax`, `fishMin`, `fishMax`, `legumesMin`, `minGrams`; Vorgabe an, 2, 1, 2, 1, 30; nur `admin`; M8, ADR-051) |
| **AiConfig** (P6a, I1; verschlüsselt) | vier Dokumente der Art `ai-config`: `endpoint` `{ baseUrl }` (nur `https`, Vorgabe `https://openrouter.ai/api/v1`) · `key` `{ key, setAt }` · `models` `{ models` (≤ 1000 × `{ id, name, inputMicroUsdPerMTok, outputMicroUsdPerMTok, priceKnown, images }`) `, fetchedAt }` · `model` `{ modelId }` (Vorgabe `anthropic/claude-haiku-5.5`). Gesetzt nur in der App vom Konto `admin` (ADR-029); der Schlüssel geht nie an ein Gerät zurück. |
| **RecipeExchange** | `format`: `smutje.recipes` · `version`: `1` oder (P9, N1) `2` (geschrieben wird 2, mit `stepNotes` und `kitchenNotes`; 1 wird weiter gelesen; ADR-020) · `recipes`: `RecipeDraft & { id?, status? }` (≤ 5000) |

**Abteilungen** (`aisle`), in der Vorgabe-Reihenfolge (ein Weg durch den Laden, Tiefkühl am Ende; ADR-016): `obst`, `gemuese`, `kraeuter`, `backwaren`, `fleisch`, `fisch`, `kuehlregal`, `eier`, `trockenware`, `konserven`, `gewuerze`, `oele-saucen`, `backzutaten`, `suesses`, `getraenke`, (Nutzer, P29) `drogerie`, `haushalt`, `garten`, `tiefkuehl`, `sonstiges`. Kühlregal: im Laden gekühlt, bei höchstens 7–8 °C haltbar (Milchprodukte, Käse, Tofu, Fertigteig, frische Pasta, Wurst, Räucherfisch). Eigene Läden mit eigener Reihenfolge baut L1 (die Vorgabe oben gilt, wenn kein Laden gewählt ist).

**Vorgaben** (`defaultSettings`): Mahlzeiten `fruehstueck` „Frühstück“, `mittag` „Mittag“, `abend` „Abend“; (Nutzer, P9) nur der Abend wird geplant: Frühstück 07:30–08:00, Mittag 12:30–13:00, Abend 18:00–19:00, spätestens 19:00, Minuten zum Kochen Mo–Fr 45, Sa–So 90; Rezepte ohne Zeitangabe 45 Minuten; Gewichte der Vorschläge siehe §7; Wochenbeginn 1; `soonDays` 3; Lagerorte `kuehlschrank` „Kühlschrank“, `tiefkuehler` „Tiefkühler“, `vorratsschrank` „Vorratsschrank“; KI-Deckel 5; (Nutzer, P15) `openFoodFacts` aus, `leftoverDays` 3; (Nutzer) `householdPersons` 2; (Nutzer) `scaling` `{ linearUpTo: 5, extraPersonFactor: 0.8 }`. Die Namen sind Daten, die der Haushalt ändern kann, keine Oberflächentexte.

**Speicherform (ADR-003):** Tabelle `documents` (`kind`, `id`, `version`, `data` als JSON, `updated_at`, `updated_by`) für `recipe`, `plan-entry`, `pantry-item`, `person`, `settings`, (ab Schritt 7d) `food` und (P6) `product`, `purchase`, `shopping-list`, `shopping-event`, `store`, (P6a) `ai-config`, (P15) `photo`, `pantry-waste` und (P9) `rating`, `plan-proposal` und (P13) `shopping-trip`, `occasion`, `occasion-feed`, `connection`, `calendar-sync`, `calendar-change`. Das Protokoll `changes` hat `seq`, `at`, `by`, `command`, `kind`, `id`, `before`, `after`; (P6b, B1) Einträge älter als 30 Tage löscht der Server täglich. Konten, Sitzungen und Anmeldeversuche haben eigene Tabellen (ADR-004), ebenso (P6b, S1) die Schlüssel der Schnittstelle `api_keys` (`id`, `account_id`, `name`, `template`, `token_hash`, `hint`, `created_at`, `last_used_at`; nur der Hash, ADR-032; (P13, T2) `options` mit dem Umfang eines Kalender-Abos), dazu `meta` für den Prüfwert des Schlüssels und (P6a, I1) `ai_usage` (`month`, `calls`, `cost_micro_usd`) für den Verbrauch der KI je Kalendermonat, eine Zählung ohne Command. **Verschlüsselt (ADR-007):** Für `plan-entry`, `pantry-item`, `person`, `product`, `purchase`, `shopping-list`, `shopping-event`, `store`, `ai-config`, `photo`, `pantry-waste`, `rating`, `plan-proposal` und (P13) `shopping-trip`, `occasion`, `occasion-feed`, `connection`, `calendar-sync`, `calendar-change` stehen `documents.data` sowie `changes.before` und `changes.after` nur als `enc1.…` (AES-256-GCM, AAD `<kind>/<id>`) in der Datei. Kennungen, Versionen, Zeitpunkte, Rezepte und Lebensmittel bleiben lesbar. (Nutzer, P11) **Lebensmittel** (ADR-022): Der Katalog im Code (`src/domain/foods/catalog.de.ts`) ist die Vorgabe, die Datenbank die Wahrheit. Dokumente der Art `food` haben das Kürzel als Kennung. Beim Start legt der Server fehlende Lebensmittel der Vorgabe an (Command `food.seed`), auch neue aus Updates; Vorhandenes ändert kein Update. Je Lebensmittel setzt „Auf Vorgabe zurücksetzen“ den Wert der Vorgabe (`food.reset`). (P6b, F2) Eigene Lebensmittel des Haushalts bekommen ihre Kennung aus dem Namen und lassen sich löschen, solange nichts auf sie verweist; Lebensmittel der Vorgabe lassen sich nur zurücksetzen; gelernte Schreibvarianten stehen im Feld `learned` derselben Art (I3). **Auf dem Gerät** liegen Kopien in IndexedDB, unverschlüsselt (§5, ADR-017).

**Einkaufsliste (P6, ADR-013):** Der Nutzer erstellt den **Zettel** auf Knopfdruck aus den Plan-Einträgen eines Zeitraums, dem Vorrat und den Produkten; er wird als `ShoppingList` gespeichert und ändert sich nie von selbst („Zettel erneuern“ zeigt zuerst die Unterschiede). Freie Einträge sind Zeilen des Zettels (`manual`). Gespeichert werden außerdem die Ereignisse der Statuswechsel (ADR-017); der Status einer Zeile (`planned`, `bought`, `not-bought`, `discarded`) und ein Konflikt werden aus ihnen berechnet, die Zeile erkennt man an ihrem `key`. (Nutzer, P58; ab E18, ADR-074) **Ein Zettel, nie ersetzt:** Gibt es einen Zettel, gleicht „Zettel erstellen“ wie „Mit Plan abgleichen“ ihn nur ab, auch auf einen neuen Zeitraum (`reconcileLines`): eigene offene Zeilen und Zeilen im Konflikt bleiben immer; gekaufte Zeilen, die der Plan nicht mehr braucht, bleiben bei gleichem Zeitraum im Archiv und fallen bei neuem Zeitraum weg; braucht der Plan von Gekauftem mehr, ist die Zeile wieder offen (`openedAt`). Es gilt der zuletzt übernommene Zeitraum.

## 7. Fachlogik

Jede Regel hat einen automatisierten Test. Gleiche Eingaben ergeben dasselbe Ergebnis; das heutige Datum kommt immer von außen.

- **Mengen umrechnen** (ADR-010): Gespeichert wird je Person, genau. Angezeigt wird für `n` Personen mit Menge × `personFactor(n)`. `personFactor` ist `n` bis `linearUpTo` (5), darüber `5 + (n − 5) × extraPersonFactor` (0,8), auf 2 Stellen. Feste Mengen werden linear mit dem gewählten Vielfachen gerechnet. Die Vorgabe ist `householdPersons` (2). Erst beim Anzeigen wird gerundet (`scaleIngredients`): `g` und `ml` unter 10 auf ganze Zahlen, unter 250 auf 5, sonst auf 10; `kg` und `l` auf 0,05; alle anderen Einheiten und Mengen ohne Einheit unter 1 auf 0,25, sonst auf 0,5, mindestens 0,25. Spannen werden an beiden Enden umgerechnet. Zutaten ohne Menge bleiben, wie sie sind.
- **Einheiten:** Umgerechnet wird innerhalb von Masse oder Volumen und, über die Maße des Lebensmittels, zwischen ihnen und zu Stück, Zehe, Bund, Scheibe (ADR-057). Die Einkaufsliste rechnet auf die größte sinnvolle Einheit zurück (ab 1000 g → kg, ab 1000 ml → l).
- **Lebensmittel zuordnen:** zuerst feste Regeln (Normalisieren, Schreibvarianten, Einzahl, Wortende bei zusammengesetzten Wörtern; Schritt 7). Was offen bleibt, ordnet beim Import die KI zu, und der Nutzer sieht es in der Vorschau. (Nutzer, P6a) Reihenfolge: gemerkt (ganzer Text in `learned`) vor Regel vor KI; die Vorschau nennt die Herkunft. Jede ausdrückliche Korrektur in der Vorschau wird als Schreibvariante des Haushalts gemerkt und bei anderen Lebensmitteln entfernt; Vorschläge der KI und „keine Zuordnung“ werden nicht gemerkt. Kennungen der KI gelten nur, wenn sie in der Datenbank stehen (I3, ADR-031). (Nutzer, P18) Findet sich kein Lebensmittel, legt der Nutzer in der Vorschau sofort ein eigenes an; die KI schlägt dafür auf Knopfdruck Abteilung, Ernährungsart und Monate vor, nur anhand des Namens (F3). „Nie zuordnen“ in der Vorschau trägt den Begriff in `ignoredTerms` ein. Beim Speichern im Editor bleiben Zuordnungen erhalten, neue Zeilen ordnen die festen Regeln zu, ohne KI; „Noch zuordnen“ auf der Seite „Lebensmittel“ ordnet eine Zutat in allen Rezepten mit einem Command zu (F4).
- **Einkaufsliste:** fasst gleiche Lebensmittel mit umrechenbarer Einheit zusammen, zieht vorhandenen Vorrat ab und lässt „immer da“ weg. Was nicht umrechenbar ist (ohne Maß), steht getrennt mit dem Hinweis auf den Vorrat. (Nutzer, P7) Hat die Zeile ein Produkt mit Packung, rundet sie auf ganze Packungen auf („1 Packung (500 g)“); der Vorrat zeigt „2 Packungen (1 kg)“ berechnet aus Menge und Packung (K1). Stück, Zehe und ähnliche Zähleinheiten rundet die Einkaufsliste nach dem Summieren auf ganze Zahlen auf, die Rezeptansicht nicht (ADR-008). Sie ist für denselben Plan und Vorrat immer gleich und nach Abteilung geordnet. (Nutzer) Jeder Eintrag hat einen Status: geplant → gekauft oder nicht gekauft; nicht gekauft → verworfen oder zurück zu geplant (Kauf verschoben oder anderswo geplant). Die Wahl nach „nicht gekauft“ kann warten. Nur „verschoben“ führt zurück zu geplant (ADR-017). (Nutzer, P11) Artikel, die gerade nicht zu bekommen sind, tragen einen Hinweis „Gerade schwer zu bekommen“ (Farbe P6b).
- **„Läuft bald ab“:** `bestBefore − heute ≤ soonDays`; abgelaufen, wenn `bestBefore < heute`. **„Hat Saison“:** Monat von heute ∈ `food.season`. (Nutzer, P11) **„Ist zu bekommen“:** Monat des Tages ∈ `food.available` (`isAvailable`, ADR-022).
- **Vorrat nachführen (P6, ADR-011):** „Gekocht“ an einem Plan-Eintrag schlägt vor, die Zutaten vom Vorrat abzuziehen (der älteste Eintrag zuerst); der Nutzer ändert die Mengen und übernimmt mit einem Tipp, ein Command mit Rückgängig. „Gekauft“ ist auf dem Gerät nur ein Statuswechsel; **Senden** bucht auf dem Server in einem Command den Kauf und den Vorrat (Lagerort aus der Abteilung vorgeschlagen), nachdem die App gezeigt hat, was gebucht wird; Rückgängig nimmt alles zurück. „Eingeräumt“ als eigener Vorgang entfällt. Doppelkauf (zwei unabhängige „gekauft“): gebucht wird nur das zuerst empfangene; die Konfliktansicht bietet „Beide haben gekauft“. Der Kauf trägt die `eventId` als Kennung und wird so nie zweimal gebucht. (Nutzer, P14) Der Vorrat hat vier Quellen: Korb im Laden, Erfassen und Einlagern zu Hause, Verbrauch beim Kochen (mit Resten). Korb und „Gekocht“ zeigen, was zu- und abgeht; ein Tipp übernimmt es, Mengen sind davor änderbar, danach geht Rückgängig. Jeder Zugang zählt nur einmal. Die Formate (`Product.eans`, `Purchase.origin`) legt K1 an. (Nutzer, P15) **Korb** (`origin: 'basket'`) und **Einlagern** (`origin: 'stock-in'`) sind derselbe Vorgang: scannen oder eintippen, Menge (Vorgabe 1 Packung), Lagerort aus der Abteilung, Haltbar bis; ein Tipp bucht Kauf und Vorrat (V3, V4). Steht ein gescannter Artikel auf dem Zettel, gilt er dort als gekauft (Ereignis mit `via: 'basket'`, das nicht noch einmal bucht). Ein Code aus einem Korb der letzten 2 Tage fragt beim Einlagern nach. Unbekannte Codes werden sofort ein Produkt; „Noch zuordnen“ sammelt Produkte ohne Lebensmittel (V5). **Erfassen** geht Lagerort für Lagerort, zeigt vor dem Übernehmen, was entfällt, und zählt nicht als Kauf; nur mit Verbindung (V8). **Verbrauch:** „Verbraucht“ und „Weggeworfen“ mit „alles“ oder Rest (¼, ½, ¾ oder Menge); Weggeworfenes wird vermerkt (`pantry-waste`). **Reste:** „Rest aufheben“ im Dialog „Gekocht“ legt „Rest von <Rezept>“ mit Portionen im Kühlschrank an, haltbar `leftoverDays` (V9). (Nutzer, P9) Verplant wird ein Rest als ganze Mahlzeit („Rest von …“, `leftoverId`), bevor er abläuft; „Gegessen“ zieht die Portionen ab (M4). (Nutzer, P43; J4, J5, ADR-064) **Vorgekocht:** Neben „Gekocht und gegessen“ (bisher „Gekocht“) gibt es „Vorgekocht“: Die Zutaten gehen ab, das Gericht kommt als Rest „Vorgekocht: <Rezept>“ mit Portionen in Kühlschrank oder Tiefkühler (haltbar `leftoverDays` bzw. `frozenDays`, Vorgabe 120). Der Plan-Eintrag bleibt mit `prepared` stehen und zeigt „Bereit“; „Gegessen“ nimmt dann nur die Portionen. Einkaufsliste und Umplanen behandeln ihn wie gekocht. Ohne Plan legt „Vorgekocht“ nur das Gericht an. Der Filter „Sofort bereit“ der Rezeptliste zeigt Rezepte mit Rest oder Vorgekochtem im Vorrat (U27). (Nutzer, P23) **Jetzt kochen** (J1, J2, ADR-045): Der Kochmodus zeigt oben die Anleitung, darunter die Zutaten für die gewählten Portionen zum Abhaken. Vorher warnt er, was im Vorrat fehlt; man kann trotzdem kochen, etwa mit mitgebrachten Zutaten. „Gekocht“ zieht nur Abgehaktes ab, nie mehr als vorhanden (500 g Butter minus 100 g ergibt 400 g), zeigt vorher die Mengen und bucht mit einem Tipp. Ein Rezept, das nicht im Plan steht, bekommt dabei im selben Command einen gekochten Plan-Eintrag für heute; die Mahlzeit folgt der Uhrzeit (`mealAt`). **Senden mit Auswahl** (E8, ADR-046): In der Zusammenfassung vor dem Senden lässt sich jeder gekaufte Artikel antippen; er wird als Kauf vermerkt, kommt aber nicht in den Vorrat.
- (Nutzer, P7) **Auswertung der Einkäufe:** häufigste Produkte (Zählung), Kalender-Heatmap, Produkt × Monat und Ausgaben je Woche und Monat, aus den Käufen mit dem Preis zum Kaufzeitpunkt berechnet, nicht gespeichert. Beträge in ganzen Cent. Gebaut in A1 (Rangliste) und A2 (Kalender, Produkt × Monat, Ausgaben), eigenes SVG ohne Bibliothek (ADR-035), nur mit Verbindung.
- **Ernährungsart eines Rezepts:** die strengste Stufe seiner zugeordneten Lebensmittel (`meat` < `fish` < `vegetarian` < `vegan`), berechnet, nicht gespeichert.
- **Vorschläge:** hängen nur von Rezepten, Vorrat, Plan, Saisondaten, Crew, einem Startwert und dem übergebenen Datum ab. Ausgeschlossen sind Rezepte mit einem Lebensmittel, das eine anwesende Person nicht verträgt oder das nicht zu ihrer Ernährungsart passt. Bevorzugt werden Rezepte mit Vorräten, die bald ablaufen, mit Saisonware, mit Vorrat statt Einkauf und mit Lieblingsrezepten. Rezepte der letzten 7 Tage und „mag nicht“ ziehen ab. Die Gewichte sind Einstellungen; Zahlen legt P9 fest. (Nutzer, P8) Sterne je Person zählen mit; der Mindestabstand ist eine weiche Regel und senkt nur die Punktzahl. (Nutzer, P11) Die Saison ist ein Gewicht unter mehreren. Ein Rezept mit einer Zutat, die am geplanten Tag nicht zu bekommen ist und nicht im Vorrat liegt, schlägt Smutje beim automatischen Planen nicht vor; von Hand geplant geht es mit Hinweis (ADR-022).
  (Nutzer, P9; M3, ADR-018) **Punkte** je Rezept und Platz (Tag mit Mahlzeit), mit den Anwesenden des Eintrags (fehlt die Angabe, alle Personen):

  | Grund | Startwert |
  | --- | --- |
  | Lebensmittel im Vorrat läuft bald ab (`soonDays`) und hält bis zum Kochtag | +30 je Lebensmittel, höchstens 2 |
  | Anteil der Lebensmittel im Vorrat (auch „immer da“) | bis +20 |
  | Anteil mit Saison (unter denen mit Saisonangabe) | bis +15 |
  | Lieblingsrezept einer anwesenden Person | +10 |
  | Mittel der Sterne der Anwesenden (2 → 0, 3 → +20, linear) | bis +20 |
  | eine anwesende Person mag ein Lebensmittel nicht | −25 je Person |
  | Mindestabstand unterschritten (größter der Anwesenden; ohne Angabe 3 Sterne 1 Tag, 2 Sterne 14, ohne Wertung 7) | −30 |
  | Rest, der bis zum Platz hält | +50 |
  | (Nutzer, P13) nahender Anlass, dessen Schlagworte zum Rezept passen (nur der nächste) | +30 (T4) |
  | (Nutzer, P30) Gesundheitsregeln an: Gericht mit Fleisch oder Wurst, obwohl die Woche schon `meatMax` (2) hat; ebenso Fisch mit `fishMax` (2) | −40 (M8) |
  | (Nutzer, P30) Gericht mit Fisch, solange die Woche unter `fishMin` (1) liegt; ebenso Hülsenfrüchte unter `legumesMin` (1) | +25 (M8) |
  | (Nutzer, P30) Anteil Gemüse, Obst und Hülsenfrüchte unter den Hauptzutaten | bis +15 (M8) |
  | (Nutzer, P30) mit Vollkorn | +10 (M8) |

  **Immer ausgeschlossen:** Unverträglichkeit, unpassende Ernährungsart, (Nutzer, P40; M10) ein Lebensmittel aus einer gemiedenen Gruppe, die sperrt (EU-Allergene, Intoleranzen; ohne die Ausnahmen der Person). Eine Gruppe, die nur abzieht (Kreuzallergien Birke, Beifuß, Latex), zählt wie „mag ich nicht“. **Nur automatisch ausgeschlossen** (von Hand mit Hinweis): 1 Stern einer anwesenden Person (Veto); nicht zu bekommen und nicht genug im Vorrat (Tag des Kochens; „genug“ nach Menge, ohne vergleichbare Einheit reicht ein Eintrag); länger als die Minuten zum Kochen an diesem Wochentag (Rezeptzeit `totalMinutes`, sonst `prepMinutes + cookMinutes`, sonst `unknownRecipeMinutes`); feste Grundmenge. Bei gleicher Punktzahl entscheidet ein Startwert aus Tag und Mahlzeit.
- (Nutzer, P9) **Modi:** (1) alle freien, geplanten Plätze eines Zeitraums, (2) gewählte Plätze, beide als Vorschlag im Format `smutje.plan-proposal` (M4); (3) von Hand mit „Vorschläge“ je Platz (M3); (4) Umplanen ad hoc (M5). Jeder Vorschlag, auch von der KI (M6) oder von außen (P17), geht durch dieselbe Prüfung und dieselbe Vorschau; ein Tipp übernimmt, in einem Command mit Rückgängig (ADR-019). Der Einkaufszettel ändert sich dadurch nicht; die App weist darauf hin, dass er nicht mehr passt.
- (Nutzer, P8) **Umplanen ad hoc:** Wird ein Gericht herausgenommen, getauscht oder ersetzt, schlägt Smutje vor, wie sich der übrige Plan verschiebt oder was wegfällt, mit Grund (Reste, angebrochene Packung, Verfallsdatum); ein Tipp übernimmt es. (Nutzer, P9; M5) Bewegt werden nur Einträge von Smutje (`origin: 'auto'`) ab heute, die nicht gekocht sind, nie von Hand gesetzte. Bis zu drei Varianten (verschieben, nachrücken, streichen), sortiert nach Kosten: je Verschiebung 1, je Streichung 2, je Zutat, die bis zum neuen Tag abläuft, 5 (Einstellungen). Ersatzvorschläge folgen den Regeln des automatischen Planens.
- (Nutzer, P9) **Kochnotizen:** Notiz je Schritt und „Unsere Notizen“ am Rezept (N1). Nach dem Kochen schlägt die KI aus einem Satz des Nutzers Änderungen vor (Menge, Zutat weg oder dazu, Notiz); jede wird gegen das Schema geprüft, als vorher/nachher gezeigt und einzeln angenommen. Ohne KI wird der Text Notiz (N2).
- (Nutzer, P12) **Anlässe:** Feiertage je Bundesland und Feste (Advent, Ostern …) werden berechnet, nicht abgerufen (reine Funktion, Jahr und Bundesland als Parameter). Geburtstage gehören zur Person, eigene Sondertermine trägt der Haushalt ein; zusätzlich kann er einen Kalender abonnieren, aus dem Smutje Termine liest. Jede Anlassart hat Schlagworte und einen Vorlauf; ein nahender Anlass ist ein Gewicht in den Vorschlägen (Kuchen vor dem Geburtstag, Plätzchen im Advent, Salat für die Mitbringparty). Das Datum kommt von außen. (Nutzer, P13) Feiertage nur landesweite, Bundesland als Einstellung; Geburtstag als Feld an der Person; Fenster eines Anlasses `[Beginn − Vorlauf, Ende]`; ein Gericht „zum Mitbringen“ ist ein Plan-Eintrag mit Portionen, der auf den Zettel kommt; beim Import schlägt die KI Anlass-Schlagworte nur aus der Liste der Anlassarten vor; ein abonnierter Kalender wird täglich gelesen, nur lesend (T3–T5, ADR-024).
- (Nutzer, P12) **Kalender und Anbindungen:** Abo-Link und .ics-Export zeigen den Plan mit Uhrzeit, den Einkauf und die Sondertermine im gewählten Umfang. Namen von Personen, Vorlieben und Unverträglichkeiten gehen nie hinaus. Beim Zwei-Wege-Abgleich (Google, CalDAV) gilt „nichts wird still geändert“: Änderungen von außen kommen als Vorschlag zur Übernahme. (Nutzer, P13) Smutje schreibt nur in einen eigenen Kalender „Smutje“ und erkennt seine Termine an `UID` und eigenen Eigenschaften, nicht am Notizfeld; Uhrzeiten sind Ortszeit des Haushalts (`timeZone`) und gehen als UTC hinaus; der Kochbeginn ist eine Erinnerung am Termin. Abgleich höchstens stündlich und per Knopf; solange eine Änderung wartet, schreibt Smutje diesen Termin nicht, nach dem Verwerfen gilt der Stand von Smutje (ADR-023, ADR-040). Die Einkaufsliste geht über einen Kurzbefehl nach Apple Erinnerungen und über den Server nach Google Tasks; Abgehaktes kommt als Statuswechsel zurück (ADR-017).
- **Spontan:** „Was koche ich mit …?“ sucht Rezepte nach Lebensmitteln (alle oder möglichst viele davon). „Worauf habe ich Lust?“ sucht nach Titel, Schlagwort und Zeit. Später: von Hand eingetragene Angebote; es werden keine Supermarkt-Seiten ausgelesen.
- (Nutzer, P30; M7, M8, ADR-051) **Gesundheitsregeln nach DGE:** Jedes Lebensmittel gehört zu einer Gruppe nach dem DGE-Ernährungskreis 2024 (`foodGroupOf`: eigene Wahl, sonst Vorgabe aus `FOOD_GROUP_DEFAULTS`, sonst aus Abteilung und Ernährungsart). Gezählt werden Gerichte in der Woche des Plans (`weekStart`): Fleisch und Wurst höchstens 2, Fisch 1–2, Hülsenfrüchte mindestens 1. Eine Zutat zählt ab 30 g je Person, wenn sich ihre Menge in Gramm umrechnen lässt. Die Regeln sind Punkte, keine Sperre. Der Wochenplan zeigt die Wochenbilanz, berechnet auf dem Gerät. Vorgabe an, abschaltbar (`settings.health`, nur `admin`). Die Werte gelten für gesunde Erwachsene. Nährwerte (Salz, Zucker, Ballaststoffe, Referenzwerte je Alter und Geschlecht) kennt Smutje noch nicht (P33).
- (Nutzer, P40; M11 bis M14, ADR-060, ADR-061) **Nährwerte:** Lebensmittel des Katalogs tragen Nährwerte je 100 g (Energie, Eiweiß, Fett, gesättigte Fettsäuren, Kohlenhydrate, Zucker, Ballaststoffe, Salz) aus dem Bundeslebensmittelschlüssel (BLS 4.0, Max Rubner-Institut), als Katalogdaten mit Quellenangabe, nicht in der Datenbank. Am Rezept wird je Portion gerechnet (Mengen über `convertFor` in Gramm); Zutaten ohne Werte werden gezählt, nicht geschätzt. Die Wochenbilanz stellt den Durchschnitt je Tag aus den geplanten Mahlzeiten neben Referenzwerte der DGE je Alter, Geschlecht und Aktivität der Person (kleine Tabelle im Code, Quelle genannt). Lebensmittelbezogene Regeln (M8) und Nährwerte bleiben getrennt; Nährwerte bewerten keine Vorschläge. (Nutzer, P43; M16, M17, ADR-065) Ein Lebensmittel kann eigene Werte je 100 g tragen (`food.nutrients`, alle acht oder keine), von Hand oder per Knopf von der KI geschätzt (zur KI gehen nur Name und Abteilung); sie gehen den BLS-Werten vor, der Steckbrief nennt die Quelle, das Rezept weist darauf hin.
- (Nutzer, P40; M10, ADR-059) **Gemiedene Gruppen:** Lebensmittel tragen Allergengruppen (`allergens`: die 14 EU-Allergene, die Intoleranzen Laktose, Fruktose, Sorbit, Histamin und die Kreuzallergien Birke, Beifuß, Latex). Eine Person wählt unter „Meine Vorlieben“ ganze Gruppen und nimmt einzelne Lebensmittel aus. EU-Allergene und Intoleranzen sperren wie eine Unverträglichkeit, Kreuzallergien ziehen nur ab. Zutaten ohne Lebensmittel kann Smutje nicht prüfen.

## 8. Oberfläche

- **Texte:** Deutsch, zentral in `src/ui/i18n/de.ts`. Die Anrede ist „du“; die Begrüßung ist eine zufällig gewählte Grußformel mit dem Namen („Moin, {name}!“, „Ahoi, {name}!“ …); sie wechselt beim Laden und beim Antippen (Q1).
- **Eingabe:** Maus, Tastatur und Touch sind gleichwertig. Trefferzonen sind mindestens 44 × 44 px.
- **Barrierearmut:** Kontrast nach WCAG AA: Text mindestens 4,5 : 1, Rahmen und Bedienelemente mindestens 3 : 1, in beiden Farbmodi. Die Farbpaare prüft ein Unit-Test, die Seiten ein Browser-Test. `prefers-reduced-motion` wird beachtet. Der Fokus ist sichtbar, alles ist per Tastatur erreichbar.
- (Nutzer, P29) **Knöpfe und Hinweise** (ADR-050): Dunkelgrün (`primary`) ist die eine Hauptaktion einer Seite, Karte oder eines Dialogs; Hellgrün (`secondary`) jede weitere Aktion; ein Wechsel zu einer anderen Seite ist ein Link mit Symbol ohne Fläche (`ghost`); Rot (`danger`) löscht oder verwirft; Umschalter (`.segmented`) sind Ansicht oder Filter. Knöpfe tragen so oft wie möglich ein eigenes Symbol, Zeilenknöpfe nur das Symbol mit `aria-label`. Jeder Knopf hat einen Hinweis (beim Darüberfahren, bei Tastaturfokus, bei langem Druck), abschaltbar unter „Ich“ › „Dieses Gerät“ (U8, U9). Abstände kommen aus `.page` und `.button-row`; Überschrift und Zusatz stehen untereinander (`.page-head`).
- (Nutzer, P54) **Formulare** (ADR-070): Mit ungespeicherten Änderungen fragt ein Formular vor dem Verlassen „Änderungen verwerfen?“ (eigener Dialog `ConfirmDialog`, beim Neuladen die Frage des Browsers). Es gibt einen Haken zur Zeit (`src/ui/leave-guard.ts`), den der Router vor Links, Zurück/Vor und Neuladen fragt. Seit Q4 im Rezept-Editor, die übrigen Formulare folgen (Q6, Q8).
- **Layout:** Telefon zuerst (Einkaufsliste im Laden, Rezept ansehen, Rezept schicken), Tablet für die Kochansicht, Rechner für Editor und Wochenplanung. Auf dem Telefon gibt es eine Leiste unten, ab 900 px Breite eine Leiste links. Startansicht ist **Heute**: die Mahlzeiten des Tages, was bald abläuft, und der Weg zur Einkaufsliste.
- (Nutzer, P23) **Zentrale und Backschaft** (ADR-044): Mac, PC und Tablet sind die **Zentrale** des Haushalts. Dort werden Lebensmittel, Produkte und Rezepte gepflegt und die nächsten Wochen geplant; ab 1100 px stehen Liste und Ansicht nebeneinander (U4). Das Telefon ist die **Backschaft** der einzelnen Haushaltsmitglieder: Heute und Jetzt, Einkaufen, Kochen, Verbrauchen, kurz planen, Rezept merken, eigene Vorlieben. Ab 700 px Breite und 560 px Höhe gilt die Zentrale, sonst die Backschaft; unter „Ich › Dieses Gerät“ lässt sich das je Gerät festlegen. Die Oberfläche fragt dafür nur `html[data-mode]` ab und ersetzt damit die Grenze von 900 px für die Leiste. „Heute“ zeigt „Als Nächstes“, die Einträge des Tages zum Antippen mit „Jetzt kochen“ und Schnellaktionen (U3). Ein Plan-Eintrag hat drei Knöpfe: Rezept · Einstellungen · Jetzt kochen; langes Drücken auf „Jetzt kochen“ öffnet „Gekocht“. Die Rezeptansicht hat „In den Plan“ und „Jetzt kochen“. Der Kochmodus läuft ohne Leiste und hält den Bildschirm an (J2). Gestaltung: gemeinsame Abstände, Radien, Schatten, Knopfarten und eigene Symbole; der Nutzer wählt die Variante am Kontaktbogen (U1). Vorbild für das Maß zwischen Bedienbarkeit und Aussehen ist die Einkaufsliste (E5).
- (Nutzer, P31) **Leiste der Backschaft:** in beiden Farbmodi dunkelgrün (`--nav-bg`, #2E6B4E, wie App-Symbol und `theme-color`) mit heller Schrift; nur die Pille hinter dem Symbol des gewählten Eintrags ist hellgrün mit dunklem Symbol. Die Leiste der Zentrale bleibt hell (U10). (Nutzer, P32) Im dunklen Modus ist sie tiefer (#1A3A2B), damit sie nicht strahlt; den Farbmodus (Automatisch, Hell, Dunkel) wählt man je Gerät unter „Ich“, gespeichert in `localStorage`, damit er vor dem ersten Bild gilt (U11).
- **Abgleich (ADR-017):** Jeder Bereich hat oben einen Knopf „{Bereich} abgleichen“ mit „Stand: …“ und dem Hinweis „{n} neu auf dem Server“. „Heute“ zeigt alle gebauten Bereiche, dazu „Alles abgleichen“. Ohne Verbindung steht in der Leiste „Ohne Verbindung“, und alles außer den Statuswechseln der Einkaufsliste lässt sich nur lesen. Eine neue Version meldet sich mit „Jetzt laden“.
- **Navigation:** Heute · Rezepte · Plan · Vorrat · Einkauf. Ein Punkt erscheint erst, wenn sein Schritt gebaut ist. (Nutzer, P11) Dazu kommt eine eigene Seite „Lebensmittel“ (Saison, Verfügbarkeit, Abteilung, Schreibvarianten, „Auf Vorgabe zurücksetzen“; F1, F2). (Nutzer, P6b) „Lebensmittel“ und „Einstellungen“ stehen am Rechner als eigene Punkte am Ende der Leiste; am Telefon bleibt die Leiste bei fünf Punkten, ein Zahnrad auf „Heute“ führt zu den Einstellungen (Haushalt, KI, Schlüssel, Konten, Mein Konto, Personen, Daten), und Lebensmittel sind aus dem Vorrat und den Einstellungen erreichbar (G1, F1). (Nutzer, P12, P13) Der Kalender ist Teil von „Plan“: Umschalter Woche · Monat, dazu `/plan/sondertermine` und `/plan/aenderungen`; Anbindungen stehen unter `/einstellungen/anbindungen` (nur `admin`; T1, T3, T5, T6). Adressen über die History-API (`/rezepte/<id>`); der Server liefert für unbekannte Pfade ohne Dateiendung `index.html`. (Nutzer, P23; U2) Die Leisten ersetzen das Obige: in der Backschaft unten Heute · Einkauf · Rezepte · Vorrat · Ich, den Plan erreicht man über „Heute“ und „In den Plan“. In der Zentrale stehen links Heute · Plan · Rezepte · Lebensmittel · (P29) Haushaltsartikel · Produkte · Vorrat · Einkauf · Läden · Auswertung · Einstellungen, unten „Ich“. „Ich“ (`/ich`) zeigt „Ich bin“ (Person je Gerät), „Meine Vorlieben“, „Mein Konto“, „Dieses Gerät“ (Ansicht), Einstellungen und Abmelden; das Zahnrad auf „Heute“ entfällt. Kochmodus unter `/kochen/eintrag/<id>` und `/kochen/rezept/<id>`.
- **Typografie:** Systemschrift (`system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`), Grundgröße 17 px, Zeilenhöhe 1,5; Gewichte 400 und 600.
- **Farben** (Token in `src/ui/theme.css`, gleiche Werte in `src/ui/theme.ts` für den Kontrast-Test; Schritt 6):

| Token | hell | dunkel | Zweck |
| --- | --- | --- | --- |
| `--bg` | `#F7F5F0` | `#0E1726` | Seite |
| `--surface` | `#FFFFFF` | `#16223A` | Karten, Felder |
| `--text` | `#13233A` | `#E8EDF5` | Text |
| `--muted` | `#4A5A70` | `#A9B6C8` | Nebentext |
| `--primary` | `#1F3A5F` | `#8DB4E2` | Marineblau: Leisten, Hauptknöpfe |
| `--on-primary` | `#FFFFFF` | `#0E1726` | Text auf `--primary` |
| `--accent` | `#B8391F` | `#F08A6E` | Tomatenrot: Hervorhebung, „läuft bald ab“, Fokusring |
| `--on-accent` | `#FFFFFF` | `#0E1726` | Text auf `--accent` |
| `--danger` | `#A8231B` | `#F2B8B5` | Fehler, Löschen |
| `--border` | `#7A8599` | `#6B7B96` | Rahmen von Feldern |
| `--sage` | `#80BC98` | `#2F5A44` | (Nutzer, P6b) Salbeigrün aus dem Logo: Fläche der Abzeichen für Gutes (C1) |
| `--on-sage` | `#13233A` | `#E8EDF5` | Text auf `--sage` |
| `--sage-text` | `#3F6B54` | `#9CCBAF` | grüner Text und Zeichen auf Seite und Karte |

  Gemessene Kontraste (P1): Text auf Seite 14,5 / 15,3; Nebentext auf Seite 6,5 / 8,7; `--on-primary` 11,5 / 8,4; `--on-accent` 5,8 / 7,3; Fehler auf Karte 7,2 / 9,3; Rahmen auf Seite 3,4 / 4,2 und auf Karte 3,7 / 3,7. (P6b) `--on-sage` auf `--sage` 7,2 / 6,7; `--sage-text` auf Seite 5,6 / 9,9 und auf Karte 6,1 / 8,7.

  (Nutzer, P17) **Farbthema aus dem Logo-Grün:** C1 ersetzt die Tabelle oben durch die Variante, die der Nutzer am Kontaktbogen wählt (A: Grün und Tomate, B: Grün und Beere; Werte und Kontraste im Abschnitt C1 von `docs/PLAN.md`). Hauptfarbe ist ein dunkles Logo-Grün (`#2E6B4E` hell, `#8FCBA8` dunkel), Marineblau entfällt; die Komplementärfarbe übernimmt die Rolle von Tomatenrot unten. Bis C1 gebaut ist, gilt die Tabelle oben.

  (Nutzer, P6b) **Zwei Akzente:** Salbeigrün steht für Gutes („Saison“, „Freigegeben“, später „im Vorrat“), Tomatenrot für Achtung („läuft bald ab“, „zu prüfen“) und den Fokusring. „Nicht verfügbar“ und „nicht erhältlich“ stehen grau (`--muted`) mit Text. Ein Abzeichen sagt seine Aussage immer im Text, nie nur in der Farbe.

## 9. Import & Export

Alle Quellen laufen über einen Weg: **lesen → in das Austauschformat übersetzen → prüfen → Lebensmittel zuordnen → mit dem Bestand abgleichen → Vorschau mit Unterschieden → als ein Command schreiben → Bericht ablegen.**

| Quelle | Weg ins Austauschformat |
| --- | --- |
| Link zu einer Rezeptseite | Server ruft die Seite über `safeFetch` ab (§11, I2); eingebettete schema.org-Daten (JSON-LD) zuerst (Schritt 8), sonst die KI mit dem Seitentext |
| Foto oder Bildschirmfoto | (P6a) bis zu 4 Bilder; der Browser verkleinert auf 2048 px, der Server prüft den Typ und entfernt Metadaten (I2); die KI liest Text und Aufbau. Fotos werden nicht gespeichert |
| Freitext | KI ordnet Titel, Zutaten und Schritte zu. (P6a, I6) Im Vorrat: KI oder Zeile für Zeile, mit Vorschau, immer neue Einträge |
| Eigene Sammlung (OCR-PDFs) | Erfassungs-Sitzungen von Claude Code lesen die PDFs und schreiben Erfassungsdateien (`smutje.capture`) nach `privat/sammlung/erfasst/`; ein Skript rechnet auf eine Person um, findet Duplikate und baut `bestand.json`; `import-recipes` lädt ihn (Schritte 10–12, `docs/SAMMLUNG.md`) |
| Mela-Export (iOS) | `.melarecipe` (eine JSON-Datei) oder `.melarecipes` (ZIP mehrerer); Schritt 9 prüft das Format an einem echten Beispiel in `privat/mela/` |
| Editor | direkte Eingabe; Zutaten als Zeilen („200 g Mehl, gesiebt“), gleiche Prüfung |

- **Wiederholter Import ist idempotent.** Der Schlüssel kommt aus der Quelle: Mela-Kennung oder normalisierte Adresse (Kleinschreibung des Hosts, ohne `#…`, ohne `utm_*`, `fbclid`, `gclid`, ohne `/` am Ende). Gibt es den Schlüssel schon, zeigt die Vorschau die Unterschiede, statt ein zweites Rezept anzulegen.
- (Nutzer) **Prüfstatus:** Alles, was von außen kommt, wird als „zu prüfen“ (`review`) gespeichert, mit Hinweisen, wo etwas unsicher ist. Freigegeben (`approved`) wird es erst nach einer Prüfung; „Alle ohne Hinweis freigeben“ hilft bei großen Mengen (ADR-010).
- (Nutzer) **Mengenangaben** wie „für 4 Personen“ werden beim Import auf eine Person umgerechnet. „1 Springform“ oder „24 Stück“ bleibt eine feste Menge. Fehlt die Angabe, gelten 4 Personen mit Hinweis.
- (Nutzer) **Kurzbefehl:** Ein Rezept aus dem Teilen-Menü wird **sofort gespeichert**, als „zu prüfen“. Die App zeigt die Zahl der Rezepte, die zu prüfen sind.
- (Nutzer, P6a) **Vorschau:** Die Seite „Rezept hinzufügen“ (Link, Foto, Text, Datei) zeigt das Rezept, die Lebensmittel mit Herkunft der Zuordnung und bei bekannten Rezepten die Unterschiede mit „Übernehmen“ oder „Behalten“; Fein-Bearbeitung danach im Editor. Die Vorschau speichert nichts; beim Speichern läuft die KI nicht noch einmal. Gespeichert wird in einem Command, rückgängig machbar (I3, I5, ADR-031).
- **Ohne KI** (Deckel erreicht, kein Schlüssel, Ausfall): JSON-LD und Mela funktionieren weiter. Alles andere wird als „zu prüfen“ mit Hinweis `ai-failed` und dem Rohtext in der Notiz gespeichert (ADR-005, ADR-010).
- Oberfläche, Schnittstelle und Befehlszeile teilen denselben Code.
- Befunde sind strukturiert (`level`, `path`, `code`, `params`), die Texte dazu kommen aus i18n.
- **Export:** alle Rezepte im Austauschformat (ab N1 Version 2) als eine JSON-Datei (G1: `GET /api/export/recipes`, Knopf unter Einstellungen › Daten, für alle Konten). Personen und Konten nur nach ausdrücklicher Bestätigung (später).
- (Nutzer, P6b) **Kurzbefehl** (S2): `POST /api/shortcut/recipe` mit Schlüssel der Vorlage `shortcut-import`; Link, Text oder bis zu 4 Fotos; Vorschau und Speichern aus I3 in einem Zug (neu → anlegen, bekannt → nichts), Antwort mit einer Meldung zum Anzeigen.
- (Nutzer, P17) **Externe KI** (Z1–Z5, ADR-036, ADR-037): Claude liest über MCP Rezepte, Lebensmittel und, je nach Schalter des Haushalts, Vorrat, Plan, Einkaufsliste und Ernährung ohne Namen. Sie schreibt nur Vorschläge im Format `smutje.plan-proposal` (Server setzt `source: 'external'`, prüft mit `checkProposal`, Vorschau und ein Tipp wie bei M4) und Rezepte, die als „zu prüfen“ gespeichert werden (Z5). Ohne MCP: „Mit eigenem Chat planen“ stellt einen Text zusammen (höchstens 40 000 Zeichen), die eingefügte JSON-Antwort nimmt denselben Weg (Z4).

## 10. Betrieb

Der Betrieb der eigenen Installation steht in `deploy.md` (gitignoriert). Im Repository stehen nur neutrale Skripte; Adressen und Pfade kommen als Umgebungsvariablen.

| Variable | Vorgabe | Bedeutung |
| --- | --- | --- |
| `SMUTJE_PORT` | `8080` | Port des Servers |
| `SMUTJE_HOST` | `127.0.0.1` (im Container `0.0.0.0`) | Adresse, an die der Server bindet |
| `SMUTJE_DATA_DIR` | `./data` (im Container `/data`) | Datenbank `smutje.db` und `backups/` |
| `SMUTJE_DATA_KEY` | – (**Pflicht**) | 32 Byte base64url; verschlüsselt Plan, Vorrat, Einkaufszettel und Personen; erzeugt mit `generate-key`; getrennt von den Sicherungen aufbewahren (ADR-007) |
| `SMUTJE_STATIC_DIR` | `./dist` | gebaute Oberfläche |
| `SMUTJE_PUBLIC_URL` | – | öffentliche Adresse; mit `https://` werden Cookies `Secure` |
| `SMUTJE_SETUP_CODE` | – | gibt den Einrichtungscode vor (Tests, automatische Installation) |
| `SMUTJE_OFF_CONTACT` | – | (Nutzer, V6) E-Mail-Adresse für den `User-Agent` bei Open Food Facts, wie dort erbeten; ohne sie nur `Smutje/<version>` (ADR-027) |

- (Nutzer, P6a) Die KI hat **keine** Umgebungsvariable: Adresse des Anbieters, Schlüssel und Modell setzt das Konto `admin` auf der Seite „KI“; sie liegen verschlüsselt in der Datenbank (ADR-029). Ohne Schlüssel läuft Smutje ohne KI.
- Geheimes (`SMUTJE_DATA_KEY`) steht nur in `.env` auf dem Server (Rechte 600), nie im Datenordner und nie im Protokoll. Der Schlüssel der KI liegt verschlüsselt in der Datenbank und erscheint nie im Protokoll und in keiner Antwort an ein Gerät. Ohne `SMUTJE_DATA_KEY` oder mit einem, der nicht zur Datenbank passt, startet der Server nicht.
- Der Container läuft ohne Root, mit schreibgeschütztem Dateisystem. Schreiben darf er nur in das Volume `/data` und in `tmpfs /tmp`. Gesundheitsprüfung: `GET /api/health`.
- Befehle im Container: `node dist-server/cli.js generate-key|reset-password|list-accounts|add-account` (ADR-004, ADR-007); (P6b, B1) `rotate-key` verschlüsselt alle persönlichen Daten mit einem neuen Schlüssel, nur bei gestopptem Server (erkannt an `SMUTJE_DATA_DIR/smutje.running`, die der laufende Server jede Minute erneuert), mit Sicherung davor (ADR-033).
- Sicherung: täglich in `SMUTJE_DATA_DIR/backups/`, die neuesten 7 bleiben, und vor jeder Migration (ADR-003, ADR-006); (P6b) vor `rotate-key` eine eigene, die mit dem alten Schlüssel lesbar bleibt. Im selben täglichen Lauf löscht der Server Einträge im Protokoll `changes`, die älter als 30 Tage sind (B1).
- (Nutzer, P13) **Anbindungen** haben keine Umgebungsvariable: Den Google-Zugang (Client-ID und -Geheimnis) und CalDAV-Zugangsdaten trägt das Konto `admin` unter Einstellungen › Anbindungen ein; sie liegen verschlüsselt in der Datenbank (Art `connection`, ADR-040). Google braucht `SMUTJE_PUBLIC_URL` mit `https://` (Weiterleitungsadresse). Ein kleiner **Zeitplan** im Server (Takt je Minute, Aufgaben nacheinander; T5) liest den abonnierten Kalender täglich und gleicht Google, CalDAV und Google Tasks höchstens stündlich ab. Reset-Weg ohne Netz: `node dist-server/cli.js disconnect google|caldav` (T6).
- (Nutzer, P6b) **Selbst betreiben:** Andere Haushalte bauen zuerst aus dem Quellcode (`deploy/Dockerfile.selbst`, `deploy/compose.selbst.yml` ohne Reverse Proxy, Anleitung `docs/SELBST-BETREIBEN.md`; R1, ADR-034). Ein veröffentlichtes Image für amd64 und arm64 mit Update per `pull` kommt später (R2), sobald das Repository öffentlich ist. Das eigene Deploy (ADR-015) bleibt davon unberührt.
- Lebensmittel (ab Schritt 7d, ADR-022): Beim Start legt der Server fehlende Lebensmittel der Vorgabe an und meldet `Foods added: <n>`. Eine eigene Variable oder ein eigener Befehl ist dafür nicht nötig. Andere Installationen bekommen neue Lebensmittel mit dem Update; ihre Änderungen bleiben.

## 11. Sicherheit & Datenschutz

- **Erlaubte Netzwerkziele zur Laufzeit:**
  - Browser: nur der eigene Server (gleiche Herkunft); kein Push-Dienst (ADR-017).
  - Server: (Nutzer, P6a) der KI-Anbieter, dessen Adresse das Konto `admin` auf der Seite „KI“ setzt (Vorgabe OpenRouter; nur `https`, öffentliche Adresse, keine Weiterleitung; ADR-029); Rezeptseiten nur, wenn ein Nutzer ausdrücklich einen Link importiert. Für solche Abrufe gilt: nur `https` und `http`, nur die Ports 80 und 443, keine internen oder privaten Adressen (auch nicht nach Weiterleitung oder DNS-Auflösung; geprüft bei jeder Verbindung), höchstens 5 Weiterleitungen, 10 Sekunden, 5 MB, keine Cookies. Alle Abrufe nach außen gehen über `safeFetch` (I2, ADR-030).
  - (Nutzer, P12, P13) Server, nur nach Einschalten durch den Haushalt, alles über `safeFetch`: Google (`oauth2.googleapis.com`, `www.googleapis.com`, `tasks.googleapis.com`; Rechte nur `calendar.app.created` und `tasks`; T6, T9), der CalDAV-Server des Haushalts (nur `https`; private Adressen nur mit dem Schalter „Server im Heimnetz erlauben“ und nur für genau diesen Hostnamen, dann auch `http`; Loopback und Link-Local nie; T7), die Adresse eines abonnierten Kalenders (Schutz wie beim Link-Import, T5). Abgleich höchstens stündlich. Zugangsdaten und Token liegen verschlüsselt in der Datenbank und erscheinen nie im Protokoll. Abo-Link und Kurzbefehl kommen von außen herein und nutzen eigene, widerrufbare Schlüssel mit eingeschränktem Recht.
  - (Nutzer, P14, P15; V6, ADR-027) Server, nur nach Einschalten durch den Haushalt (Vorgabe aus) und **nur auf Knopfdruck** an einem Produkt oder an einer Zeile mit unbekanntem Code (V13, ADR-056), nie automatisch: Open Food Facts (`https://world.openfoodfacts.org/api/v3/product/<code>` mit `fields`; Nutzer, V6: Version 3, weil Version 2 veraltet ist). Hinaus geht nur der Code, mit `User-Agent: Smutje/<version>` (mit `SMUTJE_OFF_CONTACT` dahinter die Kontaktadresse in Klammern); über `safeFetch`, nur `https`, keine Weiterleitung, 10 Sekunden, 1 MB, Schema; höchstens ein Abruf je Sekunde und 15 je Minute (Nutzer, V6; Grenze von Open Food Facts). Die Daten stehen unter ODbL; übernommen wird nur, was der Nutzer bestätigt. (Nutzer, P40; V15, ADR-062) Findet Open Food Facts den Code nicht, fragt derselbe Knopfdruck nacheinander Open Beauty Facts (`https://world.openbeautyfacts.org/api/v3/product/<code>`) und Open Products Facts (`https://world.openproductsfacts.org/api/v3/product/<code>`), mit denselben Regeln und derselben gemeinsamen Grenze (ein Abruf je Sekunde, 15 je Minute, über alle drei zusammen); beide stehen ebenfalls unter ODbL.
  - (Nutzer, P14, P15; V3, ADR-026) Browser: Die Kamera wird für das Scannen gebraucht. Sie gibt kein Netzwerkziel frei; `Permissions-Policy` wird `camera=(self)`. Codes liest der Browser selbst (`BarcodeDetector`) oder die Bibliothek `barcode-detector` (MIT, mit `zxing-wasm`, Apache-2.0); ihre WebAssembly-Datei kommt vom eigenen Server, nie von einem CDN. Dafür erlaubt die CSP `'wasm-unsafe-eval'` in `script-src` (kein `eval` von Daten). Ohne Kamera wird der Code eingetippt.
  - (Nutzer, P17) MCP bringt **kein** neues Ziel nach außen: Claude ruft Smutje unter `/api/mcp` auf, nicht umgekehrt. Dafür muss der Server aus dem Internet über `https` erreichbar sein. (Nutzer, P30) Auch OAuth für MCP (Z6, ADR-052) ruft nichts ab: Clients registrieren sich selbst (RFC 7591), kein Client ID Metadata Document.
- **Content Security Policy:** als Header vom Node-Server und als `<meta>` im Build, `default-src 'none'` plus einzelne Freigaben (`src/server/http/csp.ts`). Ein Test prüft sie.
- **Weitere Header** auf jeder Antwort: `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), geolocation=(), microphone=()` (ab V3 `camera=(self)`), `Cross-Origin-Opener-Policy: same-origin`, `X-Robots-Tag: noindex, nofollow, noarchive, noimageindex, noai, noimageai` (ab H5). Antworten unter `/api/` tragen `Cache-Control: no-store`.
- **Sperre für Crawler (ab H5, ADR-042):** Smutje ist ein privater Haushalt und soll nirgends auftauchen. `/robots.txt` und `/agents.txt` sperren alles (`Disallow: /`, für `*` und für bekannte KI-Crawler) und kommen ohne Anmeldung; dazu ein `<meta name="robots">` mit denselben Werten. Der Tab-Titel vor der Anmeldung ist neutral („Anmelden“), danach „Smutje“. Die Sperre ist immer an. Sie ist eine Bitte an seriöse Dienste; der Schutz ist die Anmeldung. Den Namen in Zertifikats-Protokollen und im DNS verbirgt sie nicht.
- **Zugriffsschutz (ADR-004):** Konto je Person, Passwort-Hash mit scrypt, Sitzung im `HttpOnly`-Cookie, das erste Konto nur mit Einrichtungscode, Reset-Befehl im Container von Anfang an. Ohne Sitzung antworten alle Endpunkte außer `/api/health`, `/api/setup` und `/api/login` mit `401`. Die Sitzung gilt 14 Tage und verlängert sich bei Benutzung (ADR-017). (Nutzer, P6b) **Schlüssel der Schnittstelle** (S1, ADR-032): Jedes Konto legt eigene Schlüssel an, `admin` sieht und widerruft alle. Ein Schlüssel hat eine **Vorlage** mit fester Liste von Rechten (`shortcut-import`; später `reminders`, `calendar-feed` in P13 und `assistant-read`, `assistant-propose` in P17), darf nie mehr als sein Konto und verfällt mit ihm. Form `smk_…`, einmal angezeigt, nur als SHA-256-Hash gespeichert, nur im Header `Authorization: Bearer` (Ausnahme `?key=` nur für `calendar-feed`), nie im Protokoll. Er gilt nur auf Routen mit passendem `scope`; Verwaltung, Konten, Einstellungen und KI gehen nur mit Sitzung. Fehlversuche zählen wie bei der Anmeldung. (Nutzer, P30; Z6, Z7, ADR-052) **Verbindungen per OAuth** nur für MCP und nur mit `SMUTJE_PUBLIC_URL`: Smutje ist Autorisierungs- und Ressourcenserver zugleich (Metadaten nach RFC 9728 und RFC 8414). Ein Client registriert sich selbst (höchstens 20 Clients, 10 Registrierungen je Stunde). Jedes Konto stimmt für sich auf der Seite „Zugriff erlauben“ zu, höchstens 10 Verbindungen je Konto. Rechte immer `assistant-read`, nie mehr. PKCE S256 und `resource` sind Pflicht, Rücksprung nur über `https` oder Loopback. Codes gelten 60 s und liegen nur im Speicher. Access-Token `smo_…` gilt 1 h, Refresh-Token `smr_…` 30 Tage und wird bei jedem Erneuern ersetzt; ein alter, nochmals benutzter Refresh-Token widerruft die Verbindung. Gespeichert wird nur der Hash. Nur unbekannte Token zählen als Fehlversuch. Widerrufen unter „Schlüssel“.
- **KI:** Fremde Seiten und Bilder können Anweisungen an die KI enthalten. Deshalb liefert die KI nur Daten im Austauschformat, die gegen das Schema geprüft werden; sie hat keine Werkzeuge und keine Schreibrechte (ADR-005). (Nutzer, P17) Eine **externe** KI bekommt Werkzeuge nur zum Lesen und zum Vorschlagen; was sie schickt, gilt wie jede Eingabe von außen. Hinaus gehen nie Namen von Personen und Konten, Vorlieben und Wertungen je Person, Preise, Produkte, Läden, Käufe, Fotos und Notizen am Vorrat; Mengen im Vorrat ja, anders als bei der eigenen KI (ADR-036, ADR-039). Das Protokoll nennt Werkzeug und Schlüssel-Hinweis, nie Inhalte.
- **Eingaben härten:**

| Eingabe | Mindestschutz |
| --- | --- |
| Alle Anfragen | JSON höchstens 1 MB; (P6a) Ausnahmen je Endpunkt: Fotos als JSON höchstens 28 MB (1–4 Bilder, je höchstens 5 MB), Speichern eines Imports 20 MB, Dateien binär höchstens 200 MB; keine Ausführung |
| HTML fremder Seiten | höchstens 5 MB, nur JSON-LD und Text herauslesen, nie ausführen oder ungefiltert anzeigen |
| Bilder | Größenlimit, Typ an den ersten Bytes (JPEG, PNG), Metadaten (z. B. Ort) entfernen; (P15) Foto am Vorrat höchstens 1 MB, Korb mit Fotos höchstens 15 MB |
| Strichcodes, QR | (P15) nur Ziffern mit Prüfziffer (`parseScan`); aus einem QR-Code nur die GTIN eines GS1 Digital Link, die Adresse wird nie aufgerufen oder angezeigt |
| Antworten von Open Food Facts, Open Beauty Facts, Open Products Facts | (P15, P40) höchstens 1 MB, Schema-Prüfung, Texte höchstens 500 Zeichen, bei Fehler verwerfen |
| ZIP (Mela-Export) | höchstens 5000 Einträge, je 20 MB und zusammen 500 MB entpackt, Kompressionsrate höchstens 100, keine Pfade mit `..`, `/` am Anfang oder `\` |
| JSON, auch Antworten der KI | Schema-Prüfung mit zod (streng), bei Fehler verwerfen |
| iCal (.ics, abonnierter Kalender, CalDAV) | (P13) höchstens 1 MB und 2000 Termine; nur `UID`, `SUMMARY`, Zeit, Dauer, einfache `RRULE` und `X-SMUTJE-*` werden gelesen, alles andere übergangen; Titel höchstens 80 Zeichen |
| XML von CalDAV | (P13) höchstens 5 MB, mit `<!DOCTYPE` oder `<!ENTITY` verworfen, nur die eingebauten Entitäten (`fast-xml-parser`, ADR-041) |
| Antworten von Google | (P13) Schema-Prüfung mit zod, Fehlerkörper nie protokolliert; Token und Client-Geheimnis nie in Antworten, Protokoll oder Fehlermeldungen |
| MCP und eingefügte Antworten | (P17) höchstens 64 KB, nur `JSON.parse`, JSON-RPC und Vorschläge streng geprüft, 60 Aufrufe je Minute und Schlüssel, 10 s je Aufruf, Antworten höchstens 256 KB; nie mehr als 20 offene Vorschläge von außen |
| OAuth (Registrieren, Zustimmen, Token) | (P30) JSON und Formular höchstens 8 KB, Schema-Prüfung; Rücksprung nur `https` oder Loopback, höchstens 5 je Client und 512 Zeichen, nie Weiterleitung an eine ungeprüfte Adresse; PKCE nur S256; Token, Codes und Verifier nie im Protokoll (ADR-052) |
| Markdown/HTML | wird nicht als HTML angezeigt; Svelte setzt Text, `{@html}` ist per Lint verboten |

- **Lieferkette:** exakte Versionen, Lockfile, Mindestreife, Lizenz-Allowlist, `pnpm audit`, Build-Skripte nur per Allowlist.
- **Datenschutz:** Personendaten sind Konten (Anmeldename, Name) und Personen mit ihren Vorlieben. Sie liegen nur in der Datenbank auf dem Server des Haushalts; Personen, Plan mit Verlauf, Vorrat und Einkaufszettel dort zusätzlich verschlüsselt (ADR-007). Gegen jemanden, der Server und `.env` kontrolliert, schützt das nicht; das wäre nur Ende-zu-Ende (verworfen, ADR-007). (Nutzer) Auf den Geräten des Haushalts liegen Kopien von Rezepten, Plan und Einkaufsliste unverschlüsselt im Speicher des Browsers; sie sperren sich nach 14 Tagen ohne Kontakt, und beim Abmelden werden sie gelöscht (ADR-017). An den KI-Anbieter (Vorgabe OpenRouter, und über ihn an den Modellanbieter) gehen nur Rezeptinhalte, Bilder und Texte, die gerade importiert werden, dazu die Liste der Lebensmittel, nie Namen, Konten oder Vorlieben. (Nutzer, P6a) Bei OpenRouter nur an Anbieter, die nichts speichern und nicht damit trainieren (`provider.data_collection: deny`). (Nutzer, P9; ADR-020, ADR-039) Für Kochnotizen gehen das Rezept und der Text des Nutzers hinaus. Für „Frag Smutje“ (nur wenn `aiPlanning` eingeschaltet ist, nur auf Knopfdruck) gehen der Wunsch, Titel, Schlagworte und Zeit von höchstens 50 Rezepten, die Smutje ohne KI vorausgewählt hat, die Namen bald ablaufender Lebensmittel und Reste mit Datum und Saisonware hinaus; nie Namen von Personen, Mengen, Preise, Ernährungsart, Unverträglichkeiten, gemiedene Gruppen oder Wertungen. (Nutzer, P40) Geschlecht, Alter und Aktivität einer Person gehen nie hinaus, auch nicht über MCP. Die KI wählt nur aus den mitgegebenen Kennungen; ihre Antwort ist ein Vorschlag mit Vorschau. (Nutzer, P12) An Kalender- und Aufgabendienste (Google, CalDAV, Apple Erinnerungen) geht nur, was der Haushalt je Anbindung gewählt hat (nur Titel und Uhrzeit · mit Zutaten · mit Einkaufsliste); Vorgabe aus, Namen, Vorlieben und Unverträglichkeiten nie. (P13) Ein Geburtstag heißt draußen nur „Geburtstag“; Zahl der Gäste, Notizen, Preise, Produkte und Läden gehen nie hinaus (ADR-023). Ein gelöschtes Dokument verschwindet sofort aus `documents`. Im Protokoll `changes` bleibt es 30 Tage (für „Rückgängig“), dann löscht es der Server (B1). Sicherungen bleiben 7 Tage. Echte Daten nie im Repository; die Rezeptsammlung, ihre PDFs und Erfassungsdateien liegen nur in `privat/sammlung/` (ADR-010).

## 12. Teststrategie

Grundsatz: **Neue Logik ohne Test gilt als unfertig.** Ein Fehler bekommt zuerst einen Test, der ihn zeigt.

| Ebene | Werkzeug | Was | Wann |
| --- | --- | --- | --- |
| Typen & Lint | tsc, ESLint, Prettier | Keine Warnungen; Sicherheits- und Schichtregeln | `pnpm check` |
| Unit | Vitest, neben dem Code | Fachlogik, Parser, Abgleich, Adapter (SQLite im Speicher) | `pnpm check` |
| Rundlauf | Vitest | Lesen → Schreiben → Lesen ergibt dasselbe; Import ist idempotent | `pnpm check` |
| Server | Vitest | Router und Endpunkte mit echtem `node:http` auf Port 0 und SQLite im Speicher | `pnpm check` |
| Sicherheits-Fixtures | Vitest | Bösartige Eingaben: Zip-Bomb, Pfad-Traversal, Skript im HTML, interne Adressen beim Link-Import, KI-Antwort außerhalb des Schemas, Pfad-Traversal bei statischen Dateien | `pnpm check` |
| Lieferkette | Skripte | Audit, Lizenzen | `pnpm check` |
| Browser | Playwright | Kernabläufe je Browser und Gerät gegen den echten Node-Server mit frischer Datenbank; null Fremdanfragen, null CSP-Verletzungen, keine Konsolenfehler; ohne Netz (`setOffline`) und mit gestellter Uhr (`page.clock`) für Abfrage und Sperre (ADR-017) | `pnpm test:e2e` |
| Deploy | Skript | Rauchtest im Container (`/api/health`, MIME-Typen), von außen erwartete Statuscodes | `pnpm deploy:server` |
| Manuell | `docs/TESTPLAN.md` | Echte Geräte, Kurzbefehl auf dem iPhone, alles, was Emulation nicht zeigt | Abnahme durch den Nutzer |

**Regeln für Tests:**

- Testdaten sind erfunden. Fixtures bilden echte Strukturen nach, enthalten aber nichts Echtes.
- Echte Beispieldateien (z. B. ein Mela-Export) werden nur lokal in `privat/` geprüft, und berichtet werden nur Zahlen.
- KI und fremde Seiten werden in Tests nie echt aufgerufen; die Tests nutzen erfundene, abgelegte Antworten.
- Tests hängen nicht von Zeit, Zufall oder Reihenfolge ab. Browser-Tests laufen mit **festen Startwerten**, mit `reducedMotion` und ohne Wiederholungen (`retries: 0`, `forbidOnly: true`).
- Jeder Lauf der Browser-Tests beginnt mit leerem Datenordner `.data-e2e/` im Arbeitsordner und festem Einrichtungscode.
- Lage und Größe werden erst gemessen, wenn die Oberfläche ruht (`expect.poll`), und als Zahl geprüft, nicht per Bildvergleich.
- Ein Test, der nur manchmal fehlschlägt, gilt als echter Fehler: einzeln wiederholen (`--repeat-each`), Ursache finden. Nur Zeitüberschreitungen unter hoher Rechnerlast zählen nicht; dann warten und wiederholen.
- Der Port der Browser-Tests wird aus dem Ordnerpfad berechnet, die Zahl der Test-Arbeiter ist begrenzt. So stören sich parallele Sitzungen nicht.
- Lint und Format prüfen nur, was Git kennt. Gitignorierte Pfade stehen auch in den Ignore-Dateien der Werkzeuge.
- Für Browser-Tests nur im Dev-Build vorhandene Debug-Zugänge nutzen, nie in der Produktion.
- **Budgets:** JavaScript der Startseite höchstens 150 KB gzip; Rezeptliste mit 5000 erfundenen Rezepten (`generateRecipes`) lädt und filtert ohne Fehler. Gemessen wird beim Bauen (Größe), nicht mit Zeitlimits in Tests.

**Ein Prüfbefehl:** `pnpm verify` führt alles aus der Tabelle bis einschließlich „Browser“ aus, gibt eine Zeile je Teil aus, Einzelheiten nur bei Fehler, und endet nur mit Exit-Code 0, wenn alles grün ist.

**Erledigt heißt:** `pnpm verify` mit Exit-Code 0, Bericht des Schritts geschrieben, ADR und Handbuch gepflegt, über `scripts/session-land.sh` im Hauptzweig.

## 13. Dokumentation im Projekt

| Datei | Inhalt | Pflege |
| --- | --- | --- |
| `CLAUDE.md` | Regeln für die Zusammenarbeit, Rezept | selten |
| `ARCHITECTURE.md` | Spezifikation, das Soll | Plan-Sitzung, bei Architekturänderungen |
| `docs/PLAN.md` | Tabelle aller Schritte, Beschreibung der offenen, Fallen | nur Plan-Sitzung |
| `docs/adr/NNN-titel.md` | je Entscheidung eine Datei: warum es so ist | der Schritt, dem die Nummer gehört; danach unverändert |
| `docs/schritte/<nr>.md` | Bericht je Schritt: Ergebnis, Prüfzahlen, Schulden, Handprüfung | die Bau-Sitzung des Schritts |
| `docs/STAND.md` | Fertig, offen, Schulden, offene Handprüfungen | **erzeugt** von `scripts/stand.sh` beim Zusammenführen |
| `docs/HANDBUCH.md` | Bedienung, Selbst betreiben, Datenformate für Nutzer | bei sichtbaren Änderungen |
| `docs/TESTPLAN.md` | dauerhafte Handprüfungen | bei neuen Abläufen |
| `deploy.md` | Server-Angaben der eigenen Installation (gitignoriert) | bei Änderungen am Betrieb |
| `privat/` | Interna, echte Daten, Hilfsskripte, Kopie des Web-Profils (gitignoriert) | bei Bedarf |

Der Grund für „eine Datei je ADR und je Schritt“: Parallele Sitzungen berühren keine gemeinsame Datei, und keine Datei wächst ohne Ende. Vorlagen: `docs/adr/000-vorlage.md`, `docs/schritte/000-vorlage.md`.

## 14. Projektstruktur

```
├─ CLAUDE.md · ARCHITECTURE.md · LICENSE · harness.conf · deploy.md (gitignoriert)
├─ .claude/    Freigaben, Sperren (Hooks), Regeln, Skills
├─ docs/       PLAN · STAND (erzeugt) · HANDBUCH · TESTPLAN · SAMMLUNG (Anleitung für Erfassungs-Sitzungen) · adr/ · schritte/
├─ scripts/    session-* · stand · wait-for-load · dev · e2e-server · sammlung/ (Erfassen, Prüfen, Bestand bauen) · Prüf- und Deploy-Skripte
├─ deploy/     Dockerfile · docker-compose.yml, mit Platzhaltern
├─ eslint/     layers.js + Test
├─ src/
│  ├─ domain/     reine Fachlogik: model/ (Schemas, Einheiten, Umrechnung), foods/, ingredients/, ports.ts, random.ts
│  ├─ storage/    sqlite/ (Datenbank, Migrationen, Dokumente, Sicherung, Schlüsselprüfung) · crypto/ (AES-GCM)
│  ├─ importers/  link/ (JSON-LD), mela/ (Datei, ZIP), (P6a) ai/ (Schnittstelle nach dem Muster von OpenAI, Testantworten), fetch/ (sicherer Abruf), image/ (Bilder prüfen und säubern)
│  ├─ app/        Anwendungsfälle und Commands je Bereich (recipes.ts, undo.ts …)
│  ├─ server/     main.ts · cli.ts · config.ts · http/ (Router, statische Dateien, Header, CSP) · auth/ · routes/
│  └─ ui/         Komponenten, Ansichten, api/ (HTTP-Client), local/ (Speicher auf dem Gerät), offline/ (Abgleich, Update), sw/ (Service Worker), theme.css, i18n/de.ts
├─ public/     Manifest und Symbole für den Home-Bildschirm
├─ tests/e2e/  Playwright
└─ privat/     gitignoriert
```

Gitignoriert und in allen Ignore-Dateien: `dist-server/`, `data/` (Entwicklung, Vorgabe von `SMUTJE_DATA_DIR`, mit `dev-key.txt`), `.data-e2e/` (Browser-Tests).

## 15. Plan

Gearbeitet wird in **Schritten**. Reihenfolge, Modell, Abhängigkeiten und berührte Pfade stehen in der Tabelle in `docs/PLAN.md`; die Arbeitsweise steht in `CLAUDE.md`. Hier steht nur die grobe Richtung, aus der Plan-Sitzungen die Schritte ableiten.

- Jeder Schritt hat prüfbare Kriterien („Fertig, wenn“). Nach jedem Schritt läuft die App und der Prüfbefehl ist grün.
- Jeder Schritt wird in einem eigenen Arbeitsordner gebaut und über `scripts/session-land.sh` eingefügt. Der Hauptzweig ist dadurch immer ein geprüfter Stand.
- Erst ein Muster mit Handprüfung, dann die Menge. Das erste Muster ist „Rezept anlegen, ansehen, bearbeiten“ quer durch alle Schichten (Schritte 5 und 6). Vorrat, Plan und Einkaufsliste folgen ihm.

### Meilensteine

| Meilenstein | Woran man ihn erkennt | Schritte |
| --- | --- | --- |
| Fundament | Werkzeugkette, Prüfbefehl, leere Seite | 0 ✓ |
| Datenmodell | Schemas für Rezept (je Person oder feste Menge, Prüfstatus), Plan, Vorrat, Person, Einstellungen; Austauschformat; erfundene Demo-Daten; Rundlauf-Tests | 1 |
| Server & Anmeldung | Node-Server mit SQLite läuft lokal und im Container, persönliche Daten verschlüsselt, Konto je Person, Einrichtungscode, Reset-Befehl | 2, 3, 4 |
| Grundbestand | die eigene Rezeptsammlung erfasst, zusammengeführt und geladen; Unsicheres „zu prüfen“ | 10, 11, 12 |
| Rezepte | Liste, Ansicht, Editor als Muster, mit „zu prüfen“ und „freigeben“; Lebensmittel mit Saison und Verfügbarkeit, in der Datenbank änderbar; Rezeptseiten und Mela-Dateien auslesen | 5, 6, 7, 7a, 7c, 7d, 8, 9 |
| Ohne Netz | App startet ohne Netz, Rezepte vom Gerät, Knöpfe zum Abgleichen, Hinweis auf Neues, Sperre nach 14 Tagen, neue Version auf Tipp (ADR-017) | O1, O2, O3 |
| Import | Link, Foto, Freitext und Mela mit Vorschau, KI-Adapter mit Kostendeckel | P6a |
| Vorräte | Vorrat erfassen (von Hand, Freitext) und ändern, mit Lagerort und Verfallsdatum; „läuft bald ab“; „immer da“; Produkte mit Packung und Preis (mit Verlauf); (Nutzer, P14) Strichcode scannen im Laden (Korb, auch ohne Netz) und zu Hause (Erfassen, Einlagern), lernende Datenbank der Codes, Open Food Facts (per Knopf), Foto mit KI-Vorschlag, Verbrauch und Reste | V1, V2, K1, P6a (Freitext), V3–V9 |
| Planung | Wochenplan von Hand, Einkaufsliste abzüglich Vorrat mit Status je Eintrag, auch ohne Netz, sortiert nach eigenem Laden und Laufweg, „Gekocht“ | W1, E1, E2, E3, L1 |
| Speiseplaner | Vorschläge nach Vorrat, Verfallsdatum, Saison, Crew und Wertungen; vollautomatisch, einzelne Tage, von Hand, ad hoc; Essenszeiten; Kochnotizen mit KI; Planen mit KI | M1–M6, N1, N2 |
| Auswertung | was wie oft gekauft wurde, Kalender-Heatmap, Produkt × Monat, Ausgaben | A1, A2 |
| Kalender | (Nutzer, P12) eigene Kalenderansicht mit Uhrzeiten; Sondertermine und Anlass-Vorschläge; Abo-Link und .ics; Zwei-Wege mit Google und CalDAV; Einkaufsliste in Apple Erinnerungen und Google Tasks | T1–T9 |
| Schnittstelle | Rezept per Kurzbefehl aus dem Teilen-Menü des iPhones (Link, Text, Fotos); Schlüssel mit Vorlagen, einzeln widerrufbar | S1, S2 |
| Einstellungen und Lebensmittel | Seite „Einstellungen“ (Haushalt, KI, Schlüssel, Konten, Personen, Export); Seite „Lebensmittel“ mit Saison und Verfügbarkeit, eigene Lebensmittel; Farbthema aus dem Logo-Grün | C1, G1, G2, F1, F2 |
| Veröffentlichung | läuft geschützt auf dem eigenen Server; Datenschlüssel wechseln, Protokoll nach 30 Tagen; Anleitung „Selbst betreiben“ mit Bau aus dem Quellcode; später ein veröffentlichtes Image; Handprüfung auf allen Geräten | B1, R1, R2 |
| Zentrale und Backschaft | (Nutzer, P23) Ansicht je Gerät mit eigenen Leisten und Seite „Ich“; Gestaltung; Kochmodus „Jetzt kochen“ mit Abhaken; Knopfleiste am Plan-Eintrag; Heute zum Antippen; Liste und Ansicht nebeneinander; Senden mit Auswahl | E8, J1, U1–U4, J2 |
| MCP-Zugang | (Nutzer, P6b) externe KI liest Rezepte, Lebensmittel, Vorrat und Plan und schickt Vorschläge, die Smutje mit Vorschau zeigt; ohne MCP per Kopieren und Einfügen; Rezepte aus dem Chat | Z1–Z5 |

Später: Kassenbon-Foto für den Vorrat, Gesundheitsregeln, Angebote.

## 16. Annahmen & offene Punkte

| Punkt | Annahme / Vorgehen |
| --- | --- |
| Konten | (Nutzer) je Person, dazu Personen ohne Konto; ADR-004 |
| Laufzeit, Datenbank, HTTP-Schicht | Node 26, `node:sqlite`, `node:http`; ADR-003 |
| Selbst betreiben | (Nutzer) Container, ein Haushalt je Installation; ADR-006 |
| Lizenz | (Nutzer) AGPL-3.0-or-later; ADR-006, gesetzt in Schritt 1 |
| Verschlüsselung persönlicher Daten | (Nutzer) Server-Schlüssel, Pflicht; Plan, Vorrat, Einkaufszettel, Personen; ADR-007; Schlüsselwechsel mit `rotate-key` bei gestopptem Server (B1, ADR-033) |
| KI-Modell, Kostenrahmen | ein Modell für Text und Bild, Deckel 5 € im Monat (1 $ zählt als 1 €); ADR-005; (Nutzer, P6a) Vorgabe `anthropic/claude-haiku-5.5`, Anbieter, Schlüssel und Modell nur in der App, verschlüsselt; ADR-029 (I1, I4) |
| Mahlzeiten, Wochenbeginn | Frühstück, Mittag, Abend; Montag; Einstellungen; (Nutzer, P9) je Mahlzeit „wird geplant“, Wunschfenster, spätestens und Minuten zum Kochen je Wochentag (M1) |
| Vorrat erfassen | von Hand und als Freitext über die KI (I6); Kassenbon-Foto später. (Nutzer, P14) Dazu Strichcode scannen mit eigener, lernender Datenbank und auf Wunsch Open Food Facts (neues Netzwerkziel, Vorgabe aus) sowie ein Foto mit KI-Vorschlag für frische Ware; geplant in P15: V3–V9 |
| Korb ohne Netz | (Nutzer, P14) Scans im Laden liegen auf dem Gerät, bis der Korb bestätigt und gesendet ist; erweitert „offline ändern“ aus ADR-017 (ADR-028); V4 |
| Vorrat nachführen | Vorschlag mit Bestätigung bei „Gekocht“ und „Eingeräumt“ (§7); (Nutzer, P14) ebenso beim Korb, ein Tipp übernimmt |
| Saisondaten | eigene Zusammenstellung für Deutschland im Katalog, keine fremde Tabelle, kein Abruf zur Laufzeit (Schritt 7); (Nutzer, P11) Saison und Verfügbarkeit getrennt, Katalog als Vorgabe, die Datenbank gilt, in der App änderbar (ADR-022, Schritte 7c, 7d; Seite P6b) |
| Import per Kurzbefehl | (Nutzer) sofort speichern, „zu prüfen“ |
| Grundmenge, Haushalt, ab 6 Personen | (Nutzer) je Person, feste Menge für Kuchen und Gebäck; Haushalt 2; jede Person ab der 6. zählt 0,8; ADR-010 |
| Bestehende Sammlung | (Nutzer) früh im Plan: Erfassung durch Claude-Sitzungen, nur in `privat/`; ADR-010, Schritte 10–12 |
| Format des Mela-Exports | an einem echten Beispiel in `privat/mela/` prüfen, nur Zahlen berichten; das Beispiel legt der Nutzer vor Schritt 9 ab |
| Schrift, Gestaltung | Systemschrift, Marineblau und Tomatenrot, hell und dunkel (§8); (Nutzer, P10) Logo des Nutzers als App-Symbol, auf Anmeldung und „Heute“, von der AGPL ausgenommen (ADR-021, Schritt O2); (Nutzer, P6b) Salbeigrün als zweiter Akzent für Gutes, Tomatenrot für Achtung (C1); (Nutzer, P17) Farbthema baut auf dem Logo-Grün auf, Gegenfarbe wählt der Nutzer am Kontaktbogen (C1) |
| Name und Adresse der eigenen Installation | vor dem ersten Deploy, in `deploy.md` |
| Updates bei anderen Installationen | Migrationen beim Start, Sicherung davor; (Nutzer, P6b) zuerst Bau aus dem Quellcode mit Anleitung (R1, ADR-034), ein veröffentlichtes Image später (R2), sobald das Repository öffentlich ist |
| MCP-Zugang | (Nutzer, P6b, P17) Claude mit festem Schlüssel im Header (`assistant-read`, `assistant-propose`), kein OAuth; eigene schmale Umsetzung ohne Abhängigkeit unter `/api/mcp`; Lesen von Rezepten, Lebensmitteln, Vorrat, Plan, Einkaufsliste und Ernährung ohne Namen, je Bereich abschaltbar; Schreiben nur als Vorschlag mit Vorschau und als Rezept „zu prüfen“; ohne MCP per Kopieren und Einfügen. Z1–Z5, ADR-036, ADR-037. (Nutzer, P30) Dazu OAuth mit Selbstregistrierung, nur lesen, damit Claude ohne kopierten Schlüssel verbindet (Z6, Z7, ADR-052) |
| Nutzung ohne Netz | (Nutzer) App und Kopie der Daten auf dem Gerät, Abgleich per Knopf, offline nur Statuswechsel der Einkaufsliste, (P15) Körbe und (P22) Einträge der Einkaufsliste aufschreiben (ADR-043), Sperre nach 14 Tagen; ADR-017 |
| Gewichte der Vorschläge, Wertungen, Essenszeiten, Reste, Kochnotizen | P9 |
| Löschen alter Protokolleinträge | täglich, älter als 30 Tage (B1) |
| Ausnahmen je Lebensmittel im Laden (Gang), Aufteilen der Liste auf mehrere Läden | nach der Handprüfung von L1 |
| Konten in der App | (Nutzer, P6b) `admin` legt an (Einmal-Passwort), setzt zurück, entfernt (Person bleibt) und vergibt `admin`; das letzte `admin`-Konto bleibt; jede Person ändert Name und Passwort selbst; Personen ohne Konto legt jedes Konto an; `reset-password` bleibt Notweg (G2) |
| „Keine Zuordnung“ beim Import | (P6b) Liste „Ohne Lebensmittel“ auf der Seite „Lebensmittel“ (F2); direkt aus der Vorschau merken erst nach der Handprüfung von F2 |
| Kalender-Anbindung | (Nutzer, P12, P13) erst Abo-Link und .ics, dann Zwei-Wege mit Google und CalDAV; je einzeln eingeschaltet, Vorgabe aus, Umfang wählt der Haushalt; höchstens stündlich; T2, T5–T7 |
| Sondertermine, Anlässe | (Nutzer, P12, P13) Feiertage berechnet, Geburtstage an der Person, eigene Termine, dazu ein abonnierter Kalender; Schlagworte und Vorlauf je Anlassart; T3–T5 |
| Erinnerungen | (Nutzer, P12, P13) Apple Erinnerungen über Kurzbefehl, Google Tasks über den Server; T8, T9 |
