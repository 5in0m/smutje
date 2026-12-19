# Smutje – Handbuch

Für Menschen, die das Produkt benutzen. Einfaches Deutsch, Begriffe wie in `ARCHITECTURE.md` §2. Ein Schritt ändert diese Datei nur, wenn sie in der Plan-Tabelle unter „berührt“ steht; jeder Abschnitt beschreibt den Stand des Hauptzweigs, nichts Geplantes.

## Wozu es da ist

Smutje ist euer Speise-, Koch- und Haushaltsplan-Assistent, benannt nach dem Schiffskoch, der alles im Blick hat. Er hilft eurem Haushalt, Rezepte zu sammeln, Vorräte im Blick zu behalten und die Woche zu planen. Bisher gibt es die Rezepte; Plan, Vorrat und Einkauf kommen Schritt für Schritt dazu.

## Erste Schritte

### Erster Start

1. **Datenschlüssel erzeugen.** Auf dem Server: `docker compose run --rm <dienst> node dist-server/cli.js generate-key`. Der Befehl gibt eine Zeile mit 43 Zeichen aus. Trage sie in die Datei `.env` neben `docker-compose.yml` ein: `SMUTJE_DATA_KEY=<die 43 Zeichen>`. Die Datei darf nur der Betreiber lesen (Rechte 600). Ohne Schlüssel startet Smutje nicht und nennt diesen Befehl.
2. **Öffentliche Adresse eintragen.** Läuft Smutje hinter https, gehört auch `SMUTJE_PUBLIC_URL=https://…` in die `.env`. Dann ist das Anmelde-Cookie nur über https gültig.
3. **Starten und Einrichtungscode holen.** Solange es kein Konto gibt, schreibt der Server beim Start eine Zeile `Setup code: XXXX-XXXX-XXXX-XXXX` ins Protokoll: `docker compose logs <dienst>`. Bei der Entwicklung steht sie in der Ausgabe von `pnpm dev`.
4. **Erstes Konto anlegen.** Die Seite zeigt „Smutje einrichten“. Gib den Einrichtungscode ein, dazu Anmeldename, deinen Namen und ein Passwort mit mindestens 10 Zeichen. Danach bist du angemeldet und siehst einen Gruß mit deinem Namen; Neuladen oder Antippen zeigt einen anderen. Der Code gilt nur, bis das erste Konto da ist.

### Anmelden und Abmelden

Anmeldename (Kleinbuchstaben, Ziffern, Punkt, Minus, Unterstrich; Großbuchstaben werden klein) und Passwort eingeben, „Anmelden“ tippen. Die Anmeldung hält 14 Tage und verlängert sich, solange man Smutje benutzt. „Abmelden“ beendet sie auf diesem Gerät.

Nach 5 falschen Passwörtern für denselben Anmeldenamen (oder 50 insgesamt) innerhalb von 15 Minuten heißt es „Zu viele Versuche. Bitte warte … Minuten.“ Danach geht es wieder.

**Suchmaschinen.** Smutje sperrt Suchmaschinen und KI-Crawler (`/robots.txt`, `/agents.txt`, Meta-Angaben, Header). Das ist eine Bitte, die sich seriöse Dienste halten; der Schutz deiner Daten ist die Anmeldung. Die Adresse selbst steht trotzdem in öffentlichen Zertifikats-Protokollen und im DNS.

### Konten und Personen

Jede Person im Haushalt bekommt ein eigenes Konto. Personen ohne Konto (z. B. Kinder) stehen nur unter „Personen“. Alles hier geht nur mit Verbindung.

**Konten** (`/einstellungen/konten`, nur ein Konto, das alles darf). „Konto anlegen“ mit Anmeldename und Name legt ein Konto mit der Rolle „Mitglied“ und eine neue Person an. Smutje zeigt das Einmal-Passwort (20 Zeichen) genau einmal; gib es der Person, sie ändert es unter „Mein Konto“. Je Konto gibt es:

- **„Darf alles“ / „Nur Mitglied“:** gibt oder nimmt die Rolle des ersten Kontos (Haushalt, KI und Konten verwalten). Ein Konto muss immer alles dürfen; das letzte lässt sich weder herabstufen noch entfernen („Ein Konto muss alles dürfen.“). Gibst du deine eigene Rolle ab, lädt Smutje neu und zeigt dir die Einstellungen ohne „Konten“.
- **„Passwort zurücksetzen“** (mit Bestätigung): ein neues Einmal-Passwort; die Person wird auf allen Geräten abgemeldet.
- **„Entfernen“** (mit Bestätigung): Das Konto ist weg, seine Anmeldungen und Schlüssel gelten sofort nicht mehr. Die Person bleibt im Haushalt, ohne Konto.

Beim eigenen Konto (mit „du“ markiert) gibt es nur die Rolle; das eigene Passwort änderst du unter „Mein Konto“. Nichts davon lässt sich mit „Rückgängig“ zurücknehmen.

**Mein Konto** (`/einstellungen/mein-konto`, jedes Konto). Den eigenen Namen ändern (mit „Rückgängig“). Das Passwort ändern: jetziges Passwort und zweimal das neue (mindestens 10 Zeichen). Ein falsches jetziges Passwort zählt wie ein falscher Anmeldeversuch (nach 5 Fehlern 15 Minuten Pause). Danach bist du auf allen anderen Geräten abgemeldet, auf diesem nicht. „Auf allen Geräten abmelden“ beendet nach einer Rückfrage alle Anmeldungen, auch diese; Schlüssel für Kurzbefehle bleiben gültig (widerrufen unter „Schlüssel“).

**Personen** (`/einstellungen/personen`, jedes Konto). Alle, für die Smutje mitplant; wer ein Konto hat, trägt den Nebentext „hat ein Konto“. Personen hinzufügen, umbenennen und entfernen geht mit „Rückgängig“. Eine Person mit Konto lässt sich erst entfernen, wenn ihr Konto entfernt ist.

**Vorlieben.** Unter „Personen“ steht bei jeder Person der Knopf „Vorlieben“. Jedes Konto kann sie für jede Person ändern, auch für Kinder ohne Konto:

- **Ernährung:** isst alles, pescetarisch, vegetarisch oder vegan.
- **Mag nicht:** Lebensmittel, die die Person nicht mag. Sie senken später die Punkte eines Vorschlags.
- **Verträgt nicht:** Lebensmittel, die die Person nicht verträgt. Rezepte damit schlägt Smutje später nie vor.
- **Ganze Gruppen meiden:** statt jedes Lebensmittel einzeln ganze Gruppen, etwa „Schalenfrüchte (Nüsse)“ oder „Laktose“. Unter „Allergene und Unverträglichkeiten“ (die 14 EU-Allergene, Laktose, Fruktose, Sorbit, Histamin) schlägt Smutje Rezepte mit einem Lebensmittel der Gruppe nie vor. Die „Kreuzallergien“ (Birke, Erle, Hasel; Beifuß; Latex) senken nur die Punkte. Ist eine Gruppe an, klappst du darunter die enthaltenen Lebensmittel auf; ein abgewähltes Häkchen ist eine Ausnahme (z. B. Walnuss vertragen). Smutje prüft nur Zutaten, die einem Lebensmittel zugeordnet sind. Welche Gruppen ein Lebensmittel hat, steht im Steckbrief („Enthält: …“) und lässt sich im Editor unter „Enthält“ ändern; die Vorgaben dafür kommen mit späteren Schritten. KI-Assistenten sehen nur die Zahl der Personen je Gruppe, nie Namen oder Ausnahmen.
- **Für die Nährwerte:** Geschlecht (weiblich, männlich, keine Angabe) und Bewegung im Alltag (wenig, mittel, viel). Beides ist freiwillig, wird nur für die Richtwerte der Wochenbilanz gebraucht und bleibt im Haushalt: KI-Assistenten, Kalender und Protokoll sehen es nie. Das Alter kommt aus dem Geburtsjahr am Geburtstag.

In „Lebensmittel suchen“ tippst du den Anfang eines Namens oder einer Schreibweise und tippst auf einen Treffer; mit „×“ nimmst du ihn wieder heraus. Die Lebensmittel kommen vom Gerät, mit den Rezepten: Steht „Noch keine Lebensmittel auf diesem Gerät“, gleiche zuerst die Rezepte ab. „Speichern“ zeigt „Vorlieben gespeichert“ mit „Rückgängig“. Das geht nur mit Verbindung. Vorschläge, die das nutzen, kommen mit späteren Schritten.

**Notweg ohne Oberfläche.** Auf dem Server: `docker compose exec <dienst> node dist-server/cli.js reset-password <anmeldename>` setzt ein neues Passwort (siehe „Wenn etwas nicht geht“), `add-account <anmeldename> "<Name>"` legt ein Konto an, `list-accounts` zeigt alle.

## Bedienung

„Heute“ ist die Startseite, „Rezepte“ die Sammlung, „Vorrat“ das, was im Haus ist. Hell oder dunkel richtet sich nach der Einstellung des Geräts. Alles geht mit Maus, Tastatur (Tab, Enter) und Touch.

### Zentrale und Backschaft

Smutje hat zwei Gesichter:

- **Zentrale** am Mac, PC und Tablet: alles zum Pflegen und Planen. Das Menü steht links: Heute, Plan, Rezepte, Lebensmittel, Produkte, Vorrat, Einkauf, Läden, Auswertung, Einstellungen, ganz unten „Ich“.
- **Backschaft** am Telefon: das Nötige für heute, zum Einkaufen und Kochen. Das Menü steht unten mit fünf Punkten: Heute, Einkauf, Rezepte, Vorrat, Ich. Den Wochenplan erreichst du über „Zum Wochenplan“ auf „Heute“, Lebensmittel und Produkte über den Vorrat, Einstellungen, Läden und Auswertung über „Ich“.

Am Telefon ist die Leiste unten dunkelgrün; der gewählte Bereich hat eine hellgrüne Pille hinter dem Symbol.

Tippst du am Telefon in ein Textfeld, rückt es nach oben, damit Text und Vorschläge über der Tastatur bleiben; die Leiste unten ist solange ausgeblendet.

Unter Ich › Dieses Gerät wählst du den Farbmodus: Automatisch (wie das Gerät), Hell oder Dunkel. Im dunklen Modus ist die Leiste unten ein tiefes Grün.

Darunter wählst du, wie die Leiste unten auf dem Telefon aussieht: Kräftig (grün, so ist es vorgegeben) oder Schlicht (in den Farben der Seite, im dunklen Modus also dunkel). Die Wahl gilt nur für dieses Gerät.

Von selbst zeigt ein Gerät ab 700 px Breite **und** 560 px Höhe die Zentrale, sonst die Backschaft. Ein gedrehtes Telefon bleibt also Backschaft, ein iPad ist hoch und quer Zentrale.

**Liste und Ansicht nebeneinander:** Ist das Fenster der Zentrale mindestens 1100 px breit (Mac, PC), stehen bei Rezepten, Lebensmitteln und Produkten links die Liste und rechts das Gewählte, zum Ansehen oder Bearbeiten. Ein Klick links wechselt nur die rechte Seite; Suche, Filter und Bildlaufposition der Liste bleiben stehen, das Gewählte ist links hervorgehoben. Was du rechts speicherst, zeigt die Liste sofort. Ist noch nichts gewählt, steht rechts „Wähle links …“. Schmalere Fenster und das iPad zeigen eine Spalte wie bisher. Der Wochenplan nutzt in der Zentrale die ganze Breite.

**„Ich“** (Adresse `/ich`) gehört jedem Haushaltsmitglied:

- **Ich bin:** Wähle, wer du auf diesem Gerät bist. Dafür braucht es Verbindung.
- **Meine Vorlieben:** Ernährung, „Mag nicht“ und „Verträgt nicht“ der gewählten Person, mit „Speichern“.
- **Mein Konto:** Name und Passwort.
- **Dieses Gerät:** „Automatisch“, „Zentrale“ oder „Backschaft“. So zeigt etwa ein iPad in der Küche die Backschaft. Die Wahl gilt sofort; darunter steht, welche Ansicht gerade gilt. Darunter schaltet „Hinweise zu Knöpfen“ die Hinweise auf diesem Gerät an oder aus (siehe unten).
- **Einstellungen** und **Abmelden**.

Ansicht, „Hinweise zu Knöpfen“ und „Ich bin“ merkt sich nur dieses Gerät, nicht der Server. Nach dem Abmelden bleiben Ansicht und Hinweise, „Ich bin“ ist dann leer.

Unten auf der Seite Einstellungen stehen die Version und ein Link zum Quellcode (Lizenz AGPL). In einer selbst gebauten Fassung aus der Werkstatt steht dort „Entwicklungsstand“.

### Knöpfe und Hinweise

**Farben.** Ein dunkelgrüner Knopf ist das, was man auf einer Seite meistens tut oder womit ein Ablauf endet, etwa „Einlagern“ im Vorrat; es gibt höchstens einen je Seite, Karte oder Dialog. Hellgrüne Knöpfe sind alle weiteren Aktionen. Grüner Text mit Symbol ohne Fläche führt auf eine andere Seite und ändert nichts, etwa „Produkte“ im Vorrat. Rot umrandet heißt löschen, verwerfen oder zurücksetzen. Umschalter wie „Lebensmittel · Haushalt“ wählen nur, was du siehst.

**Symbole.** Die meisten Knöpfe zeigen ein Symbol: Plus für Neu, Häkchen für Speichern, Kreuz für Schließen, Pfeile für vorige und nächste Woche, ein Kästchen mit Pfeil für Einlagern und so fort. Knöpfe, die sich in jeder Zeile wiederholen (etwa „+“ im Wochenplan), zeigen nur das Symbol.

**Hinweise.** Jeder Knopf sagt in einem Satz, was er tut. Am Rechner erscheint der Hinweis, wenn die Maus eine halbe Sekunde auf dem Knopf ruht, und sofort, wenn du mit der Tab-Taste hinkommst; `Esc` schließt ihn. Am iPhone und iPad drückst du den Knopf eine halbe Sekunde lang: Der Hinweis erscheint, und der Knopf löst dabei nicht aus. Er verschwindet nach 4 Sekunden oder beim nächsten Tipp. „Jetzt kochen“ hat seinen eigenen langen Druck (gekocht eintragen); dort gibt es den Hinweis nur am Rechner. Unter „Ich“ › „Dieses Gerät“ schaltet „Hinweise zu Knöpfen“ sie für dieses Gerät aus; Bildschirmleser wie VoiceOver lesen den Text trotzdem vor.

**Ungespeicherte Änderungen.** Hast du im Rezept-Editor etwas getippt und gehst weg, ohne zu speichern (über „Abbrechen“, einen Menüpunkt oder Zurück, am iPhone auch mit Wischen vom Rand), fragt Smutje „Änderungen verwerfen?“. „Weiter bearbeiten“ lässt alles stehen, wie es ist; „Verwerfen“ geht weiter, und das Getippte ist weg. Beim Neuladen oder Schließen des Fensters fragt der Browser mit seinen eigenen Worten. Ohne Änderung fragt nichts. Die übrigen Editoren und Dialoge folgen.

Das gilt auf allen Seiten: Einkauf, Rezepte, Plan, Kochen, Vorrat, Lebensmittel, Haushaltsartikel, Produkte, Läden, Auswertung, Einstellungen und Anmeldung. Ein Knopf, der gesperrt ist (etwa ohne Netz), zeigt keinen Hinweis, weil die Maus ihn dann nicht erreicht; der Text steht trotzdem für Bildschirmleser am Knopf.

### Rezepte

**Liste.** Unter „Rezepte“ stehen alle Rezepte nach Titel. Das Suchfeld filtert beim Tippen. Unter jedem Titel steht die Grundmenge („je Person“ oder z. B. „24 Stück“), die Gesamtzeit und die Schlagworte. „Zu prüfen (…)“ zeigt nur Rezepte, die noch jemand ansehen soll.

**Suche nach Zutaten.** Das Suchfeld findet Titel, Schlagworte und Zutaten, egal ob groß oder klein, mit oder ohne Umlaute („Mohre“ findet „Möhre“). Mehrere Begriffe trennst du mit Komma: „Lauch, Kartoffel“ zeigt nur Rezepte, in denen beides vorkommt (höchstens 8 Begriffe). Dabei zählen auch die anderen Schreibweisen des zugeordneten Lebensmittels: „Lauch“ findet ein Rezept mit „Porree“, wenn die Zutat dem Lebensmittel „Lauch“ zugeordnet ist. Mit dem Häkchen **„Ungefähr“** verzeiht die Suche Tippfehler: „Kartofel“ findet „Kartoffeln“, „Zuchini“ findet „Zucchini“. Bei Wörtern mit 4 bis 7 Buchstaben darf ein Buchstabe abweichen, ab 8 Buchstaben zwei; kürzere Wörter wie „Ei“ müssen stimmen. Das Häkchen merkt sich das Gerät, anfangs ist es aus. Die Suche liest vom Gerät und geht auch ohne Netz.

**Filter und Sortierung.** Die Knöpfe „Zu prüfen (…)“, „Im Plan“, „Nicht geplant“, „Saison“, „Lieblinge“ und „Sofort bereit“ lassen sich kombinieren; es erscheinen nur Rezepte, auf die alle gewählten Filter zutreffen. „Im Plan“ (ab heute eingeplant und noch nicht gekocht) und „Nicht geplant“ schließen sich aus: Der eine schaltet den anderen ab. Beide sind gesperrt, solange auf dem Gerät kein Plan liegt („Erst den Plan abgleichen.“). „Sofort bereit“ zeigt Rezepte, von denen ein Rest oder Vorgekochtes im Vorrat liegt, mit der Zeile „Bereit: 3 Portionen im Tiefkühler, bis 02.04.2027“ (das Gericht, das am kürzesten hält); der Knopf ist gesperrt, solange auf dem Gerät kein Vorrat liegt („Für „Sofort bereit“ erst den Vorrat abgleichen.“). „Alle“ setzt die Filter zurück. Unter „Sortieren“ wählst du „A–Z“ (mit Buchstaben als Zwischenüberschrift), „Lange nicht gekocht“ (nie gekochte zuerst, dann die ältesten) oder „Saison zuerst“ (die mit den meisten Zutaten in Saison oben). Die Wahl merkt sich das Gerät. Alles liest vom Gerät und geht auch ohne Netz.

**Lieblinge.** Unter dem Namen eines Rezepts steht, wer es liebt, etwa „♥ Anna · 👍 Ben“: ♥ ist das Herz („Lieblingsrezept“), 👍 ist Daumen hoch („Lieblingsessen“); wer beides gesetzt hat, steht als „♥👍 Anna“. Der Knopf „Lieblinge“ zeigt nur Rezepte, die jemand im Haushalt so markiert hat. Die Lieblinge kommen mit „Rezepte abgleichen“ aufs Gerät; ein neues Herz oder ein neuer Daumen erscheinen in der Liste also erst nach dem nächsten Abgleich. Dafür geht der Filter auch **ohne Netz**, mit allen Namen vom letzten Abgleich.

**Plan-Info im Rezept.** Unter „Jetzt kochen“ steht „Im Plan:“ mit den nächsten Terminen, etwa „Mi. 25.11. Abendessen“ (höchstens drei, dann „+2 weitere“); ein Tipp öffnet die Woche an diesem Tag. Ist nichts geplant, steht „Nicht im Plan“. Weiß Smutje, wann du es zuletzt gekocht hast, folgt „· Zuletzt gekocht: 12.11.2026“. Die Angaben kommen vom Plan auf dem Gerät und sind so aktuell wie der letzte „Plan abgleichen“.

**Anlegen.** „Neues Rezept“ öffnet den Editor. Die Zutaten schreibst du einfach untereinander, eine je Zeile:

```
200 g Linsen
1 ½ EL Olivenöl
2–3 Möhren, gewürfelt
Salz
Für die Soße:
200 ml Sahne
```

Smutje erkennt Menge, Einheit, Name und Notiz (nach dem Komma oder in Klammern). Einheiten sind unter anderem g, kg, ml, l, TL, EL, Stück, Bund, Dose, Packung, Becher und Flasche („2 Flaschen Bier“, „1 Fl. Weißwein“); auch eine Packung am Produkt gibt es in Flaschen, etwa „6 Flasche“. Eine Zeile mit Doppelpunkt am Ende beginnt eine Gruppe. Unter dem Feld zeigt „So versteht Smutje die Zutaten“, wie er jede Zeile gelesen hat. Die Zubereitung trennst du in Schritte durch eine Leerzeile, Schlagworte durch Komma. „Speichern“ legt das Rezept an, „Abbrechen“ verwirft die Eingabe.

**Nährwerte.** Unter den Zutaten steht bei einem Rezept „je Person“ eine Zeile „Je Portion: 540 kcal · 22 g Eiweiß · 18 g Fett · …“, bei einem Rezept mit fester Menge „Ganzes Rezept: …“. Smutje rechnet die gezeigten Mengen mit den Werten je 100 g der Lebensmittel aus; Stück, Zehe, Bund, Scheibe, Zweig, Blatt und Stange rechnet es über das Gewicht des Lebensmittels in Gramm um; „3 Knoblauchzehen“ zählen als 3 Zehen. Ändern sich die Personen, ändert sich die Zeile nicht (nur ab der 6. Person, weil dort je Kopf weniger gerechnet wird). Zutaten ohne Menge („Salz nach Geschmack“) zählen nicht mit. Zutaten mit Menge, für die Smutje nichts rechnen kann (kein Lebensmittel, keine Werte, keine Umrechnung in Gramm), stehen darunter als „Ohne Werte: …“; die Summe ist dann niedriger als die Wirklichkeit. Hat keine Zutat Werte, fehlt die Zeile ganz. Quelle ist der Bundeslebensmittelschlüssel (BLS 4.0) des Max Rubner-Instituts; es sind Richtwerte, keine Analyse.

**Zahlen.** Zahlen schreibst du mit Komma (1,5); ein Punkt vor drei Ziffern trennt Tausender (1.000 = tausend). Eine Menge, die Smutje nicht lesen kann, wird direkt am Feld gemeldet, bevor etwas gespeichert wird; im Bestand und im Korb bleibt sie nicht mehr still weg.

**Grundmenge.** Die meisten Gerichte sind „je Person“: Du schreibst die Mengen so ab, wie sie im Rezept stehen, und gibst an, für wie viele Personen sie gelten („Mengen im Textfeld gelten für … Personen“). Smutje rechnet sie auf eine Person um und merkt sich die Zahl als „Original für … Personen“. Kuchen, Kekse oder ein Blech Ofengemüse haben dagegen eine „feste Menge“, zum Beispiel `1` `Springform (26 cm)` oder `24` `Stück`; ihre Mengen bleiben, wie sie sind.

**Ansehen und umrechnen.** Ein Rezept „je Person“ zeigt die Mengen für euren Haushalt (Vorgabe: 2 Personen). Mit „−“ und „+“ stellst du 1 bis 100 Personen ein. Bis zur 5. Person rechnet Smutje jede Person voll, ab der 6. Person nur noch 0,8 davon, weil größere Runden erfahrungsgemäß weniger je Kopf essen; darunter steht dann ein Hinweis. Gerundet wird nur beim Anzeigen, sinnvoll je Einheit (Gramm auf 5 oder 10, Löffel auf halbe). Ein Rezept mit fester Menge stellst du in Stufen um: ½, 1, 1½, 2, 3 oder 4 Mal.

**Zu prüfen und freigegeben.** Rezepte, die Smutje nicht selbst geschrieben hat (später: Import, Rezeptsammlung), kommen als „zu prüfen“ herein. Oben im Rezept steht ein Kasten mit den Hinweisen, etwa „Unsicher erkannt“ und welches Feld es betrifft. Passt alles, tippst du „Freigeben“. In der Liste macht „Alle ohne Hinweis freigeben“ das für alle Rezepte, die keinen Hinweis haben.

**Lebensmittel im Editor.** Unter „So versteht Smutje die Zutaten“ steht der Abschnitt „Lebensmittel“: je Zutat das Lebensmittel, das beim Speichern gilt, oder „–“ mit „wird beim Speichern zugeordnet, wenn möglich“. Beim Speichern behält Smutje jede Zuordnung, die das Rezept schon hatte (auch aus dem Import); neue Zeilen ordnet er nach denselben Regeln wie beim Import zu (gemerkte Schreibweisen, Katalog), nie mit KI. „Ändern“ wählt ein anderes Lebensmittel; weicht die Schreibweise vom Namen des Lebensmittels ab, merkt Smutje sie sich beim Speichern, wie beim Import. Bei einer Zutat ohne Zuordnung gibt es außerdem „Neues Lebensmittel“ und „Nie zuordnen“ wie in der Vorschau von „Rezept hinzufügen“. Eine Zuordnung von Hand auf „keine“ gibt es im Editor nicht; dafür ist „Nie zuordnen“ da. Ohne Verbindung zeigt der Abschnitt die Zuordnungen nur an.

**Bearbeiten und löschen.** „Bearbeiten“ öffnet den Editor mit allen Feldern. Hat inzwischen jemand anderes das Rezept geändert, überschreibt Smutje nichts, sondern bittet dich, neu zu laden. „Löschen“ fragt einmal nach.

**Löschen fragt nach.** Vorrat, Produkt, Laden, Plan-Eintrag, Einkaufstermin, Sondertermin, Lebensmittel und Haushaltsartikel fragen vor dem Löschen „„Name“ löschen?“. „Abbrechen“ lässt alles stehen; nach „Löschen“ gibt es weiter „Rückgängig“. Ein gelöschter Laden meldet „Laden gelöscht“.

**Leerer Name.** Bei Personen, Konten, Mein Konto und KI-Schlüssel bleibt der Knopf an; ohne Eingabe steht „Bitte ausfüllen.“ am Feld und nichts wird gesendet.

**Rückgängig.** Nach jedem Speichern, Löschen und Freigeben steht 10 Sekunden lang unten ein Hinweis mit „Rückgängig“. Danach heißt der Knopf „Wiederholen“. Hat sich das Rezept inzwischen wieder geändert, geht es nicht mehr, und Smutje sagt das.

**Mehrere Geräte.** Ändert jemand auf einem anderen Gerät etwas, steht nach spätestens einer Minute am Knopf „Rezepte abgleichen“ „… neu auf dem Server“ (siehe „Ohne Netz und Abgleich“). Geholt wird erst, wenn du tippst; nichts lädt sich von selbst neu. Bist du gerade im Editor eines Rezepts, das anderswo geändert wurde, erscheint ein Hinweis; deine Eingabe bleibt. Liste und Ansicht der Rezepte lesen vom Gerät. Ohne Netz kannst du Rezepte lesen, aber nicht ändern: „Neues Rezept“, „Bearbeiten“, „Löschen“ und „Freigeben“ sind dann gesperrt, darüber steht „Ohne Verbindung kannst du nur lesen.“

**Demo-Rezepte.** Für eine leere Sammlung lädt der Betreiber sieben erfundene Rezepte: bei der Entwicklung `pnpm cli demo-recipes`, auf dem Server `docker compose exec <dienst> node dist-server/cli.js demo-recipes`.

### Wertungen

In der Rezeptansicht steht unter den Zutaten der Abschnitt „Wertungen“. Jedes Konto kann dort für jede Person eintragen, wie sie das Rezept findet. Alles ist freiwillig; Smutje plant auch ohne Wertungen.

- **Daumen:** 👍 heißt „Lieblingsessen, geht immer“ (grün), 👎 „mag ich nicht“ (rot). Ohne Daumen gilt das Rezept als „ab und zu“. Unter dem Daumen steht die Bedeutung. Ein Tipp auf den gesetzten Daumen nimmt ihn wieder weg.
- **Herz:** „Lieblingsrezept“ dieser Person.
- **Abstand (Tage):** So viele Tage soll es mindestens dauern, bis es das Gericht wieder gibt. Das ist eine weiche Regel. Leer gelassen gelten später die Startwerte, sie stehen als Platzhalter im Feld: bei 👍 1 Tag, sonst 7. Erlaubt sind 0 bis 365 Tage.

Gespeichert wird beim Tippen, das Feld „Abstand“ beim Verlassen. Danach steht 10 Sekunden lang „Rückgängig“ unten. Wertungen gibt es nur mit Verbindung („Wertungen gibt es nur mit Verbindung.“); sie liegen verschlüsselt auf dem Server und nicht auf dem Gerät. Wird ein Rezept oder eine Person gelöscht, gehen ihre Wertungen mit; „Rückgängig“ bringt sie zurück. Auf Vorschläge wirken die Wertungen, siehe „Vorschläge“.

