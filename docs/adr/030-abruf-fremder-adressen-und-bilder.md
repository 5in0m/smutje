# ADR-030 · Abruf fremder Adressen und Bilder

**Stand:** 21.11.2026 · **Status:** angenommen · **Schritt:** I2

- **Anlass:** Ab I1 und I3 ruft der Server fremde Adressen ab (Rezeptseiten, KI-Anbieter, Modellliste) und nimmt Fotos an. Wer eine Adresse eingeben kann, könnte darüber Geräte im Heimnetz des Haushalts erreichen (Router, Drucker, andere Container), und Fotos tragen Ort und Kamera in ihren Metadaten. `ARCHITECTURE.md` §11 nennt die Grenzen; hier steht, wie sie durchgesetzt werden.
- **Entscheidung:**
  - **Ein Weg nach außen:** Alle Abrufe gehen über `safeFetch` (`src/importers/fetch/safe-fetch.ts`), gebaut nur mit `node:http` und `node:https`, ohne neue Abhängigkeit.
  - **Eigene `lookup`-Prüfung bei jeder Verbindung:** `safeFetch` gibt `request` eine eigene Namensauflösung. Sie löst alle Adressen auf und reicht sie nur weiter, wenn **alle** öffentlich sind (`isPublicAddress`, `src/importers/fetch/address.ts`); sonst `blocked-address`. Geprüft wird damit genau die Adresse, mit der verbunden wird, auch nach jeder Weiterleitung. Eine IP als Host löst keine Namensauflösung aus und wird vorher geprüft. IPv4 in IPv6 (`::ffff:…`, `64:ff9b::/96`) gilt nach der eingebetteten IPv4-Adresse.
  - **Nur Ports 80 und 443,** nur `https` (Rezeptseiten auch `http`), keine Zugangsdaten in der Adresse; sonst `bad-url`.
  - **Keine Cookies:** Ein `Cookie`-Header des Aufrufers wird entfernt, `Set-Cookie` ignoriert.
  - **Grenzen:** Weiterleitungen von Hand, höchstens `maxRedirects`; Größe beim Lesen gezählt, Abbruch sofort; eine Zeitgrenze für den ganzen Abruf; `Accept-Encoding: identity`, gepackte Antworten mit Ausgabegrenze entpackt.
  - **Bilder säubern auf dem Server:** Der Typ kommt aus den ersten Bytes (nur JPEG und PNG). `stripImageMetadata` entfernt bei JPEG `APP1`–`APP13`, `APP15` und Kommentare, bei PNG alle Zusatzabschnitte außer `tRNS`, `gAMA`, `cHRM`, `sRGB`, ohne neu zu kodieren. Der Server säubert immer, auch wenn der Browser schon verkleinert hat.
- **Verworfen:** Eine Abhängigkeit für SSRF-Schutz: wenig Code, den man selbst prüfen kann, und eine Abhängigkeit mehr in der Lieferkette. Prüfen nur vor dem Abruf: Zwischen Prüfung und Verbindung kann der Name auf eine andere Adresse zeigen (DNS-Rebinding). Bilder unverändert weitergeben: Ort und Kamera gingen an den KI-Anbieter und lägen in der Datenbank.
- **Folgen:** `fetch` und `http.request` werden außerhalb von `safe-fetch.ts` nicht benutzt (Falle „Netz nach außen“). Die Drehung aus EXIF geht beim Säubern verloren; der Browser dreht vorher (I5). Für Tests gibt es `testPort`, um einen lokalen Testserver zu erreichen; die Prüfung der Adresse bleibt dabei gleich. Bilder werden nicht neu kodiert; was ein Bild in seinen Bilddaten selbst verbirgt, bleibt.