### Kochnotizen

In der Rezeptansicht gehört zu jedem Schritt der Knopf „Notiz“. Er öffnet ein Feld, in das du schreibst, was bei euch anders ist, z. B. „Bei uns 10 Minuten länger“. Die Notiz steht danach in Kursiv unter dem Schritt. Ein leeres Feld löscht sie wieder. Unter den Schritten steht „Unsere Notizen“, ein Freitext für alles Übrige; „Ändern“ öffnet ihn.

- Die Notizen erscheinen auch bei „Jetzt kochen“, dort nur zum Lesen, unter dem Schritt und unter der Anleitung.
- Ändern geht nur mit Verbindung („Ändern geht nur mit Verbindung.“); lesen kannst du sie auch ohne. Nach dem Speichern steht „Notiz gespeichert“ mit „Rückgängig“.
- Beim erneuten Import desselben Rezepts („Übernehmen“) bleiben deine Notizen. Gibt es einen Schritt nicht mehr, steht seine Notiz am Ende von „Unsere Notizen“ als „Schritt 3: …“.
- Im Editor gibt es ein Textfeld für alle Schritte. Eine Notiz folgt ihrem Schritt, wenn du ihn verschiebst; wird der Text eines Schritts geändert, bleibt die Notiz an seiner Stelle. Fällt ein Schritt weg, geht die Notiz nach „Unsere Notizen“.
- **Austauschdatei:** Der Export schreibt jetzt `"version": 2` und enthält die Notizen. Dateien mit `"version": 1` liest Smutje weiter. Ein älteres Smutje lehnt Version 2 ab; wer zwischen zwei Installationen tauscht, aktualisiert zuerst.
- Die Felder sind neu: Ein Gerät mit alter App meldet nach dem Update „Jetzt laden“, bis du es einmal tippst.

#### Kochnotizen mit KI

Unter den Schritten steht „Nach dem Kochen notieren“. Dort schreibst du in einem Satz, was anders war, z. B. „Die Hälfte Zucker reicht, 10 Minuten länger im Ofen.“

- **„Mit KI auswerten“** schlägt Änderungen am Rezept vor: eine andere Menge, eine Zutat weglassen oder dazu, eine Notiz zu einem Schritt oder in „Unsere Notizen“. Jede Änderung steht als Karte mit „vorher“ und „nachher“ und dem Grund der KI da. Du tippst je Karte „Annehmen“ oder „Ablehnen“; nichts ist vorher gewählt. „Übernehmen (n)“ schreibt die angenommenen Änderungen in einem Schritt ins Rezept; danach steht „Rezept geändert“ mit „Rückgängig“.
- Mengen auf den Karten gelten für deinen Haushalt (Einstellungen › Haushalt), gespeichert wird wie immer je Person.
- Schreibst du danach einen anderen Text und tippst wieder „Mit KI auswerten“, ersetzen die neuen Karten die alten. Der Text und die Vorschläge werden nicht gespeichert.
- Vorschläge der KI, die nicht zum Rezept passen (eine Zutat, die es nicht gibt, eine unmögliche Menge), fallen weg; darüber steht, wie viele es waren.
- **„Als Notiz speichern“** geht immer, auch ohne KI: Der Text kommt mit dem heutigen Datum ans Ende von „Unsere Notizen“, z. B. „21.11.2026: Mehr Zimt.“
- Ist die KI nicht eingerichtet oder der Monatsdeckel erreicht, fehlt „Mit KI auswerten“, und ein Hinweis sagt es. Antwortet die KI nicht, bleibt „Als Notiz speichern“.
- An die KI gehen nur das Rezept (Titel, Zutaten, Schritte) und dein Text, keine Namen, kein Vorrat, kein Plan und keine bisherigen Notizen. Jede Auswertung kostet wie ein Import.
- Nur mit Verbindung.

### Rezepte hinzufügen

Unter „Rezepte“ öffnet „Rezept hinzufügen“ eine Seite mit vier Wegen. Sie geht nur mit Verbindung; ohne Netz ist der Knopf gesperrt. Oben steht, was die KI diesen Monat gekostet hat, oder warum sie gerade nicht verfügbar ist.

- **Link:** Adresse der Rezeptseite einfügen. Hat die Seite Rezeptdaten (die meisten großen Rezeptseiten), liest Smutje sie ohne KI. Sonst liest die KI den Text der Seite.
- **Foto:** bis zu 4 Fotos wählen, etwa beide Seiten eines Kochbuchs. Das iPhone wandelt seine Fotos dabei selbst in JPEG; Smutje verkleinert sie im Browser auf höchstens 2048 Pixel und schickt sie ohne Ortsangaben an die KI. Fotos werden nicht gespeichert. Dafür braucht es ein Modell, das Bilder liest.
- **Text:** ein Rezept als Text einfügen (bis 100 000 Zeichen), zum Beispiel aus einer Nachricht.
- **Datei:** ein Mela-Export (`.melarecipe`, `.melarecipes`) oder eine Smutje-Datei (`.json`), auch mit vielen Rezepten.

„Vorschau holen“ liest die Quelle; mit KI kann das bis zu einer Minute dauern. Gespeichert wird dabei noch nichts.

**Vorschau.** Ein Rezept zeigt Smutje ganz: Titel, Grundmenge, Zutaten, Zubereitung und Hinweise. Bei einer Datei mit mehreren Rezepten steht oben „… neu · … schon da · … geändert“ und darunter eine Liste mit Häkchen; ein Tipp auf den Titel klappt das Rezept auf. Neue und geänderte Rezepte sind angehakt, unveränderte ausgegraut. „Speichern (…)“ legt alle gewählten Rezepte mit einem Tipp als „zu prüfen“ an; danach steht 10 Sekunden lang „Rückgängig“ bereit. Bei einem einzelnen Rezept landest du danach in diesem Rezept, sonst in der Liste „Zu prüfen“. Feinarbeit machst du dort im Editor.

**Schon da?** Smutje erkennt ein Rezept wieder, das schon einmal über denselben Link oder dieselbe Datei kam. Hat es sich geändert, steht „Was sich ändert“ mit „Bisher“ und „Neu“ je Feld. „Behalten“ (Vorgabe) lässt dein Rezept, wie es ist; „Übernehmen“ ersetzt es durch die neue Fassung, die dann wieder „zu prüfen“ ist.

**Lebensmittel und Lernen.** Unter „Lebensmittel“ steht je Zutat, welches Lebensmittel Smutje erkannt hat und woher: „aus der Quelle“, „gemerkt“ (eine frühere Korrektur von euch), „erkannt“ (Name oder Schreibvariante aus dem Katalog), „Vorschlag der KI“ (farbig umrandet) oder „ohne Zuordnung“. „Ändern“ öffnet eine Auswahl aller Lebensmittel. Was du dort auf ein Lebensmittel änderst, merkt sich Smutje beim Speichern für das nächste Mal; „Keine Zuordnung“ merkt er sich nicht.

**Zutat ohne Lebensmittel.** Steht bei einer Zutat „ohne Zuordnung“, gibt es daneben zwei Knöpfe:

- **„Neues Lebensmittel“** öffnet darunter ein kleines Formular. Der Name kommt aus der Zutat; Abteilung (Vorgabe „Sonstiges“), Ernährungsart (Vorgabe „vegan“) und die Monate („Im Laden erhältlich“: alle, „Saison“: keine) stellst du selbst ein. Ist die KI eingerichtet, füllt „Angaben vorschlagen“ Abteilung, Ernährungsart und Monate aus; die Felder sind dann farbig umrandet, „Vorschlag der KI – bitte prüfen.“. An die KI geht dabei nur der Name. „Anlegen“ legt das Lebensmittel **sofort** an, auch wenn du das Rezept danach nicht speicherst, und ordnet es der Zutat zu. „Rückgängig“ im Hinweis nimmt es wieder weg; später geht das über „Löschen“ auf der Seite „Lebensmittel“.
- **„Nie zuordnen“** fragt nach und trägt den Text in die Liste „Ohne Lebensmittel“ ein (etwa „Wasser“). Die Zeile zeigt dann „nie zuordnen“, dieselbe Zutat in anderen Rezepten der Vorschau ebenso. Künftige Importe ordnen diesen Text keinem Lebensmittel mehr zu; zurücknehmen lässt sich das auf der Seite „Lebensmittel“ unter „Ohne Lebensmittel“.

Beides geht nur mit Verbindung.

**Ohne KI.** Ohne Schlüssel, mit Deckel 0 oder wenn der Deckel erreicht ist, gehen Links mit Rezeptdaten und Dateien trotzdem. Einen Text oder eine Seite ohne Rezeptdaten speichert Smutje dann mit dem Text als Notiz und dem Hinweis „Automatisch nicht erkannt“, damit du das Rezept im Editor fertig machen kannst. Fotos gehen ohne KI nicht.

### Wochenplan

**Woche.** „Plan“ im Menü zeigt oben heute und darunter die sechs folgenden Tage; ein Sprung auf einen Tag (`/plan?tag=…`) zeigt diesen Tag und die sechs folgenden. Wer lieber Kalenderwochen sieht, stellt unter Einstellungen › Haushalt „Wochenansicht beginnt“ auf „am Wochenbeginn“; dann beginnt die Woche mit dem Wochentag aus den Einstellungen (Vorgabe Montag). ‹ und › verschieben um sieben Tage. Wochenbilanz, Gesundheitsregeln, Monatsansicht und Statistik zählen weiter nach Kalenderwochen. Auf dem Telefon steht jeder Tag untereinander, darin die Mahlzeiten (Vorgabe Frühstück, Mittag, Abend). Ab etwa Tablet-Breite sind die Tage Spalten und die Mahlzeiten Zeilen. Heute ist farbig markiert. Unter der Überschrift steht der Zeitraum, darunter in einer Zeile ‹ (vorherige Woche), „Heute“ und › (nächste Woche); „Heute“ springt zurück. Die Adresse merkt sich die Woche (`/plan?tag=2026-11-20`), so kannst du sie als Lesezeichen ablegen.

**Gericht eintragen.** Das „+“ in einem Feld öffnet „Gericht hinzufügen“ für diesen Tag und diese Mahlzeit. Mahlzeiten, die Smutje nicht plant (Vorgabe: Frühstück und Mittag, siehe „Essenszeiten“), erscheinen nur an Tagen, an denen dort schon etwas steht; eintragen kannst du sie trotzdem, indem du im Gericht eine andere „Mahlzeit“ wählst. Unter „Rezept“ tippst du den Anfang des Titels und wählst aus der Liste; es werden die Rezepte auf dem Gerät angeboten. Statt eines Rezepts geht „Oder freier Text“, etwa „Reste“ oder „Essen bei Oma“. „Personen“ steht anfangs auf der Zahl aus den Einstellungen des Haushalts. Hat das Rezept eine feste Menge (etwa ein Blech), erscheint „Vielfaches“: „2“ heißt zwei Bleche, „0,5“ ein halbes. „Uhrzeit“ und „Dauer (Minuten)“ stehen anfangs auf dem Beginn und der Länge des Essensfensters der Mahlzeit (Abend: 18:00, 60 Minuten); lässt du sie leer, setzt Smutje sie beim Eintragen. Unter „Wer isst mit“ ist anfangs jede Person angehakt; ohne Verbindung steht dort nur „alle“ oder die Zahl. „Speichern“ trägt das Gericht ein; 10 Sekunden lang steht unten „Rückgängig“. In der Woche steht die Uhrzeit vor dem Titel.

**Knöpfe am Gericht.** Unter jedem Gericht mit Rezept stehen drei Knöpfe: **Rezept** öffnet die Rezeptansicht mit den Personen (oder dem Vielfachen) des Gerichts, **Einstellungen** öffnet das Gericht zum Ändern, **Jetzt kochen** öffnet die Kochseite. Hältst du „Jetzt kochen“ gedrückt, füllt sich darunter ein Balken; nach gut einer halben Sekunde öffnet sich gleich „Gekocht: was vom Vorrat abgeht“. Gebucht wird erst mit „Übernehmen“. Lässt du früher los, ist es ein normaler Tipp; wischst du dabei, passiert nichts, und die Seite scrollt. Ohne Verbindung steht nach dem langen Drücken „„Gekocht“ geht nur mit Verbindung …“. Am Telefon stehen Symbol und Text auf den Knöpfen, in der Woche als Raster nur Symbole (der Vorleser sagt etwa „Rezept: Linsensuppe“); ist die Spalte schmal, steht „Jetzt kochen“ in voller Breite unter den beiden anderen. Bei einem gekochten Gericht heißt der dritte Knopf „Gekocht“ und öffnet die Einstellungen. Ein Gericht ohne Rezept (freier Text, Rest) hat nur „Einstellungen“. „Gekocht“ erreichst du auch ohne die Geste: in den Einstellungen des Gerichts.

**In den Plan.** In der Rezeptansicht steht neben „Jetzt kochen“ der Knopf „In den Plan“. Er öffnet einen kurzen Dialog mit festem Rezept: „Tag“ steht auf heute, „Mahlzeit“ heute auf der, die nach der Uhrzeit dran ist, an einem anderen Tag auf der ersten geplanten; die Personen (oder das Vielfache) kommen aus der Ansicht. „Speichern“ trägt ein; unten steht etwa „Eingeplant: Mittwoch, 25.11., Abend.“ mit „Zum Plan“ und „Rückgängig“. Ohne Verbindung ist der Knopf gesperrt.

**Ziehen.** Nur in der Zentrale ab 1100 Pixel Breite (Rechner, iPad quer) steht neben den Wochenknöpfen der Knopf „Rezepte“. Er öffnet rechts neben dem Plan eine schmale Liste mit Suchfeld („Rezept suchen“; jedes Wort muss im Titel stehen, Groß- und Kleinschreibung und Umlaute spielen keine Rolle, freigegebene Rezepte stehen oben). Ein Rezept lässt sich auf eine Mahlzeit ziehen; die Zelle bekommt dabei einen gestrichelten Rahmen. Beim Loslassen öffnet sich derselbe Dialog wie bei „In den Plan“, mit Rezept, Tag und Mahlzeit der Zelle; „Speichern“ trägt ein. Am Telefon und unter 1100 Pixel gibt es den Knopf nicht, dort gilt „In den Plan“ am Rezept. Ohne Verbindung nimmt der Plan nichts an.

**Ändern, verschieben, löschen.** „Einstellungen“ am Gericht öffnet es wieder. Dort änderst du Personen, Rezept oder Text. Zum Verschieben wählst du einen anderen „Tag“ oder eine andere „Mahlzeit“ und speicherst. „Löschen“ entfernt das Gericht sofort („Gericht entfernt“, mit „Rückgängig“). Steht statt eines Titels „Rezept nicht auf diesem Gerät“, gibt es das Rezept hier noch nicht oder nicht mehr: „Rezepte abgleichen“ holt es.

**Gekocht.** Im geöffneten Gericht (mit Rezept, noch nicht gekocht) steht „Gekocht“. Es öffnet „Gekocht: was vom Vorrat abgeht“: je Zutat der Vorratseintrag, von dem Smutje abziehen würde, zuerst der, der am frühesten abläuft, und die Menge in der Einheit des Eintrags. Die Menge kannst du ändern; leer oder 0 zieht nichts ab. Reicht der Vorrat nicht, steht etwa „150 g fehlen im Vorrat“. Was „Darf nie leer sein“ ist, wird wie alles andere abgezogen; fehlt dann etwas vom Mindestvorrat, meldet „Heute“ es. Steht im Rezept „1 Flasche Weißwein“ und gibt es zum Lebensmittel ein Produkt „Flasche“ mit Inhalt (etwa 750 ml), zieht Smutje 750 ml ab; Vorrat eines Produkts ohne Inhalt („3 Tüten“) zählt nur als „vorhanden“, wird bei einer anderen Einheit nicht abgezogen und meldet dann auch nichts als fehlend. „Übernehmen“ trägt das Gericht als gekocht ein und zieht ab; ein Eintrag, der dabei auf 0 kommt, verschwindet. Unten steht „Vorrat nachgeführt.“ mit „Rückgängig“. Ein gekochtes Gericht kommt nicht mehr auf den Einkaufszettel. Das geht nur mit Verbindung. Ein Eintrag mit einer Zahl ohne Einheit zählt dabei wie die Zutat: bei Knoblauch als Zehen, sonst als Stück; „3 Knoblauchzehen“ ziehen so von „1 Knolle“ im Vorrat ab (Rest 0,76). Dasselbe gilt für „Verbraucht“, „Zusammenlegen“, „Darf nie leer sein“ und die Vorschläge.

Zutaten ohne Lebensmittel zieht Smutje nicht ab; ihre Namen stehen unter den Zeilen: „Ohne Lebensmittel, darum nicht abgezogen: …“ (Texte aus „Ohne Lebensmittel“ fehlen dort). Gibt es nichts abzuziehen, steht „Nichts davon liegt im Vorrat.“, und der Knopf heißt **„Nur als gekocht markieren“**: Er trägt das Gericht als gekocht ein, ohne den Vorrat zu ändern.

**Gekocht zurücknehmen.** Bei einem gekochten Gericht steht im geöffneten Gericht statt „Gekocht“ der Knopf „Gekocht zurücknehmen“. Er trägt das Gericht wieder als nicht gekocht ein und bucht die abgezogenen Mengen in den Vorrat zurück: zu einem Eintrag, den es noch gibt (gleiche Art von Einheit), kommt die Menge dazu; ein inzwischen verschwundener Eintrag kommt wieder; passt die Einheit nicht mehr, entsteht ein neuer Eintrag. Unten steht „Wieder als nicht gekocht eingetragen; der Vorrat ist zurückgebucht.“ mit „Rückgängig“. Gerichte, die vor dieser Version gekocht wurden, werden nur wieder als nicht gekocht eingetragen. Ist das Gericht inzwischen nicht mehr gekocht, steht „Dieses Gericht ist nicht als gekocht eingetragen.“ Das geht nur mit Verbindung.

**Vorgekocht und Bereit.** Neben „Gekocht und gegessen“ steht im geöffneten Gericht (mit Rezept, noch nicht gekocht) und am Ende der Kochseite der Knopf **„Vorgekocht“**, für Essen, das du vorab kochst (Suppe, Kuchen). Er öffnet „Vorgekocht: was vom Vorrat abgeht“: dieselben Zeilen wie bei „Gekocht“, dazu **Portionen** (Vorgabe: die Personen des Gerichts) und **Aufbewahren** (Kühlschrank, Tiefkühler oder ein anderer Lagerort) mit dem Hinweis „Hält bis …“. Würde es bis zum geplanten Tag nicht halten, steht „Im Kühlschrank hält es nur bis …, geplant ist es für …. Lieber in den Tiefkühler?“. „Übernehmen“ zieht die Zutaten ab und legt im Vorrat „Vorgekocht: <Rezept>“ mit den Portionen an; unten steht „Vorgekocht: 4 Portionen im Tiefkühler.“ mit „Rückgängig“. Im Tiefkühler hält es so viele Tage, wie unter Einstellungen › Haushalt bei „Vorgekochtes im Tiefkühler hält (Tage)“ steht (1 bis 365, Vorgabe 120), sonst so lange wie ein Rest. Der Plan-Eintrag bleibt stehen und zeigt **„Bereit“**; er kommt nicht mehr auf den Einkaufszettel, wird nicht umgeplant und steht nicht unter „Als Nächstes“. Dort steht statt „Jetzt kochen“ der Knopf **„Gegessen“** (im Plan, auf „Heute“ und im geöffneten Gericht): Er nimmt nur die Portionen aus dem vorgekochten Gericht, die Zutaten gehen kein zweites Mal ab. Im geöffneten Gericht nimmt **„Vorgekocht zurücknehmen“** alles zurück (Zutaten zurückgebucht, Gericht aus dem Vorrat gelöscht), solange es nicht gegessen ist. Ein Rezept ohne Plan (etwa ein Kuchen) geht über „Jetzt kochen“ › „Vorgekocht“; dann entsteht nur das Gericht im Vorrat, ohne Plan-Eintrag. Das geht nur mit Verbindung.

**Auf „Heute“.** Oben links steht das Logo. An manchen Tagen trägt Smutje etwas Besonderes: Pizza am Pizzatag (9.2.), Kuchen am Pi-Day (14.3.), Brille und Clownsnase am 1. April, Handtuch am Towel Day (25.5.), Sonnenbrille und Kokosnuss zur Sommersonnenwende (21.–28.6.), die Schiffskatze am Weltkatzentag (8.8.), Papagei am Piratentag (19.9.), Vampir in der Woche bis Halloween (25.–31.10.), Nikolausmütze (1.–24.12.) und Champagner an Silvester (31.12.). Maßgeblich ist das Datum des Geräts. Die Bilder kommen mit jedem Update aufs Gerät und brauchen keinen Abgleich. Nach dem Gruß führen unter **„Schnell“** sechs Kacheln weiter: „Aufschreiben“ (Einkaufsliste, gleich im Feld „Was fehlt?“), „Verbraucht“ (Vorrat), „Einlagern“, „Rezept merken“ (Rezept hinzufügen), „Die Woche“ (Plan) und „Was koche ich?“ (Rezepte). Darunter steht **„Als Nächstes“**: das nächste noch nicht gekochte Gericht mit Rezept, ab der Mahlzeit, die nach der Uhrzeit gerade dran ist, mit Mahlzeit, Uhrzeit, Personen, „Rezept“ und „Jetzt kochen“ (langes Drücken wie im Plan). Ist nichts mehr offen, fehlt die Karte. Unter „Heute auf dem Plan“ steht, was für heute sonst eingetragen ist; das Gericht unter „Als Nächstes“ steht dort nicht noch einmal. Rechts in jeder Zeile öffnet der runde Knopf mit dem Buch das Rezept mit den Personen des Gerichts, daneben steht „Jetzt kochen“ oder bei gekochten Gerichten „Gekocht“. Darunter „Zum Wochenplan“.

**Ohne Netz.** Der Plan liegt auf dem Gerät, ab 14 Tagen vor heute, und ist ohne Netz lesbar. Neues vom Server holt „Plan abgleichen“ (oben im Plan und auf „Heute“). Ändern geht nur mit Verbindung; dann sind „+“, „Speichern“ und „Löschen“ gesperrt, darüber steht „Ändern geht nur mit Verbindung.“

### Kalender im Plan

**Woche und Monat.** Oben im Plan wechselst du mit **„Woche | Monat“** die Ansicht. Die Woche ist die gewohnte Ansicht; in jedem Feld stehen die Gerichte jetzt nach Uhrzeit. Der **Monat** zeigt alle Tage im Raster (sechs Wochen, beginnend mit dem Wochentag aus den Einstellungen), Tage aus dem Monat davor und danach blass, heute mit rotem Rahmen. Darüber blätterst du mit ‹ (voriger Monat), „Heute“ und › (nächster Monat). Die Adresse merkt sich den Monat (`/plan?ansicht=monat&monat=2026-12`). Am Rechner und Tablet stehen in jedem Tag bis zu drei Zeilen „Uhrzeit Titel“, darunter etwa „+2 weitere“; ein Tipp auf den Tag öffnet seine Woche. Am Telefon stehen je Tag bis zu vier Punkte (rot: Gericht, grün: Einkauf); ein Tipp zeigt die Termine des Tages unter dem Raster, ein Tipp auf das Datum dort öffnet die Woche.

**Einkaufstermine.** „Einkauf eintragen“ (oben in Woche und Monat) öffnet „Einkaufstermin“: Bezeichnung (leer heißt „Einkauf“), Tag, Uhrzeit, Dauer, „Jede Woche“ und „Bis (leer heißt: ohne Ende)“. Uhrzeit und Dauer stehen anfangs auf der Vorgabe des Haushalts (10:00, 60 Minuten; das erste Konto ändert sie unter Einstellungen › Haushalt › „Einkauf: Vorgabe für neue Termine“). In der Woche stehen Einkaufstermine in der Zeile „Einkauf“ unter den Mahlzeiten, am Telefon zwischen den Mahlzeiten nach Uhrzeit. Ein Tipp auf einen Termin öffnet ihn: Ändern und „Speichern“ gilt für alle Wochen; **„Nur diesen auslassen“** streicht nur diesen einen Tag, **„Alle Termine löschen“** den ganzen Termin. Ein einmaliger Termin hat stattdessen „Löschen“. Nach jeder Änderung steht unten „Rückgängig“. Einkaufstermine haben mit dem Einkaufszettel nichts zu tun; der Zettel bleibt, wie er ist.

**Ohne Netz.** Einkaufstermine liegen mit dem Plan auf dem Gerät und sind ohne Netz in Woche und Monat lesbar. Eintragen und Ändern geht nur mit Verbindung. Nach dem Update meldet eine ältere App im Cache beim Abgleich des Plans einmal „Jetzt laden“; ein Tipp darauf holt die neue Version.

### Kalender abonnieren

Gerichte und Einkaufstermine können in deiner Kalender-App erscheinen, ohne dass du dort etwas abtippst. Dafür legst du ein **Kalender-Abo** an: Einstellungen › Schlüssel › „Wofür“ = **„Kalender-Abo“**. Darunter wählst du:

- **„Was der Kalender zeigt“:** „Speiseplan“, „Einkauf“ und/oder „Sondertermine“ (Vorgabe: Speiseplan und Einkauf). Sondertermine zeigt das Abo ein Jahr im Voraus; ein Geburtstag heißt dort nur „Geburtstag“, ohne Namen und Alter.
- **„Wie viel“:** „Nur Titel und Uhrzeit“ (Vorgabe), „Mit Zutaten“ (die Zutaten für die geplanten Personen stehen im Notizfeld des Termins) oder „Mit Zutaten und Einkaufsliste“ (dazu stehen beim Einkaufstermin die noch offenen Zeilen des aktuellen Zettels).
- **„Erinnerung „Kochen beginnen““:** Die Kalender-App erinnert so viele Minuten vor dem Essen, wie das Rezept braucht (ohne Zeitangabe: „Rezepte ohne Zeitangabe“ aus den Haushalts-Einstellungen).

Was du hier wählst, liest jeder, der die Adresse kennt, und der Kalenderdienst, der sie abruft. **Namen, Vorlieben, Unverträglichkeiten, Preise, Produkte und Läden stehen nie darin.** Ein Gericht heißt im Kalender etwa „Abend: Linsensuppe“, die letzte Zeile der Notiz ist „Aus Smutje“.

Nach „Anlegen“ steht unter **„Adresse zum Abonnieren“** die Adresse mit dem Schlüssel (`…/api/calendar/feed.ics?key=smk_…`), mit „Kopieren“ und **„Im Kalender öffnen“** (öffnet die Kalender-App des Geräts). Wie beim Kurzbefehl siehst du die Adresse nur einmal. Das Abo zeigt vier Wochen zurück und acht Wochen voraus; die Uhrzeiten rechnet Smutje mit der Zeitzone des Haushalts (Einstellungen › Haushalt › „Zeitzone“, Vorgabe „Europe/Berlin“).

- **iPhone:** Adresse kopieren, dann Einstellungen › Apps › Kalender › Kalenderaccounts › Account hinzufügen › Andere › „Kalenderabo hinzufügen“, Adresse einfügen. Oder in Smutje „Im Kalender öffnen“ tippen.
- **Mac:** Kalender › Ablage › „Neues Kalenderabonnement …“, Adresse einfügen. **„Hinweise entfernen“ abwählen**, sonst fehlt die Erinnerung „Kochen beginnen“. Unter „Automatisch aktualisieren“ ein kurzes Intervall wählen.
- **Google Kalender** (am Rechner): links bei „Weitere Kalender“ auf „+“ › „Per URL“, Adresse einfügen. Das geht nur, wenn Smutje unter einer öffentlichen Adresse erreichbar ist; Google ruft das Abo nur alle paar Stunden ab.

**Widerrufen:** Einstellungen › Schlüssel › beim Abo „Widerrufen“. Danach liefert die Adresse nichts mehr, der Kalender bleibt beim letzten Stand stehen und kann in der Kalender-App gelöscht werden. Für einen anderen Umfang legst du ein neues Abo an und widerrufst das alte.

**Als Datei.** Oben im Plan (Woche und Monat) lädt **„Als Datei“** Termine als `.ics`-Datei herunter: „Diese Woche“, „Dieser Monat“ oder „Zeitraum“ (höchstens ein Jahr), mit derselben Auswahl wie beim Abo. Ein Doppelklick auf die Datei am Mac übernimmt die Termine in einen Kalender deiner Wahl; sie ändern sich danach nicht mehr mit dem Plan. Im geöffneten Gericht und im Einkaufstermin lädt „Als Datei“ nur diesen einen Termin (das Gericht mit Zutaten und Erinnerung, den Einkauf mit der Einkaufsliste). „Als Datei“ geht nur mit Verbindung.

### Sondertermine und Anlässe

Smutje kennt die besonderen Tage des Haushalts: **Geburtstage** der Personen, **eigene Sondertermine** (etwa eine Feier oder eine Mitbringparty) und die **Feiertage** deines Bundeslands, dazu Advent, Weihnachten, Ostern und Silvester. Die Feiertage rechnet Smutje selbst aus, ohne Netz.

**Im Plan.** In der Woche stehen Sondertermine oben im Tag als eigene Zeile in Grün, Feiertage grau. Im Monat stehen sie wie Gerichte als Zeile (am Rechner) oder als Punkt (am Telefon: dunkelgrün, Feiertage grau); Termine über mehrere Tage (Advent, Weihnachten, eine Feier übers Wochenende) stehen an jedem ihrer Tage. Ein Tipp auf einen eigenen Sondertermin öffnet ihn, ein Tipp auf einen Geburtstag führt zu den Personen; Feiertage öffnen nichts.

**Liste „Sondertermine“.** Oben im Plan führt „Sondertermine“ zur Liste der nächsten zwölf Monate, nach Datum, jeweils mit Art. „Sondertermin hinzufügen“ öffnet „Sondertermin“: Titel, Art, Tag, „Bis (freiwillig)“, „Uhrzeit (freiwillig)“, Wiederholung (einmal · jedes Jahr · jede Woche), Gäste und Notiz. Ein jährlicher Termin am 29. Februar steht in anderen Jahren am 28. Februar. Nach „Speichern“ oder „Löschen“ steht unten „Rückgängig“. Eintragen und Ändern geht nur mit Verbindung; lesen auch ohne Netz.

**Geburtstag.** Einstellungen › Personen › bei der Person „Geburtstag“: Tag, Monat und „Jahr (freiwillig)“. Mit Jahr zeigt Smutje das Alter („Geburtstag Erika (40)“). „Entfernen“ löscht den Geburtstag. Das darf jedes Konto. Nach außen (Abo, Datei) heißt ein Geburtstag nur „Geburtstag“, ohne Namen und Alter.

**Bundesland und Anlässe** (nur das erste Konto, Einstellungen › Haushalt): Unter „Bundesland“ wählst du dein Land; „keins (nur bundesweite Feiertage)“ zeigt nur die Feiertage, die überall gelten. Smutje kennt nur landesweite Feiertage: Mariä Himmelfahrt in Teilen Bayerns und Fronleichnam in Teilen Sachsens und Thüringens fehlen bewusst. Unter **„Anlässe“** stehen die Arten von Sonderterminen mit „Name“, „Schlagworte der Rezepte“ (durch Komma getrennt), „Vorlauf (Tage)“ und „Wörter im Titel“. Vorgabe: Geburtstag (Kuchen, Torte; 7 Tage), Advent (Plätzchen), Weihnachten (Festessen), Ostern (7 Tage), Mitbringparty (Mitbringen, Salat, Fingerfood; 3 Tage), Feier (Festessen, Fingerfood; 3 Tage), Feiertag und Eigener Termin. Schlagworte und Vorlauf nutzen später die Vorschläge (ab T4), die Wörter im Titel der Import fremder Kalender (ab T5). „Geburtstag“, „Feiertag“ und „Eigener Termin“ braucht Smutje; sie lassen sich ändern, nicht entfernen. Wird eine andere Art entfernt, gelten ihre Termine als „Eigener Termin“.

**Nach dem Update** meldet eine ältere App im Cache beim Abgleich des Plans einmal „Jetzt laden“; ein Tipp darauf holt die neue Version. Nach dem Ändern von Bundesland oder Anlässen zeigt „Plan abgleichen“ eine Neuigkeit; erst danach stehen die neuen Feiertage auf dem Gerät.

**Anlässe in den Vorschlägen.** Liegt ein Sondertermin (Geburtstag, Feiertag, eigener Termin) in der Nähe des Tages, den du füllst, bekommen Rezepte mit passendem Schlagwort Punkte: „Passt zu Geburtstag: Geburtstag Erika (in 5 Tagen)“. Die Nähe bestimmt der „Vorlauf (Tage)“ der Art (Geburtstag: 7 Tage vorher bis zum Tag; Advent: ab dem 1. Advent). Das Schlagwort des Rezepts muss in „Schlagworte der Rezepte“ der Art stehen (Groß- und Kleinschreibung egal). Zählt nur der nächste Termin, einmal. Das gilt auch bei „Planen lassen“. Das Gewicht heißt „Anlass“ (Einstellungen › Haushalt › „Vorschläge“), Vorgabe 30. **Hast du die Gewichte schon einmal gespeichert, steht „Anlass“ bei dir noch auf 0:** setze es selbst auf 30 (oder „Auf Vorgabe zurücksetzen“).

**Zum Mitbringen.** Im Gericht gibt es das Häkchen „Zum Mitbringen“: Das Gericht wird gekocht und mitgenommen; „Personen“ heißt dann Portionen. Der Einkaufszettel rechnet wie bei jedem Gericht. In Woche, Monat und „Heute“ steht „Mitbringen“ dabei; im Kalender-Abo und in der Datei heißt der Termin „… (zum Mitbringen)“.

**Gericht dafür planen.** Im Dialog „Sondertermin“ steht bei Arten mit Schlagworten der Knopf „Gericht dafür planen“. Er öffnet ein neues Gericht am Tag des Termins (erste geplante Mahlzeit), bei einer Mitbringparty mit „Zum Mitbringen“, die Gästezahl als Personen, und zeigt gleich die Vorschläge.

**Schlagworte beim Import.** Beim Import per KI wählt die KI Anlass-Schlagworte nur aus der Liste der Anlässe; erfundene fallen weg. Du siehst sie in der Vorschau wie die übrigen Schlagworte der KI.

**Termine aus einer Datei einlesen.** In „Sondertermine“ liest „Aus Datei einlesen“ eine `.ics`-Datei (höchstens 1 MB, höchstens 2000 Termine), zum Beispiel die Geburtstage aus dem Adressbuch: Am Mac in der App Kalender den Kalender „Geburtstage“ wählen und über „Ablage › Exportieren › Exportieren …“ sichern; bei Google über Einstellungen › „Importieren und exportieren“ (eine ZIP-Datei, darin je Kalender eine `.ics`-Datei). Die Vorschau „Termine einlesen“ zeigt je Termin ein Häkchen, Titel, Datum, Wiederholung und die Art, die Smutje aus den „Wörtern im Titel“ der Anlässe errät (sonst „Eigener Termin“); die Art lässt sich je Termin ändern. Angehakt sind alle, die noch nicht da sind; was es mit gleichem Titel und Tag schon gibt, steht mit „schon da“. Oben steht, wie viele Termine übersprungen wurden (ohne Titel, ohne Datum oder abgesagt) und wie viele eine besondere Wiederholung haben (etwa monatlich): Von ihnen wird nur der erste Termin übernommen. „Übernehmen“ legt die angehakten als eigene Sondertermine an, alle in einem Schritt; „Rückgängig“ nimmt sie alle wieder heraus. Aus der Datei liest Smutje nur Titel, Tag, Uhrzeit, Dauer und Wiederholung, keine Beschreibung, Teilnehmer oder Anhänge.

**Abonnierter Kalender** (nur das erste Konto, Einstellungen › „Anbindungen“ › „Kalender für Sondertermine“): Hier trägst du die Adresse eines Kalenders ein (`https://` oder `webcal://`), den Smutje einmal am Tag liest, etwa fünf Minuten nach dem Start und dann alle 24 Stunden; „Jetzt lesen“ liest ihn sofort (höchstens einmal je Minute, sonst „Gerade erst gelesen. Bitte eine Minute warten.“). Seine Termine erscheinen in „Sondertermine“, Woche und Monat mit dem Zusatz „aus dem abonnierten Kalender“ und lassen sich in Smutje nicht ändern; was im Kalender verschwindet, verschwindet beim nächsten Lesen auch in Smutje. Unter der Adresse steht „Zuletzt gelesen: …, 12 Termine“ oder der Fehler des letzten Versuchs; bei einem Fehler bleiben die zuletzt gelesenen Termine stehen. „Entfernen“ löscht Adresse und Termine. Die Adresse bleibt auf dem Server und geht nie auf ein Gerät. Smutje liest nur öffentliche Adressen (nicht im Heimnetz), höchstens 1 MB. Woher die Adresse kommt (Stand Dezember 2026):
- **Google Kalender:** am Rechner unter calendar.google.com › Einstellungen des Kalenders › „Kalender integrieren“ › „Privatadresse im iCal-Format“ (geheime Adresse). Wer sie kennt, sieht den ganzen Kalender; bei Bedarf dort zurücksetzen und in Smutje neu eintragen.
- **iCloud:** in der App Kalender oder auf icloud.com beim Kalender „Teilen“ › „Öffentlicher Kalender“ einschalten und den Link (`webcal://…`) kopieren. Jeder mit dem Link kann den Kalender lesen.

Ein Geburtstag aus dem abonnierten Kalender geht im eigenen Kalender-Abo und in der `.ics`-Datei nur als „Geburtstag“ hinaus, ohne den Namen aus seinem Titel. Nach dem Update meldet eine ältere App im Cache beim Abgleich des Plans einmal „Jetzt laden“, sobald ein Kalender eingetragen und gelesen ist.

### Mit Google Kalender verbinden

Smutje kann Mahlzeiten, Einkaufstermine und Sondertermine in einen eigenen Kalender **„Smutje“** in deinem Google Kalender schreiben und ihn **höchstens stündlich** abgleichen. Smutje schreibt nur in diesen eigenen Kalender, nie in deine anderen Kalender, und darf auch nur ihn sehen. Was dort steht, wählst du wie beim Abo (Kategorien, „Nur Titel“ oder mit Zutaten bzw. Einkaufsliste, Erinnerung zum Kochbeginn). Namen von Personen, Vorlieben, Preise, Produkte und Läden gehen nie hinaus; ein Geburtstag heißt dort nur „Geburtstag“.

**Was du brauchst:** Smutje muss über eine öffentliche https-Adresse erreichbar sein (`SMUTJE_PUBLIC_URL=https://…`). Ohne sie steht unter Einstellungen › „Anbindungen“ › „Google Kalender“ nur ein Hinweis. Außerdem brauchst du einen **eigenen Zugang bei Google**. Jeder Haushalt legt ihn einmal selbst an; Smutje bringt keinen mit. So geht es (Stand Dezember 2026; die Seiten bei Google ändern sich gelegentlich):

1. Am Rechner `console.cloud.google.com` öffnen, mit deinem Google-Konto anmelden und oben ein **neues Projekt** anlegen, etwa „Smutje“.
2. Unter „APIs & Dienste“ › „Bibliothek“ die **Google Calendar API** suchen und aktivieren. Für die Einkaufsliste in Google Tasks (später) dort auch die **Google Tasks API** aktivieren.
3. Unter „Google Auth Platform“ (früher „OAuth-Zustimmungsbildschirm“) die App einrichten: Name „Smutje“, deine E-Mail als Kontakt, **Zielgruppe „Extern“**. Unter „Datenzugriff“ das Recht `https://www.googleapis.com/auth/calendar.app.created` hinzufügen („Sekundäre Kalender erstellen und deren Termine verwalten“). Wenn du die Einkaufsliste auch in Google Tasks haben willst, zusätzlich `https://www.googleapis.com/auth/tasks` („Aufgaben erstellen, bearbeiten, organisieren und löschen“). Mehr nicht.
4. Unter „Clients“ einen neuen Client anlegen, Typ **„Webanwendung“**. Bei „Autorisierte Weiterleitungs-URIs“ die **Weiterleitungsadresse** eintragen, die Smutje unter „Anbindungen“ zeigt (mit „Kopieren“). Sie lautet `<deine Adresse>/api/connections/google/callback`. Google zeigt danach **Client-ID** und **Clientschlüssel** (Client-Geheimnis).
5. Unter „Zielgruppe“ die App **veröffentlichen** („App veröffentlichen“, Status **„In Produktion“**). Eine Prüfung durch Google ist für den eigenen Haushalt nicht nötig. **Wichtig:** Bleibt der Status auf „Testing“, beendet Google den Zugang nach 7 Tagen, und der Abgleich hört still auf.

**In Smutje verbinden** (nur das erste Konto): Einstellungen › „Anbindungen“ › „Google Kalender“. Client-ID und Client-Geheimnis eintragen, „Speichern“. Das Geheimnis steht danach nicht mehr im Feld; zum Ändern trägst du einfach ein neues ein. Dann „Mit Google verbinden“: Google fragt nach deinem Konto und warnt „Google hat diese App nicht überprüft“. Weil es deine eigene App ist, wählst du „Erweitert“ › „Weiter zu Smutje“ und erlaubst den Zugriff. Danach landest du wieder auf „Anbindungen“ mit „Mit Google verbunden.“ Smutje legt beim ersten Abgleich den Kalender „Smutje“ an; am iPhone erscheint er in der App Kalender unter den Google-Kalendern (bei Bedarf dort einblenden).

**Danach** stehen unter „Verbunden“ der letzte Abgleich („Zuletzt abgeglichen: …“) oder ein Fehler, die Auswahl, was im Kalender steht, und der Schalter **„Abgleich an“**. Smutje gleicht etwa zehn Minuten nach dem Start und dann jede Stunde ab; **„Jetzt abgleichen“** sofort (höchstens einmal je Minute). Fehler: „Google hat den Zugang beendet. Bitte neu verbinden.“ (dann „Mit Google verbinden“ wiederholen), „Google war nicht erreichbar …“ oder „… zu viele Anfragen …“ (Smutje versucht es in einer Stunde wieder), „Der Kalender „Smutje“ fehlte bei Google und wurde neu angelegt.“ Google beendet einen Zugang auch, wenn er sechs Monate nicht genutzt wurde.

**Änderungen im Kalender.** Verschiebt, benennst oder löschst du einen Termin im Kalender „Smutje“, oder legst du dort einen neuen an, ändert Smutje nichts von selbst. Nach dem nächsten Abgleich steht oben in „Plan“: „1 Änderungen aus dem Kalender warten auf dich.“ Der Link führt zu „Änderungen aus dem Kalender“: je Änderung eine Karte („Verschoben“, „Umbenannt“, „Gelöscht“, „Neu im Kalender“) mit „vorher“ und „nachher“, dazu **„Übernehmen“** und **„Verwerfen“**, danach „Rückgängig“.
- **Übernehmen:** Ein verschobenes Gericht wandert auf den neuen Tag und die neue Uhrzeit. Bekommt ein Gericht mit Rezept einen neuen Titel, wird es freier Text mit diesem Titel („Das Rezept wird durch den neuen Titel als freien Text ersetzt.“). Ein verschobener Einkauf wird an diesem Tag ausgelassen und als einmaliger Termin am neuen Tag eingetragen; ein gelöschter wird nur an diesem Tag ausgelassen. Ein eigener Sondertermin wandert, bei Wiederholung die ganze Reihe um gleich viele Tage. Ein neuer Termin wird ein Sondertermin.
- **Verwerfen:** Smutje schreibt beim nächsten Abgleich seinen Stand zurück in den Kalender.
- Geburtstage und Feiertage ändert man in Smutje; dort geht nur „Verwerfen“. Wurde der Eintrag inzwischen in Smutje geändert, ebenfalls nur „Verwerfen“.
- Solange eine Änderung wartet, schreibt Smutje diesen Termin nicht. Warten 200 Änderungen, nimmt Smutje keine neuen mehr auf und meldet es unter „Anbindungen“; dann zuerst übernehmen oder verwerfen.
- Änderungen sieht man nur mit Verbindung; sie liegen nicht auf dem Gerät.

**Trennen.** „Trennen“ beendet den Zugang bei Google und vergisst in Smutje Zugang, Zuordnung und wartende Änderungen. Client-ID und Geheimnis bleiben; ein neues Verbinden findet denselben Kalender wieder, ohne doppelte Termine. **Der Kalender „Smutje“ bleibt bei Google**, bis du ihn dort löschst: am Rechner unter calendar.google.com › Einstellungen › beim Kalender „Smutje“ › „Kalender entfernen“ › „Löschen“. Den Zugang selbst kannst du auch unter myaccount.google.com › „Sicherheit“ › „Drittanbieter-Apps und -Dienste“ entziehen.

**Notweg ohne Oberfläche und ohne Netz:** `docker compose exec <dienst> node dist-server/cli.js disconnect google` löscht Zugang, Zuordnung und wartende Änderungen (bei der Entwicklung `pnpm cli disconnect google`). Danach in Smutje neu einrichten.

### Mit iCloud oder Nextcloud verbinden

Statt (oder neben) Google kann Smutje einen Kalender über **CalDAV** abgleichen, etwa bei iCloud oder in einer Nextcloud, auch im eigenen Heimnetz. Es gilt dasselbe wie bei Google: höchstens stündlich, Änderungen von außen warten in „Plan“ auf einen Tipp, was hinausgeht, wählst du selbst, Namen, Vorlieben, Preise, Produkte und Läden gehen nie hinaus. Eine öffentliche https-Adresse von Smutje ist dafür **nicht** nötig.

**iCloud** (Stand Dezember 2026): Die Apple-ID muss mit Zwei-Faktor-Authentifizierung geschützt sein. Am Rechner `account.apple.com` öffnen, anmelden, unter „Anmeldung und Sicherheit“ › „App-spezifische Passwörter“ ein neues Passwort erzeugen (Name etwa „Smutje“) und kopieren. Dein normales Apple-Passwort gibst du Smutje nie. Wer sein Apple-Passwort ändert, macht damit alle App-spezifischen Passwörter ungültig; dann ein neues erzeugen und in Smutje eintragen.

**Nextcloud:** Adresse `https://<dein-server>/remote.php/dav` (oder die längere, die Nextcloud in seiner Anleitung nennt: `…/remote.php/dav/principals/users/<name>/`). Als Passwort am besten ein eigenes App-Passwort: in Nextcloud unter Einstellungen › „Sicherheit“ › „Geräte & Sitzungen“, App-Name „Smutje“; Nextcloud zeigt dann Anmeldename und Passwort. Mit Zwei-Faktor-Anmeldung geht es nur so.

**In Smutje verbinden** (nur das erste Konto): Einstellungen › „Anbindungen“ › „CalDAV (iCloud, Nextcloud …)“. **Adresse** (iCloud: `https://caldav.icloud.com`), **Benutzername** (iCloud: deine Apple-ID) und **Passwort** eintragen, dann **„Verbinden“**. Smutje sucht deine Kalender und zeigt unter **„Kalender wählen“** alle, die Termine aufnehmen können. Am besten tippst du **„Neuen Kalender „Smutje“ anlegen“**: Smutje schreibt dort und löscht seine eigenen Termine wieder, wenn sie in Smutje wegfallen. Termine, die schon in einem gewählten Kalender stehen, rührt Smutje nicht an; sie erscheinen einmal als „Neu im Kalender“ und lassen sich verwerfen. Danach steht dort „Kalender: Smutje“ mit dem letzten Abgleich, der Auswahl, was im Kalender steht, „Abgleich an“ und „Jetzt abgleichen“. Der erste Abgleich läuft etwa zwölf Minuten nach dem Start, dann stündlich. Das Passwort steht nach dem Speichern nicht mehr im Feld; für ein neues trägst du es ein und tippst wieder „Verbinden“.

**Server im Heimnetz** (z. B. eine Nextcloud auf dem NAS unter `nas.local` oder `192.168.…`): Smutje ruft normalerweise keine Adressen im eigenen Netz auf. Liegt dein Server dort, schaltest du **„Server im Heimnetz erlauben“** ein. Die Ausnahme gilt nur für genau den Rechnernamen der eingetragenen Adresse, nie für `localhost` oder `169.254.…`, und nicht für Weiterleitungen auf einen anderen Rechner. Nur mit diesem Schalter darf die Adresse auch mit `http://` beginnen; dann gehen Benutzername und Passwort aber unverschlüsselt durch dein Heimnetz. Der Server muss über die üblichen Ports 80 (http) oder 443 (https) erreichbar sein; eine Adresse mit anderem Port (`:8443`) nimmt Smutje nicht an. Ohne den Schalter meldet Smutje „Die Adresse liegt im Heimnetz. Dafür „Server im Heimnetz erlauben“ einschalten.“

**Fehler:** „Benutzername oder Passwort stimmen nicht.“ – dann ruht der Abgleich, bis du ein neues Passwort einträgst und „Verbinden“ tippst (Smutje probiert ein falsches Passwort nicht stündlich weiter). „Der Server war nicht erreichbar. …“ – Smutje versucht es in einer Stunde wieder. „Der Server hat etwas geschickt, das Smutje nicht liest.“ – die Antwort war zu groß oder ungewöhnlich. „Der gewählte Kalender fehlt auf dem Server. Bitte neu wählen.“ – jemand hat den Kalender gelöscht; „Verbinden“ und neu wählen.

**Änderungen im Kalender** übernimmst oder verwirfst du wie bei Google (siehe „Mit Google Kalender verbinden“).

**Trennen.** „Trennen“ vergisst in Smutje Passwort, Kalenderwahl, Zuordnung und wartende Änderungen. **Der Kalender bleibt auf dem Server**, bis du ihn dort löschst (iPhone: App Kalender › „Kalender“ › ⓘ beim Kalender „Smutje“ › „Kalender löschen“; Nextcloud: Kalender-App › „…“ beim Kalender › „Löschen“). Bei iCloud das App-spezifische Passwort unter `account.apple.com` mit „Entfernen“ widerrufen. Notweg ohne Oberfläche: `docker compose exec <dienst> node dist-server/cli.js disconnect caldav` (bei der Entwicklung `pnpm cli disconnect caldav`).

### Vorschläge

Im geöffneten Gericht („Einstellungen“ am Gericht oder „+“) steht unter „Rezept“ der Knopf **„Vorschläge“**. Er zeigt unter „Was passt hierher?“ die fünf Rezepte, die an diesem Tag zu dieser Mahlzeit am besten passen, für die Personen unter „Wer isst mit“. Jede Karte zeigt den Titel, die Punkte und bis zu drei Gründe; Gründe, die Punkte bringen, stehen grün. „Weitere Vorschläge“ holt die nächsten fünf. Ein Tipp auf eine Karte setzt das Rezept ins Feld „Rezept“; gespeichert wird wie sonst mit „Speichern“. Vorschläge gibt es nur mit Verbindung („Vorschläge gibt es nur mit Verbindung.“).

| Grund | Punkte (Vorgabe) |
| --- | --- |
| „Spinat läuft bald ab“: ein Lebensmittel im Vorrat läuft bald ab und ist am Kochtag noch gut | +30 je Lebensmittel, höchstens 2 |
| „2 von 3 Zutaten im Vorrat“ | bis +20, nach Anteil |
| „Kürbis hat Saison“ | bis +15, nach Anteil der Zutaten mit Saisonangabe |
| „Lieblingsrezept von …“ | +10 |
| „👍 1 von 2“: Anwesende mit Daumen hoch | +20, wenn alle Anwesenden 👍 gegeben haben, +10 bei der Hälfte; wer 👎 gegeben hat, zählt nicht mit |
| „… mag Zwiebel nicht“ | −25 je Person |
| „gab es vor 4 Tagen“: kürzer her (oder später geplant) als der Abstand | −30 |
| „Rest, haltbar bis 23.11.“: nur bei „Planen lassen“, siehe „Reste verplanen“ | +50, dazu +30, wenn er bald abläuft |
| „Passt zu Geburtstag: …“: ein Schlagwort des Rezepts gehört zu einem Sondertermin in der Nähe | +30 (Gewicht „Anlass“), einmal |
| „Zeit unbekannt“, „noch zu prüfen“ | nur Hinweis |

Rot steht ein Hinweis, wenn Smutje das Rezept selbst nie einplanen würde: „Kim mag das nicht“ (👎), „Spargel gibt es gerade kaum“ (und nicht genug im Vorrat; „1 Flasche“ rechnet dabei über den Inhalt des Produkts, Vorrat ohne Inhalt zählt als genug), „dauert 90 Minuten, Zeit: 45“ (Minuten zum Kochen an diesem Tag), „feste Menge (z. B. Kuchen)“. Solche Rezepte stehen hinter allen anderen. Rezepte gegen eine Unverträglichkeit oder die Ernährungsart einer anwesenden Person erscheinen gar nicht. Die Punkte stellt das erste Konto unter Einstellungen › Haushalt › „Vorschläge“ ein. Bei gleichen Punkten ist die Reihenfolge für denselben Tag und dieselbe Mahlzeit immer gleich.

### Planen lassen

Im Wochenplan steht unter „Plan abgleichen“ der Knopf **„Planen lassen“**. Er öffnet drei Wege:

- **„Alle freien Plätze dieser Woche“** füllt in der angezeigten Woche ab heute jede Mahlzeit, die Smutje plant (Einstellungen › Haushalt › Mahlzeiten, „Smutje plant“) und auf der noch nichts steht.
- **„Nächste Woche“** tut dasselbe für die Woche danach.
- **„Plätze wählen“** macht die freien Felder zu Kästchen („Tippe die Plätze an, die Smutje füllen soll.“). „Planen (2)“ schickt die angetippten Plätze; „Abbrechen“ beendet die Auswahl.

Smutje wählt je Platz das Rezept mit den meisten Punkten (siehe „Vorschläge“), so wie es sich selbst einplanen würde: Rezepte mit rotem Hinweis kommen nie dran. Ein schon verplantes Rezept zählt bei den nächsten Plätzen als „gab es vor … Tagen“, und ein bald ablaufendes Lebensmittel zählt nur beim ersten Gericht, das es braucht.

Danach öffnet sich **„Vorschlag“**: je Tag die neuen Gerichte mit Mahlzeit und Gründen, je mit einem Kästchen (alle angehakt). Was du nicht willst, hakst du ab; **„Übernehmen (n)“** trägt den Rest ein, unten steht „n Änderungen übernommen“ mit „Rückgängig“. Liegt ein neues Gericht im Zeitraum des aktuellen Einkaufszettels, steht dazu „Der Zettel passt nicht mehr zum Plan.“ mit dem Link „Zettel erneuern“; der Zettel ändert sich nie von selbst. **„Verwerfen“** löscht den Vorschlag. Fand Smutje für Plätze kein passendes Rezept, steht oben „n Plätze ohne passendes Rezept“; ein Platz, auf dem inzwischen etwas steht, bleibt frei.

Ein Vorschlag liegt auf dem Server, bis du ihn übernimmst oder verwirfst, höchstens 14 Tage. Solange steht im Plan auf jedem Gerät „Ein Vorschlag wartet auf dich.“; ein Tipp öffnet ihn. Hat sich der Plan inzwischen geändert, steht beim Übernehmen „Der Plan hat sich inzwischen geändert. Lass neu planen.“ Eingetragene Gerichte von Smutje gelten als „von Smutje geplant“; änderst du Rezept, Text, Tag oder Mahlzeit von Hand, gelten sie als von dir geplant. Planen lassen geht nur mit Verbindung („Planen lassen geht nur mit Verbindung.“).

### Gesund planen

Smutje achtet beim Vorschlagen und bei „Planen lassen“ auf die **Wochenbilanz** nach den Empfehlungen der DGE (2024): Gezählt werden die Gerichte einer Planwoche, nicht Mengen. Vorgabe: höchstens 2 Gerichte mit Fleisch oder Wurst, 1 bis 2 mit Fisch, mindestens 1 mit Hülsenfrüchten. Eine Zutat zählt erst ab 30 g je Person; eine Sardelle in der Soße macht also kein Fischgericht. Steht bei einer Zutat keine Menge in Gramm (etwa „1 Stück“) oder hat das Rezept eine feste Menge (Blech), zählt sie immer. Ob ein Lebensmittel Fleisch, Fisch oder Hülsenfrucht ist, sagt seine „Gruppe (DGE)“ (siehe „Lebensmittel“).

Die Regeln sperren nichts, sie verteilen Punkte: Ein drittes Fleischgericht kostet 40 Punkte („schon 2× Fleisch diese Woche (höchstens 2)“), ein Fisch- oder Hülsenfruchtgericht, das der Woche noch fehlt, bringt 25 („Fisch fehlt noch diese Woche“), dazu bis 15 für den Anteil an Gemüse, Obst und Hülsenfrüchten und 10 für Vollkorn. Findet Smutje nichts Besseres, plant er trotzdem. Auf einer Vorschlagskarte stehen höchstens drei Gründe, Pluspunkte zuerst; ein Abzug steckt dann nur in der Punktzahl.

Im Wochenplan steht unter dem Zeitraum eine Zeile wie „Wochenbilanz: Fleisch 1 von höchstens 2 · Fisch 0 von 1–2 · Hülsenfrüchte 1 von mindestens 1“. Zahlen über der Grenze oder unter dem Mindestwert sind rot. Die Zeile rechnet mit Plan und Rezepten auf dem Gerät und steht deshalb auch ohne Netz; Reste und Gerichte ohne Rezept zählen nicht.

**Nährwerte der Woche.** Darunter steht, was die geplanten Mahlzeiten im Schnitt je Person und Tag liefern, neben dem Richtwert der DGE, etwa „Je Person und Tag: 820 kcal (Richtwert 2100 kcal) · Salz 3,1 g (höchstens 3,8 g) · Ballaststoffe 9 g (mindestens 30 g) · Fett 34 % der Energie (bis 30 %) …“ und dem Hinweis „Nur geplante Mahlzeiten“. Gerechnet wird die Summe der geplanten Gerichte, geteilt durch die Personen des Eintrags und durch die Tage der Woche, an denen etwas geplant ist; was nicht im Plan steht (Frühstück zu Hause, Snacks), fehlt also. Der Richtwert ist der Mittelwert der Personen des Haushalts nach Alter (aus dem Geburtsjahr), Geschlecht und Bewegung (siehe „Vorlieben“); ohne Angaben gilt eine Person von 25 bis 50 Jahren mit wenig Bewegung. Die Personen liest Smutje nur mit Netz; ohne Netz gilt dieser Standard. Eiweiß und Zucker stehen ohne Richtwert, denn die DGE nennt Eiweiß je Kilogramm Körpergewicht und Zucker nur für freien Zucker, den die Werte nicht trennen. Es gibt kein Urteil, keine Farben und keinen Einfluss auf Vorschläge. Die Zeile erscheint nur mit „Gesundheitsregeln anwenden“. Quelle der Richtwerte: Deutsche Gesellschaft für Ernährung, Referenzwerte für die Nährstoffzufuhr (Auszug); Werte der Lebensmittel: BLS 4.0 (siehe „Nährwerte“). Das ersetzt keine Ernährungsberatung.

Unter Einstellungen › Haushalt › **„Gesund planen“** ändert ein Konto mit der Rolle `admin` die Zahlen oder schaltet mit „Gesundheitsregeln anwenden“ alles ab; dann fehlen die Zeile und die Gründe. Die Punkte stehen unter „Vorschläge“ („Gesund: …“). Nach den Empfehlungen der DGE (2024) für gesunde Erwachsene von 18 bis 65 Jahren. Für Kinder, Schwangere, Stillende, Ältere und bei Krankheit gelten andere Werte; im Zweifel hilft eine Ernährungsfachkraft. Gezählt werden Gerichte im Plan, nicht Mengen.

### Umplanen

„Heute keine Lust“: Öffne ein Gericht im Plan (ab heute, noch nicht gekocht) und tippe **„Umplanen“**. Es gibt drei Wege:

- **„Streichen“** – das Gericht soll weg oder woanders hin.
- **„Ersetzen“** – stattdessen etwas anderes: ein Rezept aus den Vorschlägen (nur solche, die Smutje auch selbst einplanen würde) oder ein freier Text im Feld „Oder etwas anderes, z. B. „Pizza essen gehen““, bestätigt mit „Ersetzen“.
- **„Tauschen mit …“** – zeigt die Gerichte der nächsten zwei Wochen; ein Tipp tauscht die beiden Plätze.

Bei „Streichen“ und „Ersetzen“ zeigt Smutje sofort unter **„So könnte der Plan aussehen“** bis zu drei Varianten, die günstigste zuerst:

- **„Verschieben“** – das Gericht rückt auf den nächsten freien Platz danach.
- **„Nachrücken“** – es nimmt den Platz des nächsten Gerichts, das Smutje geplant hat; dieses rückt auf den nächsten freien Platz oder fällt weg.
- **„Weglassen“** – das Gericht fällt weg. Ein Rest bleibt dabei im Vorrat.

Jede Karte sagt, wie viel sich sonst ändert („nichts sonst ändert sich“ oder „1 weitere Änderungen“), und nennt die Gründe, etwa „Lasagne → Do., 26.11.“, „Linsensuppe fällt weg“, „statt Lasagne“ oder „Spinat läuft am 25.11. ab“, wenn ein Gericht hinter das Ablaufdatum einer Zutat aus dem Vorrat rutschen würde. Ein Tipp auf eine Karte (oder auf ein Gericht bei „Tauschen mit …“) öffnet den „Vorschlag“ mit allen Änderungen angehakt; „Übernehmen (n)“ trägt sie ein, mit „Rückgängig“. „Verwerfen“ führt zurück zu den Varianten.

Smutje bewegt dabei nur Gerichte, die es selbst geplant hat, ab heute und nicht gekocht; was du von Hand eingetragen hast, bleibt stehen. Ausnahmen sind das Gericht, an dem du umplanst, und beim Tauschen beide Gerichte. Ein Ersatz gilt als von dir geplant. Was eine Verschiebung, eine Streichung und ein ablaufendes Lebensmittel kosten (Vorgabe 1, 2 und 5), stellt das erste Konto unter Einstellungen › Haushalt › „Vorschläge“ bei „Umplanen: …“ ein. Vergangenes lässt sich nicht umplanen. Umplanen geht nur mit Verbindung.

**Neue App-Version.** Vorschläge können jetzt die Gründe „verschoben“, „fällt weg“ und „statt …“ tragen. Eine ältere App im Cache zeigt dann „Diese App-Version passt nicht mehr zum Server“, bis du „Jetzt laden“ tippst.

### Frag Smutje

Mit **„Frag Smutje“** sagst du Smutje in eigenen Worten, worauf ihr Lust habt, oder stellst eine Frage zum Kochen. Den Knopf gibt es im Wochenplan unter „Planen lassen“, wenn das erste Konto unter Einstellungen › KI **„Planen mit KI“** eingeschaltet hat (Vorgabe aus) und die KI eingerichtet ist. Er geht nur mit Verbindung.

1. „Frag Smutje“ tippen. Ins Feld „Worauf habt ihr Lust?“ schreiben, z. B. „Heute keine Pasta“ oder „Was koche ich mit dem restlichen Kürbis?“.
2. Unter „Für diese Plätze“ stehen die freien Mahlzeiten der angezeigten Woche ab heute, die Smutje plant; der nächste freie ist angehakt. Höchstens 14 Plätze.
3. „Fragen“ schickt die Anfrage.

Ist es ein Wunsch, öffnet sich der **„Vorschlag“** wie bei „Planen lassen“: je Gericht eine kurze Begründung der KI, oben ihr Kommentar. „Übernehmen (n)“ trägt ein, „Verwerfen“ löscht. Ist es nur eine Frage, steht die Antwort als Text im Blatt, und nichts wird eingeplant. Passten Vorschläge der KI nicht (ein Rezept, das es nicht gibt, ein Platz, der nicht gefragt war), fehlen sie, und darunter steht „n Vorschläge der KI passten nicht und fehlen.“ Antwortet die KI nicht, steht dort „Die KI hat nicht geantwortet. Versuch es mit „Planen lassen“.“

**Die KI wählt nur, was Smutje selbst einplanen würde.** Smutje bewertet vorher ohne KI alle Rezepte für die gewählten Plätze wie bei „Planen lassen“. Was für eine anwesende Person nicht geht (Unverträglichkeit, Ernährungsart, 1 Stern) oder an einem der Plätze zu lange dauert, kommt nicht in Frage; von den übrigen gehen die besten 50 an die KI. Die KI kann statt eines Rezepts auch einen Text vorschlagen, etwa „Essen gehen“. Was sie antwortet, prüft Smutje wie jeden Vorschlag von außen; sie kann selbst nichts ändern.

**Was hinausgeht.** Nur auf Tipp auf „Fragen“: dein Text, die gefragten Tage mit dem Namen der Mahlzeit, die Titel, Schlagworte und Minuten der 50 Rezepte, die Namen bald ablaufender Lebensmittel mit Datum, die Titel der Reste mit Datum und die Namen von bis zu 30 Lebensmitteln mit Saison. Nie gehen hinaus: Namen von Personen, Mengen, Preise, Läden, Vorlieben, Unverträglichkeiten und Wertungen. Das steht auch im Blatt über „Fragen“. Ausschalten: Einstellungen › KI › „Planen mit KI“.

**Neue App-Version.** Die Einstellungen kennen jetzt „Planen mit KI“. Eine ältere App im Cache zeigt beim Abgleichen „Diese App-Version passt nicht mehr zum Server“, bis du „Jetzt laden“ tippst.

### Mit eigenem Chat planen

Ohne Schlüssel und ohne Anbindung planst du mit einem beliebigen Chat (ChatGPT, Claude, Gemini …). Im Wochenplan unter „Planen lassen“ gibt es **„Mit eigenem Chat planen“**; die Seite geht nur mit Verbindung.

1. **Plätze wählen.** Angeboten werden die freien Mahlzeiten der nächsten 7 Tage; die freien Abende sind angehakt.
2. **„Text kopieren“** tippen und den Text im Chat einfügen. Klappt das Kopieren nicht (manche Browser verbieten es), steht der Text in einem Feld und ist markiert; dann von Hand kopieren. Wurde er gekürzt, steht „Der Text wurde gekürzt; nicht alle Rezepte sind dabei.“ Der Text bittet den Chat, nur ein JSON zu antworten.
3. **Antwort einfügen.** Die Antwort des Chats ins Feld „Antwort einfügen“ kopieren und **„Vorschau zeigen“** tippen. Es öffnet sich dieselbe Vorschau wie bei einem KI-Assistenten über MCP, mit „Aus einem Chat eingefügt“. Erst „Übernehmen (n)“ trägt ein; „Verwerfen“ löscht. Der Vorschlag liegt auf dem Server und wartet, bis du ihn übernimmst oder verwirfst, auch auf anderen Geräten.

Was nicht passt, fehlt in der Vorschau (ein Rezept, das es nicht gibt, ein Platz, der schon belegt ist). Steht in der Antwort kein JSON, ist es kaputt, passt es nicht zum Format oder passt keine Änderung zu deinem Plan, sagt Smutje es mit einem Satz; die Antwort darf höchstens 65 536 Zeichen lang sein. Es warten höchstens 20 Vorschläge von außen zugleich.

**Was im Text steht.** Die gewählten Plätze, die Zahl der Personen, Rezepttitel mit Minuten und Schlagworten (bis zu 150, ohne was für jemanden nicht geht) und die Namen von bis zu 30 Lebensmitteln mit Saison. Je nach den Schaltern unter Einstellungen › Schlüssel › „Was KI-Assistenten lesen dürfen“ dazu: Vorrat mit Mengen, bald Ablaufendes und Reste, der Plan, die Einkaufsliste und die Ernährung ohne Namen. Nie darin: Namen von Personen, Vorlieben je Person, Preise, Produkte und Läden. Der Text geht erst an den Chat, wenn du ihn dort einfügst; Smutje schickt nichts selbst.

### Reste verplanen

Ein Rest aus „Gekocht“ („Rest aufheben“, siehe „Verbraucht, weggeworfen, Reste“) kommt bei „Planen lassen“ als eigene Mahlzeit in Frage, solange er am Tag noch haltbar ist. Er heißt im Plan „Rest von <Rezept>“, mit dem Grund „Rest, haltbar bis 23.11.“, für höchstens so viele Personen, wie er Portionen hat. Ein Rest bringt 50 Punkte, und läuft er bald ab, zusätzlich die Punkte von „läuft bald ab“; bei gleichen Punkten gewinnt der Rest vor einem Rezept. Jeder Rest wird höchstens einmal verplant. Isst eine anwesende Person das Rezept des Rests nicht (Unverträglichkeit, Ernährungsart, 1 Stern), bleibt er draußen. Die Punkte stellt das erste Konto unter Einstellungen › Haushalt › „Vorschläge“ bei „Rest verplanen“ ein.

Ein Rest im Plan hat statt „Jetzt kochen“ den Knopf **„Gegessen“**: Er zieht die Personen des Gerichts als Portionen vom Rest im Vorrat ab, ohne Dialog („Vorrat nachgeführt.“, mit „Rückgängig“); bleibt nichts übrig, verschwindet der Rest. „Gekocht zurücknehmen“ im geöffneten Gericht bucht die Portionen zurück. Ein Rest im Plan kommt nie auf den Einkaufszettel.

**Neue App-Version.** Plan-Einträge können jetzt ein Rest sein. Eine ältere App im Cache zeigt beim Abgleichen „Diese App-Version passt nicht mehr zum Server“, bis du „Jetzt laden“ tippst.

### Jetzt kochen

**Öffnen.** In der Rezeptansicht steht unter dem Titel „Jetzt kochen“; es nimmt die Personen (oder das Vielfache) mit, die gerade eingestellt sind. Im Plan und auf „Heute“ hat jedes Gericht mit Rezept einen eigenen Knopf „Jetzt kochen“; langes Drücken öffnet stattdessen gleich „Gekocht“. In den Einstellungen des Gerichts steht „Jetzt kochen“ neben „Gekocht“ (nur mit Rezept und noch nicht gekocht). Die Kochseite hat keine Leiste: oben der Titel und „Kochen beenden“ (✕, führt zurück), darunter die Personen, dann die Anleitung in großer Schrift und darunter die Zutaten. Bei einem Gericht aus dem Plan gelten dessen Personen („für 4 Personen“, ändern über das Gericht im Plan); bei einem Rezept lassen sie sich mit − und + ändern.

**Prüfung.** Beim ersten Öffnen vergleicht Smutje die Zutaten mit dem Vorrat auf dem Gerät. Fehlt etwas, erscheint „Nicht alles im Vorrat“ mit je einer Zeile wie „Butter: 50 g fehlen“, „Spaghetti: nicht im Vorrat (200 g)“ oder „Salz: ohne Lebensmittel, Vorrat unbekannt“. „Trotzdem kochen“ geht weiter, „Zurück“ kehrt um. Das ist nur ein Hinweis; der Vorrat auf dem Gerät kann älter sein.

**Abhaken.** Jede Zutat ist eine Zeile zum Antippen: Kästchen mit Haken, der Text wird durchgestrichen; ein zweiter Tipp nimmt es zurück. Die Häkchen bleiben auf diesem Gerät, auch ohne Netz, nach dem Sperren des Bildschirms und nach dem Neuladen; der Server kennt sie nicht. Das Gerät hält die letzten fünf Kochvorgänge. Solange die Kochseite offen ist, bleibt der Bildschirm an (wo der Browser das kann).

**Zeitmesser.** Steht in der Anleitung eine Zeit („10 Minuten“, „5–7 Min.“, „1 ½ Stunden“, „30 Sek.“), ist sie unterstrichen und antippbar. Ein Tipp startet einen Zeitmesser; bei „5–7 Min.“ zählt die obere Zahl. Er steht oben auf der Seite, bleibt beim Scrollen sichtbar und zeigt etwa „10 Minuten: 9:58“. Bis zu fünf Zeitmesser laufen zugleich; „Stopp“ nimmt einen weg. Die Zeitmesser bleiben auf diesem Gerät gespeichert und laufen nach dem Neuladen weiter. Ist die Zeit um, piept das Gerät dreimal, vibriert wenn es kann, und „10 Minuten sind um.“ wird angesagt; der Zeitmesser bleibt mit „0:00“ stehen, bis du „Fertig“ tippst. Der Ton kommt nur bei geöffneter App und nicht bei gesperrtem Bildschirm; solange du kochst, bleibt der Bildschirm an. Am iPhone braucht der Ton einen vorherigen Tipp auf eine Zeit (das ist der Start). Ist die App beim Ablauf geschlossen, siehst du beim Öffnen „0:00“, aber hörst nichts.

**Gekocht.** Unten stehen „Gekocht und gegessen (1 von 3 abgehakt)“ und daneben „Vorgekocht (1 von 3 abgehakt)“, siehe „Vorgekocht und Bereit“. Es öffnet „Gekocht: was vom Vorrat abgeht“, aber nur für die abgehakten Zutaten, nie mehr als vorhanden; darunter „Nicht abgehakt, wird nicht abgezogen: …“. „Übernehmen“ bucht wie im Plan, mit „Rückgängig“, und führt zurück. Ein Rezept, das nicht im Plan steht, wird dabei als gekochtes Gericht für heute eingetragen, bei der Mahlzeit, die nach der Uhrzeit gerade dran ist; im Plan lässt es sich wie jedes andere mit „Gekocht zurücknehmen“ zurücknehmen. „Gekocht“ geht nur mit Verbindung; ohne steht „„Gekocht“ geht nur mit Verbindung. Deine Häkchen bleiben gespeichert.“

### Vorrat

**Liste.** Unter „Vorrat“ steht alles, was im Haus ist, nach Lagerort (Kühlschrank, Tiefkühler, Vorratsschrank). In jedem Lagerort stehen oben, was abgelaufen ist oder bald abläuft, dann der Rest nach Datum, zuletzt Dinge ohne Datum. Eine rote Pille sagt „Abgelaufen seit 1 Tag“ oder „… seit 3 Tagen“, eine graue „Läuft heute ab“, „Läuft morgen ab“ oder „Läuft in 3 Tagen ab“. Als „bald“ gilt, was in höchstens 3 Tagen abläuft (Einstellung des Haushalts). Unter dem Namen stehen Menge und Einheit, „Menge offen“. Gehört ein Eintrag zu einem Lebensmittel, das nie leer sein darf, trägt er die Pille „Nie leer“. „Im Vorrat suchen“ filtert nach dem Namen, egal ob groß oder klein geschrieben.

**Lagerorte zu- und aufklappen.** Tippe auf einen Lagerort, um ihn zu- oder aufzuklappen; das Gerät merkt es sich. Beim Suchen sind alle offen.

**Anlegen und ändern.** „Neu im Vorrat“ öffnet den Editor; ein Tipp auf einen Eintrag ebenso. Pflicht ist nur der Name. Wählst du ein „Lebensmittel“ aus der Liste, schlägt Smutje den Lagerort vor (zuerst der Lagerort, den du am Lebensmittel eingestellt hast, sonst nach Abteilung: Kühlregal → Kühlschrank, Tiefkühl → Tiefkühler, sonst Vorratsschrank), solange du den Lagerort nicht selbst gewählt hast; ist der Name noch leer, übernimmt er den des Lebensmittels. „+1 Woche“ und „+1 Monat“ setzen „Haltbar bis“ ab heute. Dinge wie Salz, die nie ausgehen sollen, stellst du am Lebensmittel ein (siehe „Darf nie leer sein“). Menge und Einheit dürfen leer bleiben.

**Löschen und Rückgängig.** „Löschen“ im Editor entfernt den Eintrag sofort; 10 Sekunden lang steht unten „Rückgängig“. Nach Speichern gilt dasselbe.

**Vorrat als Text erfassen.** „Als Text erfassen“ öffnet ein Feld, in das du einfach tippst, was dazugekommen ist, etwa „2 kg Kartoffeln, 1 l Milch, Butter bis 3.12.“. Trenne die Dinge durch Zeilenumbruch, Komma mit Leerzeichen oder Semikolon (ein Komma in „1,5 kg“ bleibt, wo es ist). „bis 3.12.“ oder „MHD 3.12.“ am Ende einer Angabe setzt „Haltbar bis“; ohne Jahr nimmt Smutje das nächste solche Datum ab heute. „Vorschau“ zeigt je Zeile Name, Menge, Einheit, Lebensmittel (mit Herkunft), Lagerort und „Haltbar bis“; alles lässt sich ändern, ein Häkchen weniger lässt die Zeile weg. Ist vom selben Lebensmittel schon etwas da, steht „Schon im Vorrat: …“ darunter. Ist die KI eingerichtet, liest sie den Text; sonst, oder wenn sie nicht antwortet, macht Smutje aus jeder Zeile einen Eintrag. „Übernehmen“ legt alles auf einmal an (höchstens 50 Einträge), 10 Sekunden lang mit „Rückgängig“. Smutje legt nie Einträge zusammen: Kartoffeln, die schon da sind, bekommen einen zweiten Eintrag. Das geht nur mit Verbindung.

**Auf „Heute“.** Unter „Läuft bald ab“ stehen höchstens 5 Einträge, die abgelaufen sind oder bald ablaufen, darunter „Alles im Vorrat“. Das Ganze ist ein Feld mit grünem Streifen links, ohne weißen Hintergrund, und „Alles im Vorrat“ ein Knopf. Liegt noch kein Vorrat auf dem Gerät, fehlt der Abschnitt.

**„Wird knapp“ auf „Heute“.** Nach „Läuft bald ab“ steht ein Feld „Wird knapp“ mit jedem Lebensmittel, das nie leer sein darf und unter seinem Mindestvorrat liegt: „noch 2 Packungen“, oder „Keins mehr da“ ohne Mindestmenge. „Auf die Einkaufsliste“ setzt die fehlende Menge als Zeile auf die Liste, auch ohne Netz (dann wartet sie auf dem Gerät bis „Senden“); danach steht dort „Steht auf der Liste“. Ohne Einkaufsliste auf dem Gerät ist der Knopf aus („Erst die Einkaufsliste abgleichen.“). Liegt noch kein Vorrat auf dem Gerät, fehlt das Feld; wird nichts knapp, steht „Nichts wird knapp.“

**Produkte und Preise.** Ein Produkt ist ein Lebensmittel in seiner Packung mit dem Preis, den ihr zahlt, etwa „Rotwein, Flasche, 750 ml, 4,99 €“. Der Link „Produkte“ oben im Vorrat und der Eintrag „Produkte“ unter „Einstellungen“ führen zur Liste (Adresse `/produkte`). Sie sieht aus wie „Lebensmittel“ und „Haushaltsartikel“: unter der Überschrift steht ein Satz, darunter „Produkte suchen“ und „Abteilung“ (die des Lebensmittels des Produkts, ohne Lebensmittel „Sonstiges“); „Im Vorrat“ zeigt nur Produkte, die zu Hause liegen, „Nicht im Vorrat“ nur die, die fehlen. Die Liste steht nach Abteilung geordnet, „Noch zuordnen“ und „Inhalt fehlt“ bleiben oben (die Suche gilt auch dort). Mit „Lebensmittel“ und „Haushalt“ oben wechselst du zwischen den drei Seiten; „Lebensmittel“, „Haushaltsartikel“ und „Produkte“ stehen auch unter „Einstellungen“. Je Produkt zeigt die Liste Name, Packung und Inhalt („Flasche · 750 ml“), aktueller Preis mit Grundpreis („4,99 € (6,65 € je l)“) und, sobald es zwei Preise gibt, „teurer seit 12.11.“, „billiger seit …“ oder „Preis gleich geblieben“. Ein Tipp auf ein Produkt öffnet zuerst den **Steckbrief** (Adresse `/produkte/<Nummer>`): ruhiger Text mit Lebensmittel, Packung, Preis mit Grundpreis, Strichcodes und dem Preisverlauf, nur was ausgefüllt ist, ohne Eingabefelder. Oben rechts neben dem Namen steht „Produkt bearbeiten“; das öffnet den Editor. Speichern oder „Abbrechen“ führen zurück zum Steckbrief, Löschen zur Liste. „Neues Produkt“ öffnet gleich den Editor. Der Editor: Name (Pflicht), Lebensmittel, **Packung** (was du im Laden in die Hand nimmst: Packung, Flasche, Dose, Glas, Tüte, Beutel, Becher, Schale, Netz, Kasten, Karton, Tube oder Stück; Vorgabe Packung), **Inhalt** mit „Einheit des Inhalts“ (g, kg, ml, l oder Stück, etwa 750 ml oder 500 g; damit rechnet Smutje beim Kochen und Planen), „Preis je Flasche“ (je nach Packung, z. B. „4,99“; darunter der Grundpreis je kg, je l oder je Stück) und „Strichcodes (optional)“ mit 8 bis 14 Ziffern, mehrere durch Leerzeichen getrennt. Am Telefon zeigt ein kleiner Pfeil unten, dass Strichcodes und Preise weiter unten folgen; Tippen führt hin. Der Inhalt darf fehlen, etwa wenn du ihn an der Kasse nicht weißt. Beim Anlegen liest „Scannen“ neben dem Feld „Strichcodes“ den Strichcode mit der Kamera ins Feld. Ein Strichcode gehört zu genau einem Produkt. Ändert sich der Preis, merkt Smutje sich den alten: unter „Preisverlauf“ steht jeder Preis mit Tag und Person, der neueste oben (die letzten 200). Ein Produkt, das noch im Vorrat liegt, lässt sich nicht löschen. Die Währung stellt das erste Konto unter Einstellungen › Haushalt ein (Vorgabe Euro). Nach dem Update zeigt eine App, die noch die alte Version im Cache hat, beim Abgleich „Veraltet“, bis du „Jetzt laden“ tippst.

**Produkt im Vorrat.** Im Editor eines Vorratseintrags wählst du unter „Produkt“ eines aus; angeboten werden die Produkte des gewählten Lebensmittels, ohne Lebensmittel alle. Daneben steht „Preis je Flasche“ (je nach Packung): Änderst du ihn dort, kommt der neue Preis beim Speichern in den Preisverlauf des Produkts. Mit Produkt zählst du statt „Menge“ und „Einheit“ die Packungen: „Flaschen“ (bzw. „Tüten“, „Gläser“ …) mit `−` und `+`, und bei einem Produkt mit Inhalt „Angebrochen, Rest in ml“ für die offene Packung (weniger als ein ganzer Inhalt). Smutje speichert daraus die Gesamtmenge, etwa 2 Flaschen und 300 ml als 1800 ml. Die Liste zeigt dann „2 Flaschen à 750 ml“, „1 Flasche + 300 ml offen“, „Flasche angebrochen, 300 ml“ oder ohne Inhalt „3 Tüten“; ab 1000 g bzw. 1000 ml steht kg bzw. l da („2 Packungen à 1 kg“). Passt die gespeicherte Menge nicht zum Produkt (andere Einheit), bleiben „Menge“ und „Einheit“ wie bisher. Ein Eintrag ohne Menge bleibt bei 0 Packungen ohne Menge. **Inhalt nachtragen:** Hat ein Produkt noch keinen Inhalt und liegt in Packungen gezählt im Vorrat, rechnet Smutje beim Speichern des Inhalts diese Einträge um („3 Tüten“ mit 150 g → „3 Tüten à 150 g“) und meldet „1 Eintrag im Vorrat in g umgerechnet.“; „Rückgängig“ nimmt Produkt und Einträge zusammen zurück. Dasselbe gilt, wenn du den Inhalt über Open Food Facts übernimmst. Das gilt auch, wenn du dabei die Packungseinheit änderst: „1 Packung“ wird bei „Flasche, 500 ml“ zu 500 ml. Tippst du bei einem Produkt mit Inhalt „1“ und „Flasche“, zeigt der Editor eine Flasche, und Smutje speichert 500 ml; so rechnen Einkaufszettel, „Gekocht“ und Vorschläge die Flasche an. Was vor dieser Version noch als „1 Flasche“ im Vorrat stand, rechnet Smutje beim Start einmal um.

**Ohne Netz.** Der Vorrat liegt auf dem Gerät und ist ohne Netz lesbar. Neues vom Server holt „Vorrat abgleichen“ (oben in der Liste und auf „Heute“). Ändern geht nur mit Verbindung; dann sind „Neu im Vorrat“, „Speichern“ und „Löschen“ gesperrt, darüber steht „Ändern geht nur mit Verbindung.“

### Einlagern mit Scan

**Wozu.** Was neu ins Haus kommt und nicht über die Einkaufsliste lief, nimmst du mit „Einlagern“ oben im Vorrat auf (Adresse `/vorrat/einlagern`). Smutje bucht es als Kauf und als Vorrat.

**Kamera erlauben.** Beim ersten Öffnen fragt das iPhone, ob Smutje die Kamera benutzen darf; tippe „Erlauben“. Halte den Strichcode ins Bild, bis darunter eine Zeile erscheint. Smutje liest EAN-13, EAN-8 und UPC-A sowie QR-Codes nach GS1 Digital Link (die Adresse darin wird nie geöffnet; ein anderer QR-Code zeigt „Dieser QR-Code enthält keinen Produktcode und wird nicht geöffnet.“). Die Kamera geht nur über `https` (oder auf dem eigenen Rechner über `localhost`) und schaltet sich ab, sobald du die Seite verlässt oder die App in den Hintergrund geht. Hast du die Kamera abgelehnt, erlaubst du sie in den Einstellungen des iPhones (Safari › Kamera bzw. bei der App auf dem Home-Bildschirm in den Website-Einstellungen) wieder.

**Code eintippen.** Ohne Kamera steht nur das Feld „Code eintippen“ mit „Übernehmen“ da, darüber „Keine Kamera verfügbar. Tippe den Code ein.“ Das Feld gibt es immer, auch mit Kamera. Ein Code mit falscher Prüfziffer zeigt „Das ist kein gültiger Strichcode.“

**Zeilen.** Ein bekannter Code zeigt das Produkt mit Packung, die Zahl der Packungen unter dem Namen der Packungseinheit des Produkts („Flaschen“, „Tüten“, ohne Angabe „Packungen“) mit `−` und `+` (Vorgabe 1), „Lagerort“ (vorgeschlagen nach dem Lebensmittel des Produkts) und „Haltbar bis“ mit „+3 Tage“, „+1 Woche“ und „+1 Monat“. Scannst du denselben Code noch einmal, kommt eine Packung dazu. Ein unbekannter Code ergibt eine Zeile „Neues Produkt“ mit „Name (optional)“, „Packung“ (Flasche, Tüte, Glas …; Vorgabe „Packung“) und „Inhalt (optional)“ mit Zahl und Einheit (g, kg, ml, l, Stück). Mit Inhalt bucht Smutje Packungen mal Inhalt („2 Flaschen à 750 ml“); ohne Inhalt zählt der Vorrat nur in Packungen („2 Flaschen“), und das Produkt steht unter „Produkte“ bei „Inhalt fehlt“. Ohne Namen heißt das Produkt wie sein Code, umbenennen kannst du es später unter „Produkte“. „Entfernen“ nimmt eine Zeile heraus.

**Einlagern und Rückgängig.** „Einlagern (n)“ bucht alle Zeilen auf einmal: neue Produkte, je Zeile einen Kauf (mit Preis, wenn das Produkt einen hat) und einen Vorratseintrag in der Einheit des Inhalts, in der Liste etwa „2 Packungen à 500 g“. Danach steht „n Einträge im Vorrat.“ 10 Sekunden lang mit „Rückgängig“; das nimmt Produkte, Käufe und Vorrat zusammen zurück. Ohne Verbindung geht Einlagern auch: Die Zeilen bleiben auf dem Gerät, „Einlagern (n)“ zeigt „Bestätigt. Wird gesendet, sobald Verbindung da ist.“, und gebucht wird beim nächsten Senden (siehe „Korb im Laden“).

**Schon beim Einkauf erfasst.** Scannst du beim Einlagern einen Code, der in den letzten 2 Tagen in einem Korb war (auf diesem Gerät oder, nach „Vorrat abgleichen“, von jedem Gerät), fragt Smutje „Schon beim Einkauf erfasst. Trotzdem einlagern?“. „Trotzdem einlagern“ nimmt die Zeile auf, „Weglassen“ nicht. So kommt, was im Laden schon im Korb gebucht wurde, nicht ein zweites Mal in den Vorrat.

### Korb im Laden

**Wozu.** Im Laden scannst du, was du in den Wagen legst, auch ohne Empfang. Beim Verlassen bestätigst du den Korb; Smutje bucht alles als Kauf und Vorrat und hakt passende Zeilen der Einkaufsliste ab. „Korb“ steht oben in der Einkaufsliste (Adresse `/einkauf/korb`).

**Scannen.** Wie beim Einlagern: Kamera oder „Code eintippen“, Packungen („Flaschen“ …) mit `−` und `+`, bei einem unbekannten Code „Packung“ und „Inhalt (optional)“, Lagerort, Haltbar bis. Ein Produkt, das das Gerät kennt, steht gleich mit Namen da. Ein unbekannter Code steht als „Neues Produkt“ mit „Wird beim Senden zugeordnet“; ein Name ist optional. Steht ein Artikel auf der Einkaufsliste (dasselbe Produkt oder, wenn die Zeile kein Produkt hat, dasselbe Lebensmittel), zeigt die Zeile „Auf der Einkaufsliste abgehakt“. Der offene Korb bleibt auf dem Gerät, auch wenn du die App schließt. Ein Korb hat höchstens 200 Artikel.

**Bestätigen.** „Korb bestätigen (n)“ bucht mit Verbindung sofort: „n Artikel im Vorrat gebucht.“ mit „Rückgängig“ (nimmt Produkte, Käufe, Vorrat und die Haken auf der Einkaufsliste zusammen zurück). Ohne Verbindung steht „Bestätigt. Wird gesendet, sobald Verbindung da ist.“, und der Korb wartet oben in „Korb“ und „Vorrat“ als „Korb vom TT.MM., ungesendet (n)“. Gesendet wird, wenn du wieder „Korb bestätigen“, in der Einkaufsliste „Senden“ oder auf „Heute“ „Alles abgleichen“ tippst. Höchstens 5 Körbe warten auf einem Gerät; ein sechster zeigt „Zu viele ungesendete Körbe. Bitte erst senden.“

**Zurücknehmen.** Bis ein Korb gesendet ist, nimmt „Zurücknehmen“ an „Korb vom …“ ihn ganz vom Gerät; nichts wird gebucht. Danach korrigierst du mit „Rückgängig“ oder im Vorrat.

**Einkaufsliste.** Was der Korb abhakt, steht auf der Liste als „gekauft“ und kommt nur einmal in den Vorrat, auch wenn jemand dieselbe Zeile auf einem anderen Gerät abgehakt hat. Dann zeigt die Liste einen Konflikt; „Beide haben gekauft“ bucht die zweite Menge nach, „Nur einmal“ nicht.

**Zwei Geräte, derselbe neue Code.** Scannen zwei Personen denselben unbekannten Code, gibt es danach **ein** Produkt. Wer zuerst sendet, legt es an; beim zweiten steht „„Name“ gab es schon; zusammengelegt.“ Lehnt der Server einen Korb ab, bleibt er auf dem Gerät: „Der Server hat den Korb abgelehnt. Er bleibt auf diesem Gerät.“

**Neue App-Version.** Mit diesem Schritt bekommt der Vorrat vom Server ein neues Feld. Eine ältere App im Cache zeigt beim Abgleichen „Diese App-Version passt nicht mehr zum Server“, bis du „Jetzt laden“ tippst. Ungesendete Einkäufe bleiben dabei erhalten.

### Open Food Facts

**Wozu.** Ein neu gescanntes Produkt heißt zuerst nur wie sein Strichcode. [Open Food Facts](https://world.openfoodfacts.org) ist eine offene Datenbank, in die Menschen weltweit Lebensmittel mit Strichcode eintragen. Smutje kann dort Name, Marke, Inhalt und Kategorien nachschlagen. Den Inhalt nimmt Smutje aus den Mengenfeldern von Open Food Facts (Zahl und g oder ml), sonst aus dem Mengentext („500 g“, „6 x 0,33 l“). Die Packungseinheit (Flasche, Tüte …) liefert Open Food Facts nicht; die wählst du selbst.

**Drogerie und Haushalt.** Kennt Open Food Facts einen Code nicht (Zahnpasta, Spülmittel), fragt derselbe Tipp danach [Open Beauty Facts](https://world.openbeautyfacts.org) und [Open Products Facts](https://world.openproductsfacts.org), zwei Schwesterdienste mit denselben Regeln. Du tippst nichts Zusätzliches. Unter der Liste steht, wer den Code kannte: „Gefunden bei Open Beauty Facts, Lizenz ODbL“. Die Grenze von 15 Abfragen je Minute gilt für alle drei zusammen; eine Zeile ohne Treffer bei Open Food Facts kostet bis zu drei davon.

**Einschalten.** Das erste Konto hakt unter Einstellungen › Haushalt „Strichcodes bei Open Food Facts nachschlagen“ an und speichert. Danach einmal „Vorrat“ abgleichen. Vorgabe ist aus.

**Nachschlagen.** Unter „Produkte“ ein Produkt mit Strichcode öffnen und unter den Strichcodes „Bei Open Food Facts nachschlagen“ tippen. Der Knopf fehlt ohne Verbindung, ohne Strichcode und bei ausgeschaltetem Schalter. Smutje nimmt den ersten Strichcode des Produkts. Während der Abfrage steht „Smutje fragt Open Food Facts …“. Danach erscheinen die gefundenen Angaben als Häkchen-Liste: Name, Inhalt und ein Vorschlag für das Lebensmittel, darüber die Marke. Angeboten wird nur, was sich vom Produkt unterscheidet. Was schon eingetragen war, ist nicht angehakt, damit nichts Eigenes überschrieben wird. „Übernehmen“ speichert nur, was angehakt ist, und lässt sich mit „Rückgängig“ zurücknehmen.

**Nachschlagen vor dem Speichern.** Dasselbe geht auch, bevor es ein Produkt gibt: Beim Einlagern, im Korb und beim Erfassen steht an einer Zeile mit unbekanntem Code, und beim neuen Produkt unter den Strichcodes, sobald dort ein Code steht, ebenfalls „Bei Open Food Facts nachschlagen“ (nur mit Verbindung und eingeschaltetem Schalter). Die Vorschau mit den Häkchen ist dieselbe. „Übernehmen“ füllt nur Name, Inhalt und Lebensmittel der Zeile bzw. des Formulars; gespeichert wird erst, wenn du den Korb sendest oder das Produkt speicherst. Die Grenzen von unten gelten für beide Wege zusammen.

**Was hinausgeht.** Nur der Strichcode, sonst nichts: kein Name, kein Haushalt, keine Konten. Smutje fragt nie von selbst, nur auf deinen Tipp. Der Server fragt höchstens einmal je Sekunde und 15-mal je Minute. Tippst du schneller, steht „Bitte kurz warten und noch einmal versuchen.“ Kennt Open Food Facts den Code nicht, steht „Open Food Facts kennt diesen Code nicht.“; das kommt auch, wenn die Datenbank nichts Neues zum Produkt hat. Ist der Dienst nicht erreichbar oder antwortet unbrauchbar, steht „Open Food Facts ist gerade nicht erreichbar.“

**Lizenz.** Die Daten gehören der Gemeinschaft von Open Food Facts. Sie stehen unter der Open Database License (ODbL), die einzelnen Einträge unter der Database Contents License. Wer übernommene Daten weitergibt, nennt die Quelle „Open Food Facts“. Smutje zeigt diesen Hinweis unter der Liste: „Gefunden bei Open Food Facts, Lizenz ODbL“ (bei den Schwesterdiensten steht deren Name). Die Angaben können falsch oder unvollständig sein; prüfe sie vor dem Übernehmen.

**Selbst betreiben.** Open Food Facts bittet darum, dass Programme sich mit einer Kontaktadresse ausweisen. Wer Smutje selbst betreibt, kann sie in der Umgebungsvariable `SMUTJE_OFF_CONTACT` setzen. Ohne sie meldet sich Smutje nur mit seinem Namen und seiner Version.

**Neue App-Version.** Mit diesem Schritt bekommen Einstellungen und Produkte vom Server neue Felder. Eine ältere App im Cache zeigt beim Abgleichen „Diese App-Version passt nicht mehr zum Server“, bis du „Jetzt laden“ tippst.

### Bestand erfassen

**Wozu.** Wenn der Vorrat nicht mehr stimmt, gehst du Lagerort für Lagerort durch und gleichst ihn mit dem ab, was wirklich da ist. Das ist kein Einkauf: Es entsteht kein Kauf und keine Ausgabe. „Erfassen“ steht oben im Vorrat (Adresse `/vorrat/erfassen`) und geht nur mit Verbindung; ohne sie steht dort „Erfassen geht nur mit Verbindung.“

**So geht es.** Oben steht der Fortschritt („1 von 3 Lagerorten erfasst“), darunter die Lagerorte; erledigte tragen „✓ erfasst“. Der Fortschritt gilt nur in diesem Tab und ist weg, sobald du ihn schließt. Ein Tipp auf einen Lagerort zeigt, was laut Smutje dort liegt, je Zeile mit Häkchen (anfangs aus), Menge und „Haltbar bis“. Bei Einträgen eines Produkts steht der Vorrat in Packungen („2 Flaschen à 750 ml“), die Zahl ändert man mit `−` und `+`, und „Angebrochen, Rest“ nimmt den Rest der offenen Packung auf. Hake ab, was da ist; ändere Menge oder Datum, wenn sie nicht stimmen. Was nicht abgehakt ist, geht aus dem Vorrat, auch Salz; „Heute“ meldet dann, dass es knapp wird. Darunter scannst oder tippst du, was noch fehlt; es kommt in diesen Lagerort (Zeilen wie beim Einlagern, auch unbekannte Codes als neues Produkt).

**Übernehmen.** „Lagerort fertig“ öffnet ein Blatt: „Entfällt (n)“ ist, was nicht abgehakt ist, „Neu (n)“ das Gescannte, „Geändert (n)“ das mit neuer Menge oder neuem Datum. „Übernehmen“ schreibt alles auf einmal und zeigt „<Lagerort> erfasst.“ mit „Rückgängig“; das bringt auch entfernte Einträge samt Foto zurück. Fotos entfernter Einträge werden mit gelöscht.

### Verbraucht, weggeworfen, Reste

**Verbraucht und Weggeworfen.** In der Liste „Vorrat“ stehen unter jedem Eintrag zwei Knöpfe: „Verbraucht“ und „Weggeworfen“. Ein Tipp öffnet ein Blatt. Bei einem Eintrag eines Produkts steht zuerst „1 Flasche“ (eine Packung weniger, je nach Packungseinheit „1 Tüte“ …); „¼ übrig“, „½ übrig“ und „¾ übrig“ gelten dann für die offene Packung („In der offenen Packung übrig:“; sind alle geschlossen, für eine davon). Sonst gilt: „Alles“ entfernt den Eintrag samt Foto; „¼ übrig“, „½ übrig“ oder „¾ übrig“ lässt ihn mit der Restmenge stehen (eine angebrochene Packung); bei Dingen mit Menge und Einheit gibt es zusätzlich „Oder übrig“, dort tippst du die Restmenge, in g oder kg beziehungsweise ml oder l, wie es zum Eintrag passt. Mehr als im Vorrat ist, geht nicht („Mehr als im Vorrat.“); ein Eintrag ohne Menge kennt nur „Alles“. Unten steht kurz „Vorrat nachgeführt.“ oder bei „Weggeworfen“ „Als weggeworfen vermerkt.“, 10 Sekunden lang mit „Rückgängig“; das bringt Menge, Foto und den Vermerk zurück. Weggeworfenes merkt sich Smutje (Datum, Name, Menge) für eine spätere Auswertung; es erscheint noch nirgends. Beides geht nur mit Verbindung; ohne sind die Knöpfe gesperrt.

**Zusammenlegen.** Liegen an einem Lagerort mehrere Einträge desselben Lebensmittels und Produkts (etwa dreimal „Milch 1 l“ nach drei Einkäufen), steht über der Liste dieses Lagerorts „Zusammenlegen (2)“; die Zahl sind die Einträge, die wegfallen. Ein Tipp macht daraus einen Eintrag mit der Summe (in der Einheit des ersten, die Mengen anderer Einheiten werden umgerechnet) und dem frühesten Haltbar-bis-Datum. Reste („Gekocht“), Einträge mit Foto und Einträge ohne Menge oder mit einer Einheit, die sich nicht umrechnen lässt, bleiben außen vor. Unten steht „2 Einträge zusammengelegt.“, 10 Sekunden lang mit „Rückgängig“; das bringt alle Einträge zurück. Der Knopf erscheint nur mit Verbindung. Im Vorrat steht Knoblauch in Knollen, Salat in Köpfen, Staudensellerie in Stauden („2 Knollen Knoblauch“ statt „2 Stück“).

**Rest aufheben.** Im Dialog „Gekocht“ gibt es den Schalter „Rest aufheben“ mit dem Feld „Portionen“ (Vorgabe 1). „Übernehmen“ legt dann im Kühlschrank den Eintrag „Rest von <Rezept>“ an, mit der Pille „Rest“, den Portionen statt einer Menge („2 Portionen“, bei einer „1 Portion“) und „Haltbar bis“ ab heute. Wie viele Tage ein Rest hält, stellt das erste Konto unter Einstellungen › Haushalt ein: „Reste halten (Tage)“, 1 bis 14, Vorgabe 3. Von einem Rest lässt sich wie von allem „¼“, „½“ oder „¾ übrig“ nehmen (die Portionen werden abgerundet; wäre nichts mehr übrig, gilt „Alles“). „Gekocht zurücknehmen“ löscht den Rest wieder. Ein Rest geht nur bei einem Gericht mit Rezept.

**Packungen und Inhalt (K4).** Die Antworten der Schnittstelle ändern sich nicht; ein neues Produkt aus Korb, Einlagern oder Erfassen kann jetzt Packungseinheit und Inhalt mitbringen.

**Neue App-Version.** Einstellungen und Einträge vom Server bekommen neue Felder. Eine ältere App im Cache zeigt beim Abgleichen „Diese App-Version passt nicht mehr zum Server“, bis du „Jetzt laden“ tippst.

### Foto statt Strichcode

**Wozu.** Obst, Gemüse oder Brot vom Bäcker haben keinen Strichcode. Ein Foto zeigt später, was gemeint war, und auf Wunsch schlägt Smutje vor, was darauf zu sehen ist.

**Beim Einlagern und im Korb.** Unter dem Scanfeld steht „Foto“. Ein Tipp öffnet die Kamera (oder die Fotos); das Bild wird zu einer neuen Zeile ohne Strichcode mit kleiner Vorschau. Gib ihr unter „Name“ einen Namen; ohne Namen heißt sie „Foto“. Auch an jede gescannte Zeile kannst du mit „Foto“ ein Bild hängen; „Foto entfernen“ nimmt es wieder ab. Gebucht wird wie immer mit „Einlagern (n)“ oder „Korb bestätigen (n)“; das Foto hängt danach am Vorratseintrag.

**Ohne Verbindung.** Fotos warten mit dem Korb auf dem Gerät und gehen beim Senden mit. Höchstens 10 Fotos warten auf einem Gerät; ein elftes zeigt „Höchstens 10 Fotos ohne Verbindung. Bitte erst senden.“ Nach dem Senden liegt das Foto nur noch auf dem Server.

**Im Vorrat.** Einen Eintrag öffnen: Unter „Haltbar bis“ steht das Foto, darunter „Foto“ (neues Bild), „Foto entfernen“ und, wenn die KI eingerichtet ist und Bilder lesen kann, „Was ist das?“. Ohne Verbindung steht statt des Bildes „Foto nur mit Verbindung sichtbar“. Ein Foto über 1 MB oder mehr als 1024 Punkte breit zeigt „Das Foto ist zu groß.“; Smutje verkleinert Fotos aber vorher selbst.

**Was ist das?** Smutje schickt das Foto an die KI (nur auf deinen Tipp) und zeigt „Smutje sieht sich das Foto an …“. Danach stehen bis zu 5 Vorschläge mit Menge da, je mit „Übernehmen“: Das füllt Name, Lebensmittel, Menge und Einheit, aber nur Felder, die noch leer sind; was du schon getippt hast, bleibt. Den Lagerort setzt es, solange du keinen gewählt hast. Hast du ein Produkt gewählt, steht die Menge danach in Packungen (1 kg bei Packungen à 500 g: zwei Packungen). Gespeichert wird erst mit „Speichern“. Scheitert danach nur der Preis des Produkts, ist der Eintrag gespeichert, der Editor bleibt offen und sagt es am Preis; ein zweites „Speichern“ versucht den Preis noch einmal. Erkennt die KI nichts, steht „Smutje hat nichts erkannt.“ Jede Frage kostet etwas vom Monatsdeckel der KI.

**Was gespeichert wird und was hinausgeht.** Das Foto liegt verschlüsselt in der Datenbank und damit auch in jeder Sicherung. Ort, Kamera und Uhrzeit aus dem Bild entfernt der Server immer, bevor er es speichert. An die KI geht nur das gesäuberte Foto mit der Liste der Lebensmittel, kein Name, keine Menge, kein Haushalt. Löschst du den Vorratseintrag, ist auch sein Foto weg (mit „Rückgängig“ kommen beide zurück).

**Neue App-Version.** Mit diesem Schritt bekommt der Vorrat vom Server ein neues Feld. Eine ältere App im Cache zeigt beim Abgleichen „Diese App-Version passt nicht mehr zum Server“, bis du „Jetzt laden“ tippst.

### Einkaufsliste

**Zettel erstellen.** „Einkauf“ im Menü öffnet die Einkaufsliste (Adresse `/einkauf`). „Zettel erstellen“ fragt nach dem Zeitraum („Von“, „Bis“, Vorgabe heute bis in sechs Tagen) und zeigt, wie viele Zeilen der Zettel bekommt. Smutje rechnet die Zutaten aller noch nicht gekochten Gerichte dieses Zeitraums zusammen, zieht den Vorrat ab und füllt auf, was nie leer sein darf (siehe „Darf nie leer sein“); Salz ohne Menge entfällt, solange noch ein Eintrag da ist. Eine Zutat ohne Menge („Olivenöl“, „etwas Öl“) entfällt, sobald von dem Lebensmittel etwas mit Menge im Vorrat liegt. Stück, Zehen, Bund und Ähnliches rundet er auf ganze Zahlen auf. Hat ein Lebensmittel ein Produkt mit Packung, steht die Menge in dessen Packungseinheit da, etwa „2 Flaschen (1,5 l)“ oder „2 Packungen (1 kg)“, mit dem Preis je Packung. „1 Flasche“ im Rezept rechnet über den Inhalt des Produkts, sodass „1 Flasche“ und „200 ml“ Weißwein eine Zeile „950 ml“ werden; ein Produkt ohne Inhalt passt zu einer Menge in seiner Einheit („2 Tüten“), und sein Vorrat zählt nur als „Im Vorrat in anderer Einheit“, wenn die Einheit nicht passt. Gekauft kommt so ein Produkt als Zahl der Packungen in den Vorrat. Es gibt immer nur einen Zettel, und er wird nie ersetzt. „Zettel erstellen“ steht nur da, solange es noch keinen gibt; danach änderst du den Zeitraum unter „Mit Plan abgleichen“ (siehe unten). Oben auf der Liste steht, für welche Tage der Zettel gilt, etwa „Plan vom Do. 17.12. bis So. 20.12.“.

**Aufbau.** Ganz oben steht, wie viel noch zu kaufen ist, etwa „Noch 7 zu kaufen · ca. 12,40 € (3 ohne Preis)“; ist alles abgehakt, „Alles gekauft.“. Zeilen ohne Packung oder Preis zählen in der Summe als „ohne Preis“. Direkt darunter steht das Feld „Was fehlt?“ zum Aufschreiben (siehe unten), dann „Sortieren“ und die offenen Einträge. Was bei früheren Einkäufen gekauft oder verworfen und schon gesendet wurde, liegt zugeklappt ganz unten unter „Archiviert (12)“; ein Tipp klappt es auf. Dort lässt sich nichts abhaken, das Menü „⋯“ geht aber. „Nicht gekauft“ bleibt oben bei den offenen Einträgen. Darunter liegen unter „Laden und Zettel“ die Wahl des Ladens, „Läden“, „Einkauf abgleichen“, „Korb“ und, solange es noch keinen Zettel gibt, „Zettel erstellen“. Ohne Zettel auf dem Gerät oder wenn sich auf dem Server etwas geändert hat, klappt dieser Teil von selbst auf.

**Sortieren.** „Abteilung“ (Vorgabe) ordnet nach Abteilungen (Gemüse, Kühlregal, Trockenware …) in der Reihenfolge des gewählten Ladens. „A–Z“ zeigt alle Einträge in einer Liste nach dem Alphabet; Umlaute stehen beim Grundbuchstaben („Äpfel“ bei A). „Rezept“ ordnet nach dem Gericht, für das ein Eintrag gebraucht wird; braucht ihn mehr als ein Gericht, steht er nur beim ersten. Nach Rezept stehen die Zutaten jedes Rezepts in der Reihenfolge der Abteilungen, beim gewählten Laden in dessen Reihenfolge; erledigte Zutaten stehen zuletzt. Frei aufgeschriebene Einträge stehen am Ende unter „Frei aufgeschrieben“; Gerichte, die das Gerät nicht kennt (Rezepte noch nicht abgeglichen), heißen „Rezept nicht auf dem Gerät“. „Neueste“ zeigt zuerst, was zuletzt aufgeschrieben wurde; Zeilen aus dem Plan zählen mit dem Zeitpunkt, zu dem der Zettel erstellt wurde. Die Wahl merkt sich das Gerät.

**Was an einer Zeile steht.** Unter einer Zeile steht, wenn es zutrifft, das Produkt, „Im Vorrat in anderer Einheit“ (der Vorrat ließ sich nicht umrechnen, etwa Stück statt Gramm) und „Gerade schwer zu bekommen“ (das Lebensmittel ist in diesem Monat meist nicht im Laden; der Hinweis kommt nur, wenn die Lebensmittel mit „Rezepte abgleichen“ auf dem Gerät liegen).

**Abhaken im Laden.** Ein Tipp auf eine Zeile heißt „gekauft“. Jede Zeile hat links ein Kästchen; es bekommt ein Häkchen, die Zeile wird grau, durchgestrichen und rückt ans Ende ihrer Gruppe. Dort bleibt sie bis zum Senden, danach liegt sie im Archiv. Ein zweiter Tipp vor dem Senden nimmt das Häkchen wieder weg. Das geht auch ohne Netz: Der Wechsel liegt dann als „ungesendet“ auf dem Gerät, und unten steht „1 Änderungen ungesendet“ mit „Senden“. Die drei Punkte rechts an einer Zeile öffnen ein Menü: „Nicht gekauft“ (es gab es nicht), „Zurück auf geplant“ (nach „nicht gekauft“, etwa wenn du es woanders kaufst) und „Zurücknehmen“, das deinen letzten noch nicht gesendeten Wechsel dieser Zeile zurücknimmt. Was gesendet ist, nimmt nur „Rückgängig“ zurück. Lange auf einen Artikel drücken (am Mac: Rechtsklick) setzt ihn auf „nicht gekauft“. Nochmal lange drücken holt ihn zurück. Beides geht auch über ⋯. Was du als „nicht gekauft“ markierst, wandert in die Rubrik „Nicht gekauft“ am Ende der Liste. Es bleibt auf dem Zettel, bis der Plan es nicht mehr braucht. Hängt eine Änderung, die sich nicht senden lässt, wirfst du sie unter Einstellungen → Haushalt → „Ungesendete Änderungen verwerfen“ weg; Änderungen an Zeilen, die es nicht mehr gibt, verwirft Smutje beim Senden selbst.

**Senden.** „Senden“ zeigt zuerst, was hinausgeht („Zwiebel: gekauft“ …), ein zweites „Senden“ schickt alles auf einmal. Auf dem Gerät gelöscht wird ein Wechsel erst, wenn der Server ihn bestätigt hat; doppelt gesendet schadet nicht. Ohne Verbindung steht „Konnte nicht senden. Die Änderungen bleiben auf diesem Gerät.“ Lehnt der Server Wechsel ab, etwa weil die Zeile inzwischen vom Zettel genommen wurde, steht „2 Änderungen wurden vom Server abgelehnt.“; sie bleiben auf dem Gerät. Nach dem Senden holt Smutje Einkauf und Vorrat neu.

**Gekauft kommt in den Vorrat.** Vor dem Senden steht unter der Liste, wie viele Artikel in den Vorrat kommen („2 Artikel kommen in den Vorrat.“). Beim Senden bucht Smutje jeden gekauften Artikel als Kauf (mit Tag, Menge, Packungen und Preis, für die spätere Auswertung) und legt ihn im Vorrat an: mit der Menge der Packungen, sonst der Menge der Zeile, im Lagerort passend zur Abteilung (Kühlregal → Kühlschrank, Tiefkühl → Tiefkühler, sonst Vorratsschrank), ohne „Haltbar bis“. Lagerort und Datum änderst du danach im Vorrat. Danach steht unten „2 Artikel im Vorrat gebucht.“ mit „Rückgängig“; das nimmt Wechsel, Käufe und Vorratseinträge zusammen zurück. Gebucht wird jede Zeile nur einmal, auch wenn das Senden wiederholt wird.

**Nicht alles in den Vorrat.** In der Zusammenfassung vor dem Senden steht jeder gekaufte Artikel als Zeile mit Kästchen. Ein Tipp streicht ihn durch („nicht in den Vorrat“); er wird dann als gekauft vermerkt, kommt aber nicht in den Vorrat, zum Beispiel weil du ihn gleich verbrauchst. Der Kauf bleibt für Preise und Auswertung. Ein zweiter Tipp nimmt das zurück. Darunter zählt Smutje mit: „1 Artikel kommen in den Vorrat.“ und „1 nur als gekauft vermerkt, nicht in den Vorrat.“ Nach dem Senden steht etwa „1 Artikel im Vorrat gebucht. · 1 nur als gekauft vermerkt.“; „Rückgängig“ nimmt beides zurück. Waren alle durchgestrichen, steht nur der zweite Teil da. Körbe haben diese Auswahl nicht, sie bestätigst du vor dem Senden. Nach dem Update einmal „Neue Version laden“ tippen, dann gleicht die Einkaufsliste wieder ab.

**Zwei Geräte, ein Artikel.** Haken zwei Personen denselben Artikel unabhängig voneinander ab, etwa eine „gekauft“, die andere „nicht gekauft“, steht an der Zeile „Konflikt“. Ein Tipp darauf öffnet ein Blatt mit beiden Ständen, je mit Status, Tag und Uhrzeit und Person. „Dieses übernehmen“ entscheidet. Haben beide „gekauft“, bietet das Blatt „Beide haben gekauft“ und „Nur einmal“. Im Vorrat steht der Artikel zunächst nur einmal (wer zuerst sendet, bucht); „Beide haben gekauft“ bucht die zweite Menge nach, „Nur einmal“ lässt es dabei. Eine Zeile im Konflikt lässt sich nicht abhaken, nur so auflösen, und das geht nur mit Verbindung; die Entscheidung wird sofort gesendet.

**Mit Plan abgleichen und Einträge.** Der Zettel ändert sich nie von selbst. Hat sich der Plan oder der Vorrat geändert oder willst du andere Tage, tippe auf „Mit Plan abgleichen“. Oben stehen „Von“ und „Bis“ mit dem Zeitraum des Zettels (liegt er schon ganz zurück: heute bis in sechs Tagen), darunter, was „Neu“ dazukäme, was „Wieder offen“ ist, was sich „Geändert“ hat und was „Entfällt“; „Übernehmen“ rechnet den Zettel neu. Was du selbst aufgeschrieben hast, bleibt, solange es offen ist. Bei gleichem Zeitraum bleiben gekaufte Zeilen im Archiv; bei einem neuen Zeitraum fallen gekaufte Zeilen weg, die der Plan nicht mehr braucht, auch selbst aufgeschriebene. Die Käufe bleiben in der Auswertung. Braucht der Plan von etwas Gekauftem mehr, als im Vorrat liegt, ist die Zeile wieder offen, mit der Menge, die noch fehlt; im gleichen Zeitraum gilt das nur für Zeilen mit Lebensmittel und Menge. Zeilen mit Konflikt bleiben, bis er gelöst ist. Der Zettel gilt für den ganzen Haushalt: Es zählt der zuletzt übernommene Zeitraum. Hat jemand den Zettel geändert, während dein Dialog offen war, steht dort „Jemand hat den Zettel inzwischen geändert. …“, und die Vorschau zeigt den neuen Stand. Der Knopf steht rechts neben „+ hinzufügen“. Ist er hervorgehoben und zeigt eine Zahl, würde Abgleichen so viele Zeilen ändern. Die Zahl gilt für den Stand des letzten Abgleichs; nach einer Änderung am Plan erst „Abgleich“ tippen.

**Aufschreiben.** Ins Feld „Was fehlt?“ oben tippen, etwa „Kerzen“, dann „Fertig“ auf der Tastatur oder „+ hinzufügen“. Das Feld leert sich und bleibt bereit für den nächsten Eintrag. Eine Menge darf gleich mit hinein, vorne oder hinten: „500 g Mehl“, „Milch 2 l“, „2 Eier“. Unter dem Feld steht dann „Menge: 500 g“, die Treffer suchen nur nach dem Namen, und die Zeile kommt mit dieser Menge auf die Liste, auch wenn man einen Treffer antippt. Bei einem Produkt mit Packung rechnet Smutje die Zahl der Packungen aus, etwa 2 Packungen à 500 g für „1 kg Spaghetti“. Eine Zahl vorne gilt immer als Menge; „7 Up“ wird also zu 7 × „Up“.

**Aufschreiben ohne Netz.** Das Feld geht auch ohne Netz, etwa im Laden ohne Empfang. Der Eintrag steht sofort auf der Liste, in seiner Abteilung und mit „ungesendet“; unten zählt „… Änderungen ungesendet“ ihn mit, und vor dem Senden steht dort „Kerzen: neu aufgeschrieben“. Du kannst ihn abhaken wie jede Zeile. „Zurücknehmen“ im Menü „⋯“ nimmt zuerst das Häkchen zurück, beim nächsten Mal den Eintrag selbst. Menge, Preis oder Produkt änderst du erst nach dem Senden über das Menü. Steht dasselbe schon auf der Liste, springt Smutje zu dieser Zeile, statt es doppelt aufzuschreiben. Mit „Senden“ gehen zuerst die Körbe hinaus, dann die neuen Einträge, dann die Häkchen; ein abgehakter neuer Eintrag kommt also wie jeder andere gekaufte Artikel in den Vorrat. Hat jemand anderes denselben Eintrag schon aufgeschrieben, entsteht keine zweite Zeile. Auch ein neuer Zeitraum ändert daran nichts. Ohne Verbindung bleibt beim Senden alles auf dem Gerät.

**Treffer beim Tippen.** Schon beim Tippen zeigt Smutje unter dem Feld bis zu acht Treffer: zuerst, was schon auf der Liste steht („auf der Liste“), dann passende Produkte mit Packung und Preis, dann Lebensmittel mit ihrer Abteilung, auch über andere Schreibweisen („Porree“ findet „Lauch“). Groß- und Kleinschreibung und Umlaute zählen nicht („apfel“ findet „Äpfel“). Was du oft kaufst, steht weiter oben und zeigt „7× gekauft“ (gezählt über die letzten 365 Tage). Bei leerem Feld oder einem Buchstaben stehen dort die fünf Dinge, die du am häufigsten kaufst und die noch nicht auf der Liste sind. Ein Tipp auf einen Treffer schreibt ihn auf; ein Produkt kommt mit einer Packung und seinem Preis. Ein Treffer „auf der Liste“ schreibt nichts doppelt, sondern springt zu dieser Zeile. Mit Tastatur: Pfeil runter und hoch wählen, Enter nimmt den gewählten Treffer oder ohne Wahl den Text so, wie er dasteht; Escape schließt die Treffer.

**Wohin der Text kommt.** Direkt unter dem Feld steht immer, wo der Eintrag landet, etwa „Wird zu: Lauch · Gemüse“. Findet Smutje kein Lebensmittel, steht dort „Ohne Lebensmittel · Sonstiges“; der Eintrag kommt dann unter „Sonstiges“. Ist ein Treffer gewählt, zeigt die Zeile, wohin dieser Treffer kommt.

**Ganzes und Teil.** Steht im Rezept „3 Knoblauchzehen“ oder „1 Knolle Knoblauch“, rechnet Smutje mit Zehen bzw. Knollen, auch wenn das Wort im Namen steht. Eine Zahl ohne Einheit meint bei Knoblauch Zehen, bei Thymian und Rosmarin Zweige, bei Lorbeer Blätter, bei Staudensellerie Stangen und sonst Stück. Auf dem Zettel steht ein Lebensmittel möglichst in der Einheit, in der man es kauft, aufgerundet: Knoblauch in Knollen, Kräuter im Bund, Staudensellerie als Staude. Gibt es ein Produkt mit Inhalt oder einen Mindestvorrat, gilt weiter dessen Einheit. Einmalig nach dem Update: „Mit Plan abgleichen“ zeigt manche Zeilen als weggefallen und neu; Häkchen auf diesen Zeilen gehen verloren.

**Nach dem Update.** Nach dem Update einmal „Neue Version laden“ tippen, dann gleicht die Einkaufsliste wieder ab. Der Knopf steht in der Meldung „Eine neue Version von Smutje ist da.“ und heißt dort „Jetzt laden“. Bis dahin meldet „Einkauf abgleichen“, dass die App-Version nicht mehr zum Server passt; die Liste auf dem Gerät bleibt erhalten.

**Preis und Produkt.** Im Menü einer Zeile ändert „Preis ändern“ den Preis je Packung des Produkts (er kommt in den Preisverlauf), „Anderes Produkt“ wählt ein anderes Produkt desselben Lebensmittels oder „Ohne Produkt“. Beides geht nur mit Verbindung.

**Menge ändern.** „Menge“ im Menü „⋯“ geht bei jeder offenen Zeile, auch bei einer aus dem Plan oder dem Mindestvorrat, und nur mit Verbindung. Das Feld nimmt eine freie Menge wie „1 kg“ oder „2“; ein leeres Feld entfernt die Menge. Wo es Sinn ergibt, ändern „−“ und „+“ die Menge um eine Packung oder ein Stück (bei Zeilen mit Produkt und Packung, und bei Stückzahlen; bei „500 g Mehl“ ohne Produkt gibt es sie nicht). Hat die Zeile ein Produkt, steht unter dem Feld, wie viele Packungen das sind. Eine eigene Menge bei einer Zeile aus dem Plan bleibt bei „Mit Plan abgleichen“ stehen, bis die Zeile gekauft ist. Im Menü steht dann „Laut Plan: …“, und „Planmenge“ setzt die Zeile auf das zurück, was der Plan rechnet.

**Zeile löschen.** Hast du etwas Falsches aufgeschrieben, oder hat Smutje es falsch erkannt, entfernt „Löschen“ im Menü „⋯“ der Zeile sie ganz von der Liste. Das geht nur bei selbst aufgeschriebenen Zeilen, die noch offen oder „nicht gekauft“ sind, und nur mit Verbindung; ohne Netz ist der Knopf ausgegraut. Danach steht unten „„Kerzen“ gelöscht“ mit „Rückgängig“, das die Zeile zurückholt. Zeilen aus dem Plan oder aus „Darf nie leer sein“ haben kein „Löschen“, weil „Mit Plan abgleichen“ sie wieder brächte; brauchst du so etwas nicht, nimm „Nicht gekauft“.

**Nach Laden sortieren.** Hast du Läden angelegt, steht unter „Laden und Zettel“ die Auswahl „Laden“. Wählst du einen, stehen die Abteilungen in der Reihenfolge dieses Ladens; Abteilungen, die der Laden nicht nennt, folgen in der üblichen Reihenfolge. „Kein Laden“ nimmt die übliche Reihenfolge. Die Wahl merkt sich das Gerät, auch ohne Netz; nach dem Abmelden ist sie weg.

**Bei … kaufen.** Führt ein Laden das Lebensmittel einer geplanten Zeile („Das kaufe ich hier“), steht im Menü der Zeile für jeden solchen Laden, dem die Zeile nicht schon gehört, „Bei Wochenmarkt kaufen“. Ein Tipp plant die Zeile dort ein; an der Zeile steht dann „Jetzt bei Wochenmarkt“. Hast du so gewählt, steht im Menü zusätzlich „Kein Laden“: Es nimmt die Wahl zurück und stellt die Zeile unter „Überall“. Das ist ein Statuswechsel wie Abhaken: Er geht auch ohne Netz, steht bis zum Senden als „ungesendet“ da und bucht nichts in den Vorrat. Die Zeile bleibt geplant und lässt sich später ganz normal abhaken.

**Nach Laden.** Unter „Sortieren“ ordnet „Laden“ die Liste in Abschnitte je Laden, am Ende „Überall“. Eine Zeile steht bei dem Laden, den du über „Bei … kaufen“ gewählt hast; sonst beim gewählten Laden (unter „Laden und Zettel“), wenn er die Zeile führt (erst das Produkt, sonst das Lebensmittel; „Das kaufe ich hier“); sonst beim ersten anderen Laden nach dem Alphabet, der es führt; sonst unter „Überall“. Der Preis spielt dabei keine Rolle. Der gewählte Laden steht oben, dann die anderen nach dem Alphabet; jeder Abschnitt folgt der Abteilungsreihenfolge seines Ladens. Erinnerungen und Google Tasks zeigen weiter eine einzige Liste ohne Läden.

**Mit VoiceOver und großer Schrift.** Die Liste folgt der Textgröße des iPhones. VoiceOver liest jede Zeile als Ankreuzfeld mit Name, Menge, Preis und Zustand vor, etwa „Tomaten, 500 g, 1,99 €, offen“; noch nicht gesendete Einträge enden auf „ungesendet“, Hinweise wie „Jetzt bei Wochenmarkt“ folgen danach. Nach dem Abhaken bleibt VoiceOver auf der Zeile und sagt „Tomaten gekauft. Noch 6.“, beim letzten „Alles gekauft.“; nach dem Aufschreiben „Kerzen steht auf der Liste.“. Die Sortierung ist eine Gruppe „Sortieren“ aus fünf Knöpfen; der gewählte gilt als ausgewählt. Das Feld „Was fehlt?“ ist ein Eingabefeld mit Treffern: Nach einer kurzen Tipppause sagt VoiceOver „5 Treffer“ oder „Kein Treffer – Enter nimmt den Text so.“, danach die Zuordnung („Wird zu: …“). Die Treffer lassen sich mit Wischen erreichen und mit Doppeltipp wählen; jeder wird mit Name und Pillen vorgelesen, etwa „Lauch, Gemüse, 3× gekauft“. Ein Treffer, der schon auf der Liste steht, setzt VoiceOver auf diese Zeile und sagt „Lauch steht schon auf der Liste.“

**Auf „Heute“.** Liegt ein Zettel auf dem Gerät, steht unter „Einkauf“, wie viele Zeilen noch offen sind, und „Zur Einkaufsliste“ in einem Feld mit grünem Streifen links. Darunter führt „Zur Auswertung“ zur Auswertung der Einkäufe. „Alles abgleichen“ holt auch den Einkauf.

**Ohne Netz.** Der Zettel liegt nach „Einkauf abgleichen“ auf dem Gerät. Ohne Netz kannst du abhaken, nicht gekauft setzen, zurücknehmen und Einträge aufschreiben; Zettel erstellen, erneuern, Preis und Produkt ändern, Zeilen löschen und Konflikte lösen gehen nur mit Verbindung.

### Läden

**Läden anlegen.** „Läden“ (Adresse `/laeden`) erreichst du in der Einkaufsliste über den Link „Läden“, am Rechner auch im Menü links. „Neuer Laden“ fragt nach dem Namen, etwa „Supermarkt“ oder „Wochenmarkt“. Unter „Reihenfolge der Abteilungen“ stehen alle Abteilungen; mit den Pfeilen („Nach oben“, „Nach unten“) bringst du sie in die Reihenfolge deines Wegs durch den Laden. Unter „Das kaufe ich hier“ suchst du Lebensmittel und Produkte und hakst an, was du in diesem Laden kaufst; Gewähltes und Treffer stehen getrennt unter „Lebensmittel“ und „Produkte“ (ein Produkt mit seiner Füllmenge, etwa „Spaghetti, 500 g“); ein Haken weg nimmt es wieder heraus. „Speichern“ legt den Laden an, „Löschen“ entfernt ihn; „Rückgängig“ nimmt beides zurück.

**Kaufe ich bei.** Im Editor eines Produkts (unter dem Preis), eines Lebensmittels oder eines Haushaltsartikels hakst du die Läden an, in denen du es kaufst. Das gilt mit „Speichern“. In der Einkaufsliste nach Laden zählen bei einer Zeile mit Produkt die Läden des Produkts; hat das Produkt keine, die des Lebensmittels.

**Was ein Laden bewirkt.** Ein Laden sortiert die Einkaufsliste und bietet „Bei … kaufen“ an und ordnet die Liste „Nach Laden“ (siehe „Einkaufsliste“). Er ändert nichts am Zettel, am Vorrat oder an Lebensmitteln. Ausnahmen je Lebensmittel (anderer Gang), das Aufteilen der Liste auf mehrere Läden und ein Lagerort je Laden gibt es noch nicht.

**Ohne Netz.** Läden anlegen, ändern und löschen geht nur mit Verbindung. Die Läden selbst kommen mit „Einkauf abgleichen“ auf das Gerät, damit die Liste auch ohne Netz sortiert.

### Einkaufsliste in Apple Erinnerungen

Ein Kurzbefehl auf dem iPhone holt die offenen Zeilen der Einkaufsliste in die Liste „Einkauf“ der App Erinnerungen. Was du dort abhakst, meldet er an Smutje zurück; in Smutje gilt die Zeile dann als gekauft und kommt wie gewohnt in den Vorrat. Das klappt auch automatisch, etwa beim Verlassen des Hauses. Smutje schickt nichts von selbst an das iPhone: Der Kurzbefehl holt und meldet nur, wenn er läuft.

**Schlüssel anlegen.** Unter „Einstellungen“ → „Schlüssel“ einen Namen eingeben (z. B. „iPhone Einkauf“) und bei „Wofür“ **„Erinnerungen: Einkaufsliste“** wählen. Nach „Schlüssel anlegen“ zeigt Smutje den Schlüssel einmal und darunter zwei Adressen, jede mit „Kopieren“:

- „Adresse: Liste holen“ – `https://<deine Smutje-Adresse>/api/reminders/list`
- „Adresse: Abgehaktes melden“ – `https://<deine Smutje-Adresse>/api/reminders/checked`

Der Schlüssel darf nur die Einkaufsliste lesen und Zeilen als gekauft melden, sonst nichts.

**Vorbereiten.** In Erinnerungen eine Liste „Einkauf“ anlegen. Smutje erkennt seine Erinnerungen an der Notiz: Sie beginnt mit `smutje:`, dann die Kennung des Zettels, ein Doppelpunkt und die Kennung der Zeile, etwa `smutje:0b6f…:tomate|mass`. Diese Notiz nicht ändern. Eigene Erinnerungen ohne `smutje:` in der Notiz fasst der Kurzbefehl nie an.

**Kurzbefehl „Einkauf nach Erinnerungen“ bauen.** In der App Kurzbefehle einen neuen Kurzbefehl anlegen. Bei jedem „Inhalte von URL abrufen“ unter „Header“ einen Header `Authorization` mit dem Wert `Bearer smk_…` (das Wort „Bearer“, ein Leerzeichen, dann dein Schlüssel) eintragen. Die Aktionen der Reihe nach:

1. **Abgehaktes melden.**
   - „Erinnerungen suchen“: Liste ist „Einkauf“, „Ist erledigt“ ist an, „Notizen“ beginnt mit `smutje:`. Ergebnis als Variable `Erledigt`.
   - „Wiederholen mit jedem“ über `Erledigt`: aus den „Notizen“ des Objekts mit „Text abgleichen“ (Muster `^smutje:([^:]+):(.*)$`) die Gruppe 1 als `Zettel` und die Gruppe 2 mit „Zu Variable hinzufügen“ in `Schlüssel` sammeln.
   - „Wenn“ `Schlüssel` „hat einen Wert“: „Inhalte von URL abrufen“ mit der Adresse „Abgehaktes melden“, Methode `POST`, Anfragetext `JSON` mit den Feldern `listId` (Text: `Zettel`) und `keys` (Array: `Schlüssel`). Dann „Wörterbuchwert abrufen“ für `message` und „Mitteilung anzeigen“, falls gewünscht.
   - Danach `Erledigt` mit „Erinnerungen entfernen“ löschen (in der Aktion „Vor dem Ausführen bestätigen“ ausschalten).
   - Meldet Smutje beim Wert `error` den Text `other-list` („Inzwischen gibt es einen neuen Einkaufszettel. Bitte die Liste neu holen.“), alle Erinnerungen in „Einkauf“ mit `smutje:` in der Notiz suchen und entfernen; Schritt 2 legt sie neu an.
2. **Liste holen.** „Inhalte von URL abrufen“ mit der Adresse „Liste holen“ (Methode `GET`). Mit „Wörterbuchwert abrufen“ `listId` als Variable `Neuer Zettel` merken und `lines` als `Zeilen`.
3. **Neue Zeilen anlegen.** „Wiederholen mit jedem“ über `Zeilen`: aus dem Objekt `key` und `title` holen, Notiz = `smutje:` + `Neuer Zettel` + `:` + `key`. „Erinnerungen suchen“ in „Einkauf“ mit „Notizen“ ist diese Notiz; gibt es keine, „Erinnerung hinzufügen“ mit dem Titel `title`, Liste „Einkauf“ und dieser Notiz.
4. **Veraltetes entfernen.** Alle offenen Erinnerungen in „Einkauf“ mit `smutje:` in der Notiz suchen. Steht ihre Notiz nicht unter den Notizen aus Schritt 3 (etwa weil die Zeile in Smutje gekauft oder vom Zettel genommen wurde), „Erinnerungen entfernen“.

Die Namen der Aktionen können je nach iOS-Fassung leicht abweichen (etwa „Erinnerungen suchen“ und „Erinnerungen abrufen“).

**Automatisch.** In Kurzbefehle unter „Automation“ zwei persönliche Automationen anlegen, jeweils „Sofort ausführen“:

- „Beim Verlassen“ von „Zuhause“ → „Einkauf nach Erinnerungen“: Die Liste ist frisch, wenn du losgehst.
- „App“ → „Erinnerungen“ „Wird geöffnet“ → „Einkauf nach Erinnerungen“: Abgehaktes geht beim nächsten Öffnen an Smutje.

**Was Smutje antwortet.** „2 abgehakt.“, wenn zwei Zeilen neu als gekauft gelten. „Nichts Neues abgehakt.“, wenn alles schon gemeldet war: Zweimal melden schadet nicht, Smutje bucht jede Zeile nur einmal. „3 Zeilen haben einen Konflikt; bitte in Smutje klären.“, wenn zwei Geräte eine Zeile verschieden abgehakt haben; das klärst du in der Einkaufsliste. Eine Zeile, die in Smutje schon „nicht gekauft“ oder verworfen ist, bleibt so. Von außen wird eine Zeile nur gekauft, nie zurückgenommen.

**In Smutje.** Gemeldete Zeilen stehen nach „Einkauf abgleichen“ als gekauft da und kommen in den Vorrat wie beim Abhaken in der App. Im Konflikt steht bei so einer Zeile „über Erinnerungen“. „Rückgängig“ in der Einkaufsliste nimmt eine Meldung nicht zurück; dafür die Zeile in Smutje ändern.

**Was hinausgeht.** Nur die Titel der offenen Zeilen (Menge, Einheit, Name, bei Packungen etwa „2 × Spaghetti 500 g“) und ihre Kennungen. Keine Namen von Personen, keine Preise, Produkte oder Läden. Die Erinnerungen liegen danach in deiner iCloud.

**Widerrufen.** Unter „Schlüssel“ den Schlüssel „Widerrufen“. Danach scheitert der Kurzbefehl, und nichts wird mehr geholt oder gemeldet.

### Einkaufsliste in Google Tasks

Smutje kann die offenen Zeilen der Einkaufsliste in eine Aufgabenliste **„Smutje Einkauf“** bei Google Tasks schreiben. Auf dem Android-Telefon oder in der App Google Tasks (auch am iPhone) hakst du dort ab; Smutje übernimmt das als **gekauft**, und was du in Smutje abhakst, ist dort erledigt. Das ist der Weg für alle ohne Apple Erinnerungen.

**Einschalten** (nur das erste Konto): Zuerst Google verbinden (siehe „Mit Google Kalender verbinden“; in der Google Cloud Console auch die **Google Tasks API** aktivieren und das Recht `…/auth/tasks` beim Zustimmungsbildschirm eintragen). Dann unter Einstellungen › „Anbindungen“ › „Google Kalender“ ganz unten bei „Einkaufsliste nach Google Tasks“ den Haken setzen. Steht dort stattdessen **„Für Tasks neu verbinden“**, hat der Zugang das Recht für Aufgaben noch nicht: antippen, bei Google erlauben, danach den Haken setzen.

**Wann abgeglichen wird:** höchstens stündlich, sofort nach „Zettel anlegen“ und „Zettel erneuern“ (höchstens einmal je Minute) und mit „Jetzt abgleichen“ (das gleicht Kalender und Aufgaben ab).

**Was passiert:**
- Jede offene Zeile wird eine Aufgabe, etwa „2 × Spaghetti 500 g“; die Reihenfolge ist die der Liste. In der Notiz der Aufgabe steht eine Kennung `smutje:…`; sie nicht ändern.
- Aufgabe in Tasks abgehakt → die Zeile gilt in Smutje als gekauft (im Konflikt steht „über Google Tasks“) und kommt in den Vorrat. Nur von „offen“ zu „gekauft“; was du in Smutje als „nicht gekauft“ gesetzt hast, ändert Tasks nicht.
- In Smutje gekauft → die Aufgabe ist bei Google erledigt.
- Neuer Zeitraum → offene Aufgaben weggefallener Zeilen verschwinden, neue Zeilen kommen. Eine Zeile, die in Smutje wieder offen ist, bekommt eine neue Aufgabe, auch wenn die alte dort erledigt ist.
- **Gelöschte Aufgaben ändern in Smutje nichts** und kommen auch nicht wieder. Eigene Aufgaben ohne `smutje:` in der Notiz fasst Smutje nie an.

**Was hinausgeht:** nur die Titel der offenen Zeilen. Nie Namen von Personen, Preise, Produkte oder Läden.

**Trennen** (Einstellungen › „Anbindungen“) schaltet auch Google Tasks aus; die Liste bei Google bleibt, bis du sie dort löschst. Ohne Netz: `node dist-server/cli.js disconnect google`.

### Auswertung

**Häufigste Produkte.** „Auswertung“ (Adresse `/auswertung`) erreichst du auf „Heute“ über den Link unter „Zu den Rezepten“, am Rechner auch im Menü links. Die Seite „Einkäufe“ zeigt unter „Häufigste Produkte“ die zehn Produkte, die du am häufigsten gekauft hast, als waagerechte Balken: links der Name, rechts die Zahl der Käufe („3×“). Gezählt werden Käufe, nicht Packungen: zwei Packungen auf einmal sind ein Kauf. Käufe mit demselben Produkt zählen zusammen, sonst die mit demselben Lebensmittel, sonst die mit demselben Namen. Darunter stehen dieselben Zahlen als Liste, auch mit vollem Namen, wenn er im Diagramm gekürzt ist.

**Zeitraum.** Oben wählst du „30 Tage“ (Vorgabe), „90 Tage“, „Dieses Jahr“ (ab 1. Januar) oder „Alles“; heute zählt immer mit. Gab es im Zeitraum keinen Kauf, steht „Noch keine Einkäufe in diesem Zeitraum.“ Gezählt wird, was beim Senden der Einkaufsliste als Kauf gebucht wurde. Bei sehr vielen Käufen zählen nur die neuesten 50 000; dann steht ein Hinweis darunter.

**Vier Ansichten.** Oben wechselst du zwischen „Häufigste“, „Kalender“, „Produkt × Monat“ und „Ausgaben“. Die drei letzten zeigen ein ganzes Jahr; mit „‹“ und „›“ gehst du ein Jahr zurück oder vor (ein Jahr in der Zukunft gibt es nicht). Jede Ansicht hat neben dem Bild eine Liste oder Tabelle mit denselben Zahlen.

**Kalender.** Ein Quadrat je Tag, die Wochen als Spalten, die Wochentage als Zeilen (der Wochenbeginn ist Montag). Je mehr Einkäufe an einem Tag, desto dunkler das Grün; hell heißt kein Einkauf. Die Stufen richten sich nach deinen eigenen Einkaufstagen des Jahres: Das dunkelste Viertel der Tage ist am dunkelsten. Auf dem Telefon lässt sich der Kalender seitlich schieben. Darunter steht „Tage mit Einkäufen“ als Liste.

**Produkt × Monat.** Eine Tabelle: links die zehn Produkte, die du in dem Jahr am häufigsten gekauft hast, oben die zwölf Monate, in jeder Zelle die Zahl der Käufe, nach demselben Maßstab grün getönt.

**Ausgaben.** Balken je Monat (Vorgabe) oder je Woche („Pro Woche“, „Pro Monat“) mit der Summe in Euro, darunter dieselben Summen als Liste. Eingerechnet ist der Preis, der beim Senden der Einkaufsliste mitgebucht wurde. Käufe ohne Preis zählen nicht mit; ihre Zahl steht darunter („3 Einkäufe ohne Preis nicht mitgezählt“). Gab es im Jahr keinen Kauf, steht „Keine Einkäufe in diesem Jahr.“

**Ohne Netz.** Die Auswertung rechnet mit den Daten auf dem Server und braucht eine Verbindung. Ohne Netz steht „Die Auswertung braucht eine Verbindung.“

**Gewürze als Grundausstattung.** Im Rezept-Editor steht unter der Grundmenge das Häkchen „Gewürze sind Grundausstattung“; bei neuen und allen bestehenden Rezepten ist es an. Dann kommen Salz, Pfeffer, getrocknete Kräuter und alle anderen Zutaten aus der Abteilung „Gewürze“ nicht auf den Einkaufszettel, werden beim Kochen nicht vom Vorrat abgezogen und zählen bei Vorschlägen nie als „nicht zu bekommen“. Frische Kräuter zählen weiter. Mit „Darf nie leer sein“ am Lebensmittel kommt ein leeres Salz trotzdem auf den Zettel. Im Rezept bleiben die Mengen sichtbar. Schaltest du das Häkchen aus, verhält sich das Rezept wie früher. Eine ältere App auf dem Gerät meldet nach dem Ausschalten „Jetzt laden“ (Daten veraltet), bis du es tippst.

### Lebensmittel

Smutje kennt mehr als 350 Lebensmittel. Über sie ordnet er Zutaten und Vorrat zu, sortiert später die Einkaufsliste nach Abteilung und weiß, was gerade Saison hat. Am Rechner steht „Lebensmittel“ im Menü links; auf dem Telefon führt ein Link oben im Vorrat und eine Karte unter „Einstellungen“ dorthin.

**Liste.** „Abteilung“ bietet nur Abteilungen für Essen und Trinken (ohne Drogerie, Haushalt und Garten, die gehören zu den Haushaltsartikeln); „Sonstiges“ bleibt. Der Link oben heißt „Haushalt“. Die Liste steht nach Namen sortiert, darunter Abteilung und Ernährungsart. Ein grünes „Saison“ sagt: heute geerntet in Deutschland. Ein graues „nicht erhältlich“ sagt: in diesem Monat gibt es das meist nicht zu kaufen. „Lebensmittel suchen“ findet Namen, andere Schreibweisen und gelernte Schreibweisen. Dazu filterst du nach Abteilung und mit den Knöpfen „Hat Saison“ und „Gerade nicht erhältlich“ (beides bezogen auf das heutige Datum auf dem Gerät).

**Saison und Verfügbarkeit.** Ein Tipp auf ein Lebensmittel öffnet zuerst den **Steckbrief** (Adresse `/lebensmittel/<Name>`): ruhiger Text mit Abteilung, Ernährungsart, Gruppe, Saison, „Darf nie leer sein“, Lagerort und Schreibweisen, nur was ausgefüllt ist, ohne Eingabefelder. Oben rechts steht „Lebensmittel bearbeiten“; das öffnet den Editor, „Speichern“ und „Abbrechen“ führen zurück zum Steckbrief, Löschen zur Liste. Im Editor zeigen zwei Reihen mit je zwölf Monatsknöpfen, wann es **im Laden erhältlich** ist und wann es **Saison in Deutschland** hat; gewählte Monate sind farbig hinterlegt. Darunter steht es in Worten, etwa „Apr. bis Juni“ oder „ganzjährig“. Saison geht nur in Monaten, in denen es auch erhältlich ist, denn was hier geerntet wird, liegt auch im Laden: Nimmst du einen Monat bei „erhältlich“ heraus, verschwindet er auch bei „Saison“; setzt du einen Monat bei „Saison“, kommt er bei „erhältlich“ dazu. Mindestens ein Monat muss erhältlich sein.

**Name, Abteilung, Ernährungsart, Schreibweisen.** Der Name hat höchstens 60 Zeichen. „Andere Schreibweisen“ (z. B. „Möhren“, „Karotte“) helfen beim Zuordnen; höchstens 30, und eine Schreibweise, die es schon gibt, nimmt Smutje nicht noch einmal. „Speichern“ übernimmt alles, 10 Sekunden lang mit „Rückgängig“.

**Gruppe (DGE).** Unter „Ernährungsart“ steht die Gruppe nach dem Ernährungskreis der Deutschen Gesellschaft für Ernährung (DGE), etwa „Hülsenfrüchte“, „Wurst“, „Vollkorn“ oder „Nüsse und Samen“. Vorgabe ist „Automatisch (…)“; in der Klammer steht, was Smutje aus Abteilung und Ernährungsart ableitet, bei Katalog-Lebensmitteln mit bekannten Ausnahmen (Linsen und Tofu sind Hülsenfrüchte, Bratwurst ist Wurst, Haferflocken sind Vollkorn, Knoblauch und Brühe zählen zum Würzen). Das passt meist; eine eigene Wahl brauchst du vor allem für eigene Lebensmittel, etwa eine Bohnensorte aus der Dose, die sonst unter „Sonstiges“ fällt. „Automatisch“ zurückwählen und speichern nimmt die eigene Wahl wieder weg; „Auf Vorgabe zurücksetzen“ tut das auch. Die Gruppe ist für die Wochenbilanz im Plan da, die mit einem späteren Schritt kommt (wie viele Fleisch-, Fisch- und Hülsenfrucht-Gerichte in der Woche). Haushaltsartikel haben keine Gruppe.

**Gelernt beim Import.** Hast du beim Import eine Zuordnung korrigiert, merkt sich Smutje die Schreibweise und zeigt sie hier unter „Gelernt beim Import“. Jede gelernte Schreibweise hat einen Knopf „Vergessen“; dann ordnet Smutje diesen Text wieder nach den Regeln zu (Rückgängig ist 10 Sekunden möglich).

**Abteilungen.** Neben Obst, Gemüse, Kühlregal und den übrigen gibt es „Internationales“ (Fischsauce, Currypaste, Reisnudeln, Miso …) und „Snacks“ (Kartoffelchips, Salzstangen …). Sie erscheinen in der Liste, im Editor und in der Einkaufsliste.

**Darf nie leer sein.** Im Editor eines Lebensmittels (und eines Haushaltsartikels) steht der Schalter „Darf nie leer sein“. Ist er an, kannst du „Mindestens im Haus“ mit Einheit angeben, etwa 2 Packungen Milch; ohne Zahl gilt: Ist gar nichts da (Salz), wird es knapp. Eine Zahl braucht eine Einheit, sonst steht „Bitte eine Einheit wählen.“ In „Einheit“ stehen zuerst die Packungseinheiten der Produkte dieses Lebensmittels. In Packungen zählen nur geschlossene; gezählt wird in allen Lagerorten, auch im Tiefkühler. „Zettel erstellen“ füllt immer auf die Mindestmenge auf; die Zeile trägt „Mindestvorrat“. Vorratseinträge dieses Lebensmittels tragen „Nie leer“. Das frühere „Immer da“ am Vorratseintrag gibt es nicht mehr; beim Update zieht es von selbst ans Lebensmittel um.

**Lagerort.** Im selben Editor wählst du „Lagerort“ (Vorgabe „Nach Abteilung“), etwa Butter → Tiefkühler. Er ersetzt den Vorschlag aus der Abteilung beim Einlagern, Scannen, im Korb, beim Buchen und im Vorrat-Editor.

**Enthält.** Im Editor steht unter „Umrechnung“ der Kasten „Enthält“ mit den 21 Gruppen (Allergene, Intoleranzen, Kreuzallergien), in die das Lebensmittel gehört. Gespeichert wird nur, was von der Vorgabe abweicht. Haushaltsartikel haben ihn nicht.

**Umrechnung.** Im Editor steht unter „Darf nie leer sein“ der Kasten „Umrechnung“ mit acht Feldern: „1 ml wiegt … g“ und „1 Stück“, „1 Zehe“, „1 Bund“, „1 Scheibe“, „1 Zweig“, „1 Blatt“, „1 Stange wiegt … g“. „Stängel“ und „Stiel“ zählen als Zweig. Eine Stange Lauch wiegt so viel wie ein ganzer Lauch, eine Stange Staudensellerie ist eine einzelne Stange. Damit rechnet Smutje Gramm und Milliliter sowie Stück, Zehe, Bund, Scheibe, Zweig, Blatt und Stange ineinander um, etwa wenn der Vorrat in Gramm gezählt wird und das Rezept Stück verlangt. Für etwa 150 häufige Lebensmittel gibt es Richtwerte (grau im Feld, z. B. Zwiebel: 1 Stück wiegt 80 g). Leer lassen heißt: Smutje nimmt den Richtwert. Getränke ohne eigenen Wert zählen 1 ml = 1 g. Erlaubt sind 0,1 bis 5000 g, bei „1 ml“ bis 3 g. Der Steckbrief zeigt die Werte, die gelten; stammt einer aus den Richtwerten, steht „(Richtwert)“ dahinter. Kann Smutje etwas nicht umrechnen, steht an der Zeile der Einkaufsliste „Umrechnung fehlt – beim Lebensmittel eintragen“ mit Link zum Lebensmittel; nach dem Eintragen und „Mit Plan abgleichen“ rechnet die Zeile. „Saft von 1 Zitrone“ oder „Abrieb einer Orange“ liest Smutje in einem Rezept als 1 Zitrone bzw. 1 Orange mit der Anmerkung „Saft“ oder „Abrieb“. Mehrzahlen schreibt Smutje richtig („3 Zehen“, „2 Zweige“, „2 Blätter“). Nach dem Update kann eine ältere App im Cache einmal „Jetzt laden“ verlangen. Ändert sich dabei die Einheit, in der ein Lebensmittel auf dem Zettel steht, bekommt die Zeile einen neuen Schlüssel: „Mit Plan abgleichen“ zeigt sie als weggefallen und neu, und Häkchen und Ereignisse der alten Zeile auf dem offenen Zettel gehen verloren. Darunter stehen „Zahl ohne Einheit meint“ (Richtwert Stück, bei Knoblauch Zehe), „Auf dem Zettel in“ (etwa Knolle bei Knoblauch, Bund bei Kräutern) und „Ein Stück heißt“ mit Einzahl und Mehrzahl (etwa Knolle/Knollen). Leer lassen heißt: der Richtwert gilt. Ändert sich „Auf dem Zettel in“, bekommt die Zeile beim nächsten „Mit Plan abgleichen“ einen neuen Schlüssel.

**Eigene Nährwerte.** Im Editor steht unter „Umrechnung“ der Kasten „Nährwerte je 100 g“ mit acht Feldern (Energie, Eiweiß, Fett, davon gesättigt, Kohlenhydrate, davon Zucker, Ballaststoffe, Salz). Grau im Feld steht der Wert aus dem BLS. Eigene Werte gelten nur, wenn alle acht ausgefüllt sind; sonst meldet Smutje „Bitte alle acht Werte eintragen oder alle leer lassen.“. Alle Felder leer heißt: wieder die BLS-Werte (oder keine, bei einem eigenen Lebensmittel). Eigene Werte gehen den BLS-Werten vor, auch bei Lebensmitteln des Katalogs; „Auf Vorgabe zurücksetzen“ entfernt sie. Der Steckbrief zeigt „Je 100 g: …“ und darunter die Quelle (BLS oder „Eigene Werte“). Ein Rezept, das mit eigenen Werten rechnet, sagt es unter den Nährwerten: „Darin eigene oder geschätzte Werte.“ Ist die KI eingerichtet, steht unter den Feldern „Nährwerte schätzen“: Die KI schätzt die acht Werte je 100 g (roh, wenn der Name nichts anderes sagt) und füllt nur leere Felder; sie sind dann farbig umrandet, „Geschätzt – bitte prüfen und speichern.“. Gespeichert wird erst mit „Speichern“. An die KI geht dabei nur der Name und die Abteilung. Haushaltsartikel haben keine Nährwerte.

**Vorgabe.** Jedes Lebensmittel aus dem Katalog hat eine Vorgabe. Neue und geänderte Vorgaben kommen beim nächsten Start dazu, solange du das Lebensmittel nicht selbst geändert hast. Der Kasten „Vorgabe“ zeigt sie. Stimmt alles überein, steht dort „Entspricht der Vorgabe.“, sonst „Auf Vorgabe zurücksetzen“. Das verwirft nach einer Rückfrage alle Änderungen an diesem Lebensmittel; gelernte Schreibweisen bleiben.

**Eigene Lebensmittel.** „Neues Lebensmittel“ oben in der Liste öffnet einen leeren Editor (Abteilung „Sonstiges“, vegan, in allen Monaten erhältlich). Smutje bildet die Kennung aus dem Namen; ein Name oder eine Schreibweise, die es schon gibt, wird abgelehnt („Diesen Namen oder diese Schreibweise gibt es schon.“). Ein eigenes Lebensmittel hat keine Vorgabe; statt des Kastens steht „Eigenes Lebensmittel deines Haushalts.“ mit „Löschen“. Gelöscht wird nach einer Rückfrage, und nur, solange kein Rezept und kein Vorratseintrag es benutzt („Wird noch benutzt: 2 Rezepte, 1 Einträge im Vorrat.“). Dann Zuordnung dort entfernen und noch einmal versuchen. „Rückgängig“ holt es 10 Sekunden lang zurück. Lebensmittel aus dem Katalog lassen sich nicht löschen, nur zurücksetzen.

**Noch zuordnen.** Darunter stehen alle Zutaten aus deinen Rezepten, die noch kein Lebensmittel haben, zusammengefasst nach Schreibweise („Kürbiskernöl“ und „kürbiskernöl“ sind ein Eintrag) und mit der Zahl der Rezepte („in 3 Rezepten“), die häufigsten zuerst (höchstens 500). Texte aus „Ohne Lebensmittel“ fehlen. Je Eintrag gibt es „Ändern“, „Neues Lebensmittel“ und „Nie zuordnen“. Eine Wahl gilt sofort für **alle** betroffenen Rezepte auf einmal, Smutje merkt sich die Schreibweise, und 10 Sekunden lang steht „Rückgängig“ bereit; das nimmt die Zuordnung in allen Rezepten zurück (ein neu angelegtes Lebensmittel bleibt, es lässt sich wie jedes eigene löschen). Hat jemand eines der Rezepte inzwischen geändert, ordnet Smutje nichts zu, lädt die Liste neu und sagt „Inzwischen hat sich etwas geändert. Die Liste ist neu geladen.“ Sind alle Zutaten zugeordnet, steht „Alle Zutaten sind zugeordnet.“ Das geht nur mit Verbindung.

**Zuordnung nachholen.** Nur das erste Konto (Verwaltung) sieht über „Noch zuordnen“ den Kasten „Zuordnung nachholen“. Er sagt, wie viele Zutaten in wie vielen Rezepten und wie viele Vorratseinträge ein Lebensmittel bekommen würden und wie viele dabei in einen passenden Lagerort umziehen. Das betrifft Rezepte und Vorrat, die ohne Zuordnung gespeichert wurden, etwa eine vor dieser Version geladene Sammlung. „Jetzt zuordnen“ ordnet alles auf einmal zu, mit „Zuordnung nachgeholt.“ und „Rückgängig“. Eine schon gesetzte Zuordnung bleibt, Texte aus „Ohne Lebensmittel“ bleiben offen. Ein Vorratseintrag zieht nur um, wenn er im Vorratsschrank liegt (dort landet, was kein Lebensmittel hat) und sein Lebensmittel woanders hingehört, etwa Milch in den Kühlschrank; in einem anderen Lagerort bleibt er. Gibt es nichts zu tun, steht „Es gibt nichts nachzuholen.“ Auf dem Server geht dasselbe mit `docker compose exec -T <dienst> node dist-server/cli.js assign-foods` (bei der Entwicklung `pnpm cli assign-foods`), wie bei „Rezeptsammlung laden“. Eine schon erzeugte Einkaufsliste ändert sich dadurch nicht: Wer die richtigen Abteilungen und Lagerorte sehen will, erzeugt sie danach neu.

**Alles neu zuordnen.** Nur das erste Konto sieht unter „Zuordnung nachholen“ den Kasten „Alles neu zuordnen“. Er rechnet die Lebensmittel aller Zutaten und aller Vorratseinträge noch einmal, auch von schon zugeordneten. Das hilft, wenn sich der Katalog geändert hat: Stand „Kokosmilch“ früher bei Milch, weil es Kokosmilch noch nicht gab, steht sie nach „Neu zuordnen“ bei Kokosmilch, mit „Neu zugeordnet.“ und „Rückgängig“ (10 Sekunden). Gemerkte Schreibweisen gewinnen: Was ihr von Hand gewählt habt, etwa aus „Noch zuordnen“, bleibt. Texte aus „Ohne Lebensmittel“ verlieren ihre Zuordnung. Findet Smutje nichts Neues, bleibt die alte. Ein Vorratseintrag zieht nur um, wenn er dort liegt, wo das alte Lebensmittel hingehört; gescannte Einträge mit Produkt und Reste bleiben, wie sie sind. Auf dem Server geht dasselbe mit `docker compose exec -T <dienst> node dist-server/cli.js assign-foods --all` (bei der Entwicklung `pnpm cli assign-foods --all`). Danach die Einkaufsliste neu erzeugen. „Zuordnung nachholen“ lässt Reste ebenfalls aus.

**Ohne Lebensmittel.** Unten auf der Seite steht die Liste „Ohne Lebensmittel“, z. B. „Wasser“. Zutaten mit genau diesem Namen ordnet Smutje beim Import keinem Lebensmittel zu, auch die KI nicht. Eine Angabe aus der Quelle selbst bleibt. „Hinzufügen“ trägt den Text ein (klein geschrieben, ohne Doppelte), „Entfernen“ nimmt ihn wieder heraus. Das geht nur mit Verbindung.

**Ohne Netz.** Die Lebensmittel kommen mit „Rezepte abgleichen“ aufs Gerät und sind ohne Netz lesbar. Ändern, Anlegen und Löschen gehen nur mit Verbindung; dann sind alle Felder gesperrt, und es steht „Ändern geht nur mit Verbindung.“ darüber. Die Listen „Noch zuordnen“ und „Ohne Lebensmittel“ erscheinen ohne Verbindung nicht.

### Haushaltsartikel

Neben Lebensmitteln kennt Smutje 100 Haushaltsartikel: Drogerie (Zahnpasta, Duschgel, Sonnencreme, Pflaster …), Haushalt (Toilettenpapier, Spülmittel, Waschmittel, Batterien, Kerzen, Backpapier, Alufolie …) und Garten und Blumen (Blumenerde, Dünger, Schnittblumen …). Sie haben Mengen, aber kein Ablaufdatum.

**Wo sie erscheinen.** Im Vorrat, beim Einlagern, im Korb, beim Erfassen und beim Verbrauch, bei Produkten mit Strichcode, in der Einkaufsliste (auch als Treffer beim Tippen), bei Läden („kaufe ich hier“) und in der Auswertung der Einkäufe. In der Einkaufsliste stehen sie in den Abteilungen „Drogerie“, „Haushalt“ und „Garten und Blumen“ zwischen Getränken und Tiefkühl. Neue Vorratseinträge landen im Lagerort „Bad“ (Drogerie) oder „Haushaltsschrank“ (Haushalt, Garten); gibt es diese Lagerorte nicht, im Vorratsschrank. Ein neuer Haushalt bekommt „Bad“ und „Haushaltsschrank“ von Anfang an.

**Wo nie.** Rezepte ordnen ihren Zutaten nie einen Haushaltsartikel zu, auch nicht beim Import, im Editor, per Kurzbefehl oder über Claude. „Backpapier“ in einem Rezept bleibt ohne Lebensmittel und steht auch nicht unter „Noch zuordnen“. Vorschläge, „Planen mit KI“, „Frag Smutje“, „Mit eigenem Chat planen“ und Claude (MCP) bekommen keine Haushaltsartikel zu sehen, weder aus dem Vorrat noch aus der Einkaufsliste noch als Lebensmittel. Nur eine frei getippte Zeile ohne Lebensmittel unter „Sonstiges“ ist nicht als Haushaltsartikel erkennbar und geht dort weiter mit.

**Die Seite „Haushaltsartikel“.** Sie steht in der Zentrale direkt nach „Lebensmittel“; in der Backschaft erreichst du sie über den Link „Haushaltsartikel“ oben im Vorrat und über einen Link oben auf der Seite „Lebensmittel“. Die Artikel stehen nach Abteilung geordnet (Drogerie, Haushalt, Garten und Blumen), darin nach Name. „Artikel suchen“ findet auch Schreibvarianten („klopapier“ → Toilettenpapier). Ein Tipp auf einen Artikel öffnet zuerst den **Steckbrief** (Adresse `/haushaltsartikel/<Name>`): ruhiger Text mit Abteilung, „Darf nie leer sein“, Lagerort und Schreibweisen; oben rechts steht „Artikel bearbeiten“, das den Editor öffnet. Ein Artikel hat nur Name, Abteilung und andere Schreibweisen; Monate und Ernährungsart gibt es nicht. „Neuer Artikel“ legt einen eigenen an, „Löschen“ gibt es nur für eigene, „Auf Vorgabe zurücksetzen“ nur für mitgelieferte. Ändern, Anlegen und Löschen gehen wie bei Lebensmitteln nur mit Verbindung. Oben stehen wie bei „Lebensmittel“ die Suche und „Abteilung“ (Drogerie, Haushalt, Garten, Sonstiges); „Im Vorrat“ zeigt nur Artikel, die zu Hause liegen, „Nicht im Vorrat“ nur die, die fehlen (beide brauchen den abgeglichenen Vorrat und schließen sich aus). Darunter steht die Anzahl.

**Im Vorrat.** Unter der Überschrift schaltet „Lebensmittel · Haushalt“ um; die Wahl bleibt auf dem Gerät. Unter „Haushalt“ stehen die Einträge, deren Lebensmittel ein Haushaltsartikel ist, nach Lagerort und darin nach Name, ohne „läuft bald ab“. Haushaltsartikel haben nirgends „Haltbar bis“: nicht im Eintrag, nicht beim Einlagern, im Korb, beim Erfassen oder bei „Als Text erfassen“. Ein Datum, das du vorher eingetragen hattest, wird nicht gespeichert. Das Feld für das Lebensmittel heißt dort „Lebensmittel oder Artikel“.

**Lagerorte „Bad“ und „Haushaltsschrank“.** Neue Haushalte haben sie von Anfang an. In einem bestehenden Haushalt fehlen sie, und unter „Haushalt“ erscheint dann eine Karte mit dem Knopf „Lagerorte anlegen“. Er hängt beide an die Lagerorte an; nur ein Konto mit Verwaltung sieht den Knopf, die anderen lesen, wo es einzustellen ist (Einstellungen › Haushalt). Sobald einer der beiden Orte da ist, erscheint die Karte nicht mehr.

**Im Rezept-Editor und in der Import-Vorschau** tauchen Haushaltsartikel in der Auswahl „Ändern“ nicht auf.

**Nach dem Update.** Beim ersten Start dieser Version ziehen die 34 bisherigen Nicht-Lebensmittel unter „Sonstiges“ (Backpapier, Alufolie, Küchenpapier, Spülmittel …) zu den Haushaltsartikeln um, sofern ihr sie nicht selbst geändert habt; gelernte Schreibweisen bleiben. Rezepte verlieren dabei ihre Zuordnung zu diesen Artikeln in einem Schritt, der sich rückgängig machen lässt. Eine ältere App auf dem Gerät meldet danach beim Abgleich „Diese App-Version passt nicht mehr zum Server.“, bis du „Jetzt laden“ tippst.

### Ohne Netz und Abgleich

Smutje läuft auch ohne Netz, etwa im Supermarkt. Beim ersten Aufruf legt er sich selbst auf das Gerät und startet danach immer von dort.

**Auf den Home-Bildschirm legen.** Auf dem iPhone und iPad in Safari: „Teilen“ → „Zum Home-Bildschirm“. Dann startet Smutje wie eine App, mit eigenem Symbol. Das ist mehr als Bequemlichkeit: Safari löscht die Daten einer Website, die 7 Tage nicht benutzt wurde. Für Apps auf dem Home-Bildschirm gilt das nicht. Dort meldest du dich einmal neu an. Auf „Heute“ steht dazu einmal ein Tipp, den „Verstanden“ wegnimmt.

**Auf Android.** In Chrome über das Menü ⋮ → „App installieren“ (oder „Zum Startbildschirm hinzufügen“); auf „Heute“ steht dazu einmal ein Tipp. Erlaube Chrome die Kamera für den Scan; hast du abgelehnt, geht es über Chrome › Website-Einstellungen › Kamera. Nur auf Apple-Geräten gibt es den Kurzbefehl „Zu Smutje“ und die Einkaufsliste in Erinnerungen. Auf Android geht die Schnittstelle mit einer App, die HTTP-Anfragen schicken kann (etwa „HTTP Shortcuts“), mit demselben Schlüssel; Einkaufsliste und Kalender kommen später über Google Tasks und Google Kalender.

**Abgleichen.** Auf „Heute“ steht unter „Abgleich“ für jeden Bereich eine Zeile, zurzeit „Rezepte“, „Vorrat“, „Plan“ und „Einkauf“, rechts neben der Überschrift „Alles abgleichen“. Tippe auf das runde Pfeil-Symbol neben dem Bereich (z. B. „Einkauf“). Während des Abgleichs dreht es sich. Oben rechts auf „Heute“, neben dem Gruß, steht dasselbe als kleines Pfeil-Symbol ohne Rahmen: Ein Tipp sendet wartende Körbe und gleicht alles ab, ohne dass du scrollen musst – etwa kurz vor dem Laden, solange das Netz noch da ist. Darunter steht „Alles abgeglichen.“ oder, was nicht geklappt hat. Unter dem Namen siehst du, wann zuletzt abgeglichen wurde („Stand: heute 14:32“) und wie viele Einträge auf dem Gerät liegen. Für VoiceOver heißt der Knopf weiter „Einkauf abgleichen“ usw. Nur dieser Knopf holt Daten auf das Gerät. Nach der Anmeldung auf einem Gerät ohne Daten holt Smutje einmal alles. Klappt es nicht, bleiben die Daten auf dem Gerät, wie sie sind, und Smutje sagt, warum.

**„… neu auf dem Server“.** Solange Smutje offen ist und Netz hat, fragt er jede Minute leise, ob es auf dem Server Neues gibt, ebenso beim Zurückholen der App und wenn das Netz wiederkommt. Gibt es Neues, steht neben dem Knopf zum Beispiel „3 neu auf dem Server“, bei sehr vielen Änderungen „Viel Neues auf dem Server“. Deine eigenen Änderungen zählen nicht mit. Geladen wird erst, wenn du tippst.

**Wenn das Gerät nicht lesen kann.** iOS trennt eine App vom Home-Bildschirm im Hintergrund manchmal von ihrem Speicher. Smutje verbindet sich dann von selbst neu und liest die Einkaufsliste wieder, sobald die App vorn ist. Klappt das nicht, steht in der Einkaufsliste „Der Zettel auf diesem Gerät ließ sich nicht lesen. Gleiche den Einkauf ab.“; Vorrat, Plan und Rezepte zeigen dann ihren Hinweis „Auf diesem Gerät liegt noch kein …“. Ungesendete Änderungen gehen dabei nicht verloren.

**Ohne Verbindung.** Scheitert eine Anfrage oder hat das Gerät kein Netz, steht in der Menüleiste „Ohne Verbindung“. Abmelden geht dann nicht.

**Sperre nach 14 Tagen.** Hatte das Gerät 14 Tage keinen Kontakt zum Server, zeigt Smutje nur noch „Bitte mit dem Server verbinden …“ und den Knopf „Verbinden“. Sobald der Server antwortet, geht es weiter. Änderungen, die noch aufs Senden warten, bleiben erhalten.

**Neue Version.** Eine neue Version von Smutje lädt im Hintergrund, sobald Netz da ist. Oben erscheint dann „Eine neue Version von Smutje ist da.“ Gewechselt wird erst, wenn du „Jetzt laden“ tippst, also nie mitten im Einkauf.

**Daten auf dem Gerät.** Sie liegen unverschlüsselt im Speicher des Browsers. Wer ein entsperrtes Gerät in der Hand hat, kann sie lesen. Beim Abmelden löscht Smutje sie, nur noch nicht gesendete Änderungen bleiben.

**Gewürz der Grundausstattung.** Im Editor steht das Häkchen „Gewürz der Grundausstattung (nicht auf den Zettel, nicht abziehen)“. Anfangs ist es an für alle Lebensmittel der Abteilung „Gewürze“ (dazu die getrockneten Kräuter) und aus für alles andere; du kannst es je Lebensmittel ändern. Was es bewirkt, steht bei den Rezepten.

### Rezeptsammlung laden

Die erfasste Sammlung (Schritte 10 und 11) kommt als Grundbestand in Smutje. Alle Rezepte stehen danach auf „zu prüfen“, mit ihren Hinweisen; du gehst die Liste „Rezepte → Zu prüfen“ durch und gibst frei. Ein zweites Laden legt nichts doppelt an: Rezepte, die schon da sind (gleiche Herkunft), werden übersprungen. „Rückgängig“ nimmt einen ganzen Import zurück.

1. `node scripts/sammlung/status.ts` zeigt `offen: 0` (sonst wird geladen, was fertig ist; ein zweites Laden holt den Rest nach).
2. `node scripts/sammlung/build.ts` erzeugt `privat/sammlung/bestand.json`.
3. Bei der Entwicklung: `pnpm cli import-recipes privat/sammlung/bestand.json`.
4. Auf dem Server: `docker compose exec -T <dienst> node dist-server/cli.js import-recipes - < bestand.json`.

Beim Laden ordnet Smutje den Zutaten ihr Lebensmittel zu, wie beim Speichern eines Rezepts. Ausgabe: `created <n>, skipped <m> (already there)`. Ist die Datei ungültig, endet der Befehl mit Exit-Code 1 und nennt die ersten 20 Befunde. Höchstens 5000 Rezepte je Aufruf.

### Einstellungen

In der Zentrale über „Einstellungen“ im Menü, in der Backschaft über „Ich“ › „Einstellungen“ (Adresse `/einstellungen`). Dort stehen Karten für die Unterseiten und unten „Abmelden“ (wie unter „Ich“). Ohne Verbindung sind die Karten da, die Unterseiten sagen aber, dass Ändern nur mit Verbindung geht.

**Haushalt** (`/einstellungen/haushalt`). Ändern kann nur das erste Konto; alle anderen sehen die Werte nur und lesen „Nur das erste Konto kann das ändern.“

- **Personen im Haushalt** (1–20): für so viele Personen zeigt ein Rezept seine Mengen zuerst.
- **Umrechnung:** „Bis zu so vielen Personen zählt jede voll“ (Vorgabe 5) und „Jede weitere Person zählt“ (Vorgabe 0,8). Mit den Vorgaben rechnet ein Rezept für 6 Personen mit 5 + 0,8 = 5,8 Portionen, für 8 Personen mit 7,4. Große Runden essen erfahrungsgemäß je Kopf etwas weniger.
- **Die Woche beginnt am** (Vorgabe Montag), **Wochenansicht beginnt** („mit heute“, Vorgabe, oder „am Wochenbeginn“) und **„Läuft bald ab“ ab so vielen Tagen vorher** (0–30, Vorgabe 3).
- **Währung** der Preise: Euro (Vorgabe), Schweizer Franken, US-Dollar oder Britisches Pfund.
- **Strichcodes bei Open Food Facts nachschlagen** (Vorgabe aus): siehe „Open Food Facts“.
- **Reste halten (Tage)** (1–14, Vorgabe 3): so lange hält ein Rest aus „Gekocht“, siehe „Verbraucht, weggeworfen, Reste“.
- **Vorgekochtes im Tiefkühler hält (Tage)** (1–365, Vorgabe 120): so lange hält ein vorgekochtes Gericht im Tiefkühler, siehe „Vorgekocht und Bereit“.
- **Rezepte ohne Zeitangabe (Minuten)** (5–600, Vorgabe 45): so lange rechnet Smutje für ein Rezept ohne Zeiten.
- **Vorschläge:** wie viele Punkte ein Grund bringt, siehe „Vorschläge“. „Auf Vorgabe zurücksetzen“ stellt die Startwerte wieder ein; gespeichert wird mit „Speichern“.
- **Mahlzeiten** (höchstens 6) mit ihren Essenszeiten, siehe „Essenszeiten“, und **Lagerorte** (höchstens 20): umbenennen, hinzufügen, entfernen. Ein Lagerort, in dem noch etwas im Vorrat liegt, oder eine Mahlzeit, die noch im Plan steht, lässt sich nicht entfernen; Smutje sagt, wie oft sie noch benutzt wird. Umbenennen geht immer.

„Speichern“ übernimmt alles auf einmal. Hat jemand anderes die Einstellungen inzwischen geändert, sagt Smutje das; „Neu laden“ holt die aktuelle Fassung. Danach zeigen „Rezepte“ und „Vorrat“ unter „Abgleich“ etwas Neues an; erst nach dem Abgleich gelten die neuen Werte auch ohne Verbindung. Diese Änderung lässt sich nicht mit „Rückgängig“ zurücknehmen.

**Essenszeiten.** Unter jeder Mahlzeit stehen:

- **Wird geplant:** Ist der Schalter aus, plant Smutje diese Mahlzeit später nicht von selbst, und die Woche zeigt sie nur an Tagen, an denen etwas eingetragen ist. Vorgabe: **Frühstück und Mittag sind aus**, nur der Abend wird geplant. Wer auch Frühstück oder Mittag planen will, schaltet sie hier ein.
- **Essen ab**, **bis** und **Spätestens:** das Wunschfenster und der späteste Zeitpunkt (Vorgabe Abend 18:00 bis 19:00, spätestens 19:00; Frühstück 7:30 bis 8:00; Mittag 12:30 bis 13:00). Liegt „bis“ vor „Essen ab“ oder „Spätestens“ vor „bis“, sagt Smutje das am Feld.
- **Minuten zum Kochen** je Wochentag Mo bis So (Vorgabe Abend: Mo–Fr 45, Sa und So 90). Leer heißt: keine Grenze. 0 heißt: an dem Tag wird nicht gekocht. Smutje nutzt das für Vorschläge.

**KI** (nur das erste Konto): siehe „KI einrichten“.

**Mein Konto**, **Personen** und **Konten** (nur das erste Konto): siehe „Konten und Personen“.

**Schlüssel** (`/einstellungen/schluessel`, jedes Konto, nur mit Verbindung): Schlüssel für Kurzbefehle und andere Helfer außerhalb der App, siehe „Rezepte per Kurzbefehl“ und „Smutje mit Claude verbinden“.

**Daten** (`/einstellungen/daten`). „Alle Rezepte herunterladen“ speichert eine Datei `smutje-rezepte-<Datum>.json` im Austauschformat von Smutje, die jedes Konto holen darf. Personen und Konten sind nicht darin. Die Datei lässt sich mit `import-recipes` in ein anderes Smutje laden (siehe „Rezeptsammlung laden“). Auf dem iPhone fragt Safari, ob die Datei geladen werden soll; danach liegt sie in der App „Dateien“ unter „Downloads“.
**Vorrat auf null.** Ganz unten auf der Haushalt-Seite, nur für das erste Konto und nur mit Verbindung, stehen zwei Knöpfe. Beide lösen erst nach **langem Drücken** aus (kurzes Tippen sagt nur „Zum Auslösen lange drücken.“) und fragen dann in einem Fenster nach:

- **Alles verbraucht** leert den Vorrat in allen Lagerorten samt Fotos. Käufe, Weggeworfenes, Preise und Auswertung bleiben.
- **Alle Vorräte zurücksetzen** leert den Vorrat und löscht dazu alle Käufe und alles Weggeworfene; die Auswertung beginnt dann neu.

Rezepte, Lebensmittel, Haushaltsartikel, Produkte mit Preisen, Läden, Lagerorte, Plan, Einkaufsliste, Personen und Einstellungen bleiben immer. Danach zeigt Smutje, wie viel gelöscht wurde; „Rückgängig“ bringt alles auf einmal zurück.


### KI einrichten

Mit der KI liest Smutje Rezepte aus Links, Fotos und Text und ordnet Zutaten den Lebensmitteln zu. Ohne Schlüssel arbeitet Smutje ohne KI; alles andere geht trotzdem. Einrichten kann nur das erste Konto: unter „Einstellungen“ die Karte „KI“ (Adresse `/einstellungen/ki`). Andere Konten sehen die Karte nicht, und die Seite sagt ihnen, dass nur das erste Konto die KI einrichten kann. Die Seite geht nur mit Verbindung.

1. **Schlüssel anlegen.** Bei OpenRouter ein Konto anlegen, Guthaben aufladen und einen Schlüssel erzeugen. Setz dort für den Schlüssel zusätzlich ein Guthaben-Limit; das ist der zweite Riegel neben dem Deckel in Smutje.
2. **Adresse.** Vorgabe ist OpenRouter (`https://openrouter.ai/api/v1`). Ein anderer Anbieter geht, wenn er eine Schnittstelle nach dem Muster von OpenAI hat; die Adresse muss mit `https` beginnen und im Internet liegen, nicht im Heimnetz. Nach „Adresse speichern“ gelten die bisherigen Modelle und die Wahl nicht mehr; hol die Modelle neu.
3. **Schlüssel.** Ins Feld „Schlüssel“ eintragen und „Schlüssel speichern“. Danach ist das Feld wieder leer, und Smutje zeigt nur noch „Gesetzt, endet auf …abcd“ (die letzten vier Zeichen). Den ganzen Schlüssel zeigt Smutje nie wieder an. „Schlüssel löschen“ fragt vorher nach.
4. **Modell.** „Modelle beim Anbieter holen“ lädt die Liste. Suchen geht nach Name und Kennung; „Nur Modelle, die Bilder lesen“ ist anfangs an, denn für Fotos braucht es ein solches Modell. Vorgabe ist `anthropic/claude-haiku-5.5`; sie gilt auch, solange keine Liste geholt ist. Nennt der Anbieter keinen Preis, trägst du ihn selbst ein (Dollar je Million Tokens für Eingabe und Ausgabe), sonst zählt der Deckel nichts.
5. **Deckel.** „Kostendeckel im Monat in €“, 0 bis 100 €. 0 schaltet die KI aus. Smutje zählt 1 $ als 1 €, das ist eher vorsichtig. Oben steht der Verbrauch: „Diesen Monat: 0,12 € von 5,00 €“; ist die KI aus, steht darunter, warum.
6. **Verbindung prüfen.** Schickt eine winzige Anfrage an den Anbieter; „Die KI antwortet.“ heißt, alles passt. Das kostet weniger als einen Cent.
7. **Planen mit KI.** Schaltet im Wochenplan „Frag Smutje“ ein (Vorgabe aus), siehe „Frag Smutje“. Wirkt sofort.

**Was hinausgeht.** An den Anbieter geht nur, was du gerade importierst (die Seite, das Foto, der Text) und die Liste der Lebensmittel zum Zuordnen; nie Namen, Konten, Vorlieben, Plan oder Vorrat. Ausnahme ist „Frag Smutje“, wenn „Planen mit KI“ an ist: dann auf Tipp Titel, bald ablaufende Lebensmittel und Reste ohne Mengen (siehe dort). Bei OpenRouter fragt Smutje nur Anbieter an, die nichts speichern und nicht damit trainieren.

**Wo der Schlüssel liegt.** Verschlüsselt in der Datenbank, mit dem Datenschlüssel `SMUTJE_DATA_KEY`. Er geht mit jeder Sicherung mit, ist dort aber ohne den Datenschlüssel nicht lesbar. Er erscheint nie im Protokoll und geht nie an ein Gerät.

### Rezepte per Kurzbefehl

Auf dem iPhone ein Rezept aus Safari, einen markierten Text oder bis zu vier Fotos über „Teilen“ an den Kurzbefehl „Zu Smutje“ schicken: Smutje speichert das Rezept sofort unter „Zu prüfen“ und meldet „Gespeichert: <Titel>“. Ist das Rezept schon da, kommt „Schon in Smutje: <Titel>“, und nichts wird doppelt gespeichert. Ohne KI werden Links mit Rezeptdaten und Texte trotzdem gespeichert („Gespeichert ohne KI: …“; den Rest ergänzt du in Smutje); Fotos gehen nur mit KI.

Es gibt zwei Wege. **Weg 1** (empfohlen) braucht keinen kopierten Schlüssel; Claude darf dann nur lesen. **Weg 2** mit einem festen Schlüssel braucht ihr, wenn Claude auch Pläne vorschlagen oder Rezepte schicken soll.

**1. Weg 1: per Anmeldung, nur lesen.** Voraussetzung: Smutje ist über `https` aus dem Internet erreichbar, und `SMUTJE_PUBLIC_URL` ist genau diese Adresse (siehe „Gut zu wissen“). Fehlt sie, zeigt Smutje beim Verbinden „Die Anmeldung für Assistenten ist auf diesem Server nicht eingerichtet (SMUTJE_PUBLIC_URL fehlt).“

- **In Claude (App oder claude.ai):** unter „Einstellungen“ → „Connectors“ (je nach Fassung „Anpassen“ → „Connectors“; Team und Enterprise: „Organisationseinstellungen“ → „Connectors“) „Eigenen Connector hinzufügen“. Name „Smutje“, Adresse `https://<deine Smutje-Adresse>/api/mcp`. Keine Client-ID und kein Secret eintragen; bei der Anmeldung bleibt die automatische Registrierung. Dann „Verbinden“: Claude öffnet Smutje im Browser.
- **In Claude Code:** im Terminal

  ```
  claude mcp add --transport http smutje https://<deine Smutje-Adresse>/api/mcp
  ```

  danach in Claude Code `/mcp` eingeben, „smutje“ wählen und der Anmeldung im Browser folgen (oder im Terminal `claude mcp login smutje`).
- **In Smutje:** Es erscheint die Seite **„Zugriff erlauben“**. Seid ihr nicht angemeldet, kommt zuerst die Anmeldung und danach wieder diese Seite. Sie nennt den Assistenten, euer Konto und wohin es danach zurückgeht. Bei Claude Code steht dazu eine Warnung, dass die Rückleitung an ein Programm auf diesem Rechner geht; das ist dort richtig, sonst „Ablehnen“. „Erlauben“ gibt Claude Lesezugriff, und es geht zurück zu Claude.
- Claude erneuert die Anmeldung von selbst. Wird sie 30 Tage lang nicht benutzt, verfällt sie, und Claude fragt neu. Jedes Konto stimmt für sich zu, höchstens 10 Verbindungen je Konto.
- **Widerrufen:** unter „Einstellungen“ → „Schlüssel“ im Abschnitt „Verbunden per Anmeldung (nur lesen)“, je Verbindung „Widerrufen“. Danach meldet Claude einen Fehler und muss sich neu anmelden. Das erste Konto sieht dort die Verbindungen aller Konten mit „gehört …“.

**2. Weg 2: mit Schlüssel, lesen und vorschlagen.** Unter „Einstellungen“ → „Schlüssel“ einen Namen eingeben (z. B. „Claude“) und bei „Wofür“ **„KI-Assistent: lesen und vorschlagen“** wählen (oder „KI-Assistent: lesen“). Nach „Schlüssel anlegen“ zeigt Smutje den Schlüssel einmal und darunter die **Adresse für den KI-Assistenten** (`https://<deine Smutje-Adresse>/api/mcp`), beide mit „Kopieren“.

- **In Claude (App oder claude.ai):** wie bei Weg 1 „Eigenen Connector hinzufügen“, aber bei der Anmeldung keine Anmeldung (kein OAuth) und unter **„Request headers“** einen Header `Authorization` mit dem Wert `Bearer smk_…` (das Wort „Bearer“, ein Leerzeichen, dann dein Schlüssel). „Request headers“ ist nach heutigem Stand nicht in jedem Konto da und steht je nach Fassung unter „Erweitert“; fehlt der Abschnitt, geht es mit Claude Code. Die Anmeldung eines Connectors lässt sich danach nicht mehr ändern: für einen neuen Schlüssel oder einen anderen Weg den Connector entfernen und neu anlegen.
- **In Claude Code:**

  ```
  claude mcp add --transport http smutje https://<deine Smutje-Adresse>/api/mcp --header "Authorization: Bearer smk_…"
  ```

**3. Plan vorschlagen lassen (Weg 2).** Mit einem Schlüssel „KI-Assistent: lesen und vorschlagen“ kann Claude über das Werkzeug `propose_plan` Gerichte eintragen, verschieben oder streichen lassen, zum Beispiel auf „Plane mir die Abendessen der nächsten Woche mit dem, was bald abläuft“. Claude bekommt dafür die Mahlzeiten eures Haushalts (etwa „abend (Abend)“) und nimmt Rezepte aus seiner Suche in Smutje.

- Smutje prüft jeden Vorschlag sofort: Tage vor heute, unbekannte Rezepte, Mahlzeiten oder Einträge und Gekochtes fallen heraus. Was übrig bleibt, wird gespeichert; Claude erfährt, wie viele Änderungen angenommen wurden und welche nicht passten. Passt gar nichts, wird nichts gespeichert.
- Im Wochenplan erscheint „Ein Vorschlag wartet auf dich.“. Ein Tipp öffnet die Vorschau. Oben steht, woher er kommt, etwa „Von „Claude“ (KI-Assistent)“ (der Name des Schlüssels), darunter Claudes Anmerkung und je Änderung ein Häkchen. „Übernehmen“ trägt die angehakten ein, „Rückgängig“ in der Meldung nimmt es zurück; „Verwerfen“ löscht den Vorschlag.
- Anders als „Planen lassen“ darf ein Vorschlag von außen auch Gerichte verschieben oder streichen, die ihr von Hand eingetragen habt; ihr seht das in der Vorschau und entscheidet selbst. Was ihr übernehmt, zählt danach als von Hand geplant.
- Hat sich der Plan seit dem Vorschlag geändert, übernimmt Smutje nichts und meldet „Der Plan hat sich inzwischen geändert.“; dann Claude neu fragen.
- Höchstens 20 Vorschläge von außen warten gleichzeitig; danach sagt Smutje Claude, erst welche zu übernehmen oder zu verwerfen. Nach 14 Tagen verschwindet ein Vorschlag von selbst.

**4. Was Claude außer Rezepten liest.** Damit Vorschläge zu dem passen, was da ist, liest Claude auch:

- **Lebensmittel** (`list_foods`): Abteilung, Ernährungsart, Saison und die Monate, in denen man sie kaufen kann. Immer dabei.
- **Haushalt** (`get_household`): das heutige Datum, eure Mahlzeiten mit Zeiten, die Zahl der Personen und, wenn freigegeben, die Ernährung ohne Namen, etwa „1 Person vegetarisch, 1 Person ohne Haselnüsse“. Wer das ist, erfährt Claude nie; Abneigungen, Lieblinge und Sterne gehen nicht hinaus.
- **Vorrat** (`get_pantry`): Name, Menge, Lagerort, Haltbarkeit, „läuft bald ab“ und Reste in Portionen. Produkte, Preise und Fotos nicht.
- **Plan** (`get_plan`): Tag, Mahlzeit, Rezept oder Text und Personenzahl für höchstens 42 Tage; ohne Angabe heute und die nächsten 13 Tage. Wer mitisst, nicht.
- **Einkaufsliste** (`get_shopping_list`): die aktuelle Liste mit Menge, Abteilung und Status. Produkte, Packungen, Preise und Läden nicht.

Claude liest zuerst Haushalt und Vorrat und soll bald Ablaufendes und Reste zuerst verplanen, etwa auf „Plane mir die Woche mit dem, was bald abläuft“.

**Bereiche abschalten.** Unter „Einstellungen“ → „Schlüssel“ steht unten „Was KI-Assistenten lesen dürfen“ mit vier Schaltern: „Vorrat“, „Plan und Mahlzeiten“ (Plan und Haushalt), „Einkaufsliste“ und „Ernährung ohne Namen“. Vorgabe ist alles an. Nur das erste Konto kann sie ändern, alle sehen den Stand. Jeder Tipp gilt sofort („Gespeichert.“) für alle Schlüssel „KI-Assistent“ und später auch für „Mit eigenem Chat planen“. Ein abgeschalteter Bereich verschwindet aus Claudes Werkzeugen, spätestens nach einer Minute; fragt Claude ihn trotzdem an, sagt Smutje „Der Haushalt hat diesen Bereich für KI-Assistenten abgeschaltet.“ Rezepte und Lebensmittel lassen sich nicht abschalten; dafür den Schlüssel widerrufen.

**5. Rezept an Smutje schicken (Weg 2).** Mit einem Schlüssel „KI-Assistent: lesen und vorschlagen“ kann Claude über das Werkzeug `add_recipe` ein Rezept schicken, etwa auf „Speichere das Rezept, das wir eben gebaut haben, in Smutje“. Es steht danach unter „Zu prüfen“; Claude meldet „Gespeichert: <Titel>“.

- Das Rezept kommt nie als „geprüft“ herein, auch wenn Claude es so schickt. Erst ihr gebt es frei.
- Smutje ordnet die Zutaten den Lebensmitteln zu (ohne KI, nach bekannten Schreibweisen und Regeln); was nicht passt, ordnet ihr im Editor zu.
- Schickt Claude dasselbe Rezept noch einmal, meldet Smutje „Schon in Smutje: <Titel>“ und speichert nichts doppelt. Passt etwas nicht zum Format, sagt Smutje „Nicht gespeichert“ und nennt die Felder; Claude kann es dann verbessern.

**Gut zu wissen.**

- Claude greift aus dem Internet auf Smutje zu. Smutje muss deshalb über `https` unter einer öffentlichen Adresse erreichbar sein, und zwar auf dem üblichen Port 443; eine Adresse im Heimnetz geht nicht.
- Was Claude liest, geht an den Anbieter von Claude. Das sind Rezepte (Titel, Schlagworte, Zutaten, Zubereitung, eure Notizen am Rezept), Lebensmittel und die freigegebenen Bereiche aus Schritt 4, beim Vorrat auch Mengen. Namen von Personen und Konten, Wertungen, Vorlieben je Person, Preise, Produkte, Läden und Prüfhinweise bekommt Claude nie.
- Ein Schlüssel für den Assistenten darf höchstens 60 Aufrufe je Minute; danach wartet Claude kurz.
- **Widerrufen** unter „Schlüssel“, Schlüssel und Verbindungen per Anmeldung gleich: Danach meldet Claude beim nächsten Aufruf einen Fehler.
- `SMUTJE_PUBLIC_URL` muss genau die Adresse sein, unter der Claude Smutje erreicht (mit `https://`, ohne `/api/mcp`). Sonst lehnt Smutje die Anmeldung ab, weil Claude die Anmeldung an genau diese Adresse bindet.
- Smutje versteht die MCP-Fassungen 2026-07-28 und 2025-11-25. Claude wählt selbst.

## Daten und Speicherung

Alle Daten liegen in einer Datei `smutje.db` im Datenordner (`SMUTJE_DATA_DIR`, im Container das Volume `/data`). Smutje sichert sie beim Start und danach alle 24 Stunden nach `backups/`; die neuesten 7 Sicherungen bleiben. Vor jeder Änderung am Aufbau der Datenbank entsteht eine weitere Sicherung, die nicht gelöscht wird.

### Datenschlüssel

Der Datenschlüssel `SMUTJE_DATA_KEY` verschlüsselt zusätzlich alles Persönliche: Speiseplan mit Verlauf, Vorrat, Einkaufszettel und die Personen mit ihren Vorlieben und Unverträglichkeiten. Wer nur an die Datenbank oder an eine Sicherung kommt, kann diese Daten nicht lesen.

**Bewahre den Schlüssel getrennt von den Sicherungen auf, zum Beispiel in deiner Passwortverwaltung. Ohne ihn sind Plan, Vorrat und Personen verloren, auch aus jeder Sicherung.** Ein anderer Schlüssel lässt sich nicht nachträglich einsetzen: Passt er nicht zur Datenbank, startet Smutje nicht und meldet `SMUTJE_DATA_KEY does not match this database.`

Bei der Entwicklung (`pnpm dev`, `pnpm cli`) liegt ein eigener Entwicklungsschlüssel in `data/dev-key.txt`; er entsteht von selbst.

### Datenschlüssel aufbewahren und wechseln

**Aufbewahren.** Lege den Schlüssel in deiner Passwortverwaltung ab **und** auf Papier an einem sicheren Ort. Nie neben den Sicherungen, nie im Datenordner, nie in einer Nachricht oder E-Mail. Ohne den Schlüssel sind Plan, Vorrat, Personen, Produkte und die Einstellungen der KI verloren, auch aus jeder Sicherung.

**Wechseln**, etwa wenn der Schlüssel in falsche Hände geraten sein könnte. Smutje muss dafür gestoppt sein; sonst bricht der Befehl ab und ändert nichts.

1. `docker compose stop`
2. `docker compose run --rm <dienst> node dist-server/cli.js rotate-key`
3. Den neuen Schlüssel, der jetzt einmal erscheint, in die `.env` eintragen (`SMUTJE_DATA_KEY=…`) und in der Passwortverwaltung und auf Papier ablegen.
4. `docker compose up -d`

Der Befehl legt vorher eine Sicherung `backups/smutje-<datum>-rotate.db` an und verschlüsselt alles in einem Zug neu. Geht dabei etwas schief, bleibt die Datenbank beim alten Schlüssel, und es erscheint kein neuer. Bei der Entwicklung: `pnpm cli rotate-key`, dann den neuen Schlüssel in `data/dev-key.txt` eintragen.

**Den alten Schlüssel aufheben**, solange es Sicherungen von vorher gibt: die täglichen Sicherungen (7 Tage), die Sicherungen vor einer Änderung am Aufbau der Datenbank und die Datei `…-rotate.db`, bis du sie löschst. Diese Sicherungen lassen sich nur mit dem alten Schlüssel lesen; wer eine davon zurückspielt, trägt auch den alten Schlüssel wieder in die `.env` ein.

**Verlauf der Änderungen.** Smutje hebt die Änderungen 30 Tage lang auf und löscht ältere beim Start und danach täglich. Was älter ist, lässt sich nicht mehr rückgängig machen.

## Wenn etwas nicht geht

| Was man sieht | Was hilft |
| --- | --- |
| „Diese App-Version passt nicht mehr zum Server.“ | Der Server ist neuer als die App auf dem Gerät. Smutje einmal schließen und wieder öffnen; erscheint „Eine neue Version von Smutje ist da.“, „Jetzt laden“ tippen. Die Daten auf dem Gerät bleiben bis dahin, wie sie sind. |
| Passwort vergessen | Auf dem Server: `docker compose exec <dienst> node dist-server/cli.js reset-password <anmeldename>`. Das neue Passwort (20 Zeichen) erscheint einmal; alle Anmeldungen dieses Kontos enden. Bei der Entwicklung: `pnpm cli reset-password <anmeldename>`. |
| „Zu viele Versuche. Bitte warte … Minuten.“ | So lange warten; danach geht die Anmeldung wieder. Weißt du das Passwort nicht mehr: siehe „Passwort vergessen“. |
| Der Server startet nicht: `SMUTJE_DATA_KEY: missing-data-key` | Schlüssel mit `generate-key` erzeugen und in die `.env` eintragen (siehe „Erster Start“). |
| Der Server startet nicht: `SMUTJE_DATA_KEY does not match this database.` | In der `.env` steht ein anderer Schlüssel als beim Anlegen der Datenbank. Den richtigen aus der Passwortverwaltung eintragen. |
| „Keine Verbindung zum Server. …“ | Netz prüfen, kurz warten, Seite neu laden. |
| Einrichtungscode verloren | Server neu starten; solange es kein Konto gibt, steht ein neuer Code im Protokoll. |
