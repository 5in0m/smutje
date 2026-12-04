# ADR-032 · Schlüssel der Schnittstelle, Vorlagen und Rechte

**Stand:** 22.11.2026 · **Status:** angenommen · **Schritt:** S1 (abgestimmt in P6b)

- **Anlass:** ADR-004 versprach eigene Schlüssel für Kurzbefehle, ließ aber offen, wie sie aussehen, was sie dürfen und wie sie geschützt sind. Mit dem Kurzbefehl (S2), Erinnerungen und Kalender-Abo (P13) und einem KI-Assistenten (P17) brauchen mehrere Zugänge ohne Browser einen Weg herein, der weniger darf als eine Sitzung.
- **Entscheidung:**
  - **Form:** `smk_` und 32 Zufallsbyte als base64url, zusammen 47 Zeichen (`/^smk_[A-Za-z0-9_-]{43}$/`). Gespeichert wird nur der SHA-256-Hex in der Tabelle `api_keys`. Der Schlüssel erscheint **einmal**, in der Antwort von `POST /api/keys`; danach nur der Hinweis `smk_` und 4 Zeichen mit `…`. Er erscheint nie im Protokoll des Servers.
  - **Übergabe** nur im Header `Authorization: Bearer <schlüssel>`, nie in der Adresse. Einzige Ausnahme, gebaut in T2 (P13): die Vorlage `calendar-feed` liest `?key=` auf genau ihrer Route, weil Kalender-Apps keine Header setzen.
  - **Vorrang:** Steht ein Header `Authorization` da, gilt nur er; das Cookie zählt dann nicht, und der Server setzt nie ein Cookie. Ein kaputter Header oder ein unbekannter Schlüssel → `401`.
  - (Nutzer) **Vorlagen statt freier Rechte:** Jede Vorlage (`src/domain/auth/api-keys.ts`) nennt ihre Rechte. Eine Route öffnet sich für Schlüssel nur mit `scope`, und nur, wenn die Vorlage dieses Recht hat; sonst `403`. Routen ohne `scope` gehen nur mit Sitzung. Spätere Schritte ergänzen Vorlagen und Rechte, ändern aber keine bestehenden. S1 legt `shortcut-import` mit `recipes:import` an.
  - (Nutzer) **Jedes Konto legt eigene Schlüssel an**, höchstens 20, Name 1–60 Zeichen. `admin` sieht alle (mit Anmeldename) und widerruft alle; ein fremder Schlüssel ist für `member` „nicht gefunden“.
  - **Konto als Obergrenze:** Ein Schlüssel handelt mit der Kennung seines Kontos und hat nie mehr Rechte als das Konto. Nur-admin-Routen prüfen mit `requireAdmin`, das Schlüssel immer ablehnt, auch die eines admin. Wird das Konto entfernt, verschwinden seine Schlüssel (`ON DELETE CASCADE`).
  - **Widerruf** heißt löschen; danach ist der Schlüssel unbekannt. `last_used_at` schreibt der Server höchstens einmal je Stunde.
  - **Fehlversuche:** Ein unbekannter Schlüssel zählt in `login_attempts` unter dem Namen `api-key`. Ab 50 Fehlversuchen insgesamt in 15 Minuten (wie bei der Anmeldung, ADR-004) antwortet der Server `429` mit `Retry-After`.
  - **Keine Commands:** Schlüssel sind wie Sitzungen keine Dokumente; sie stehen nicht in `changes`, in keinem Schnappschuss und sind nicht rückgängig zu machen.
- **Verworfen:**
  - Freie Rechte per Häkchen (Nutzer): leicht falsch eingestellt, und niemand weiß später, wofür ein Schlüssel war.
  - Nur `admin` legt Schlüssel an (Nutzer): Jede Person soll ihren eigenen Kurzbefehl einrichten können.
  - OAuth für die Schnittstelle: ein fremder Dienst oder ein eigener Autorisierungsserver, für einen Haushalt zu groß.
- **Folgen:** Ersetzt in ADR-004 den Absatz „Schnittstelle“. Wer eine Route für Schlüssel öffnet, setzt `scope` und trägt das Recht in eine Vorlage ein, nie mit einem Sonderfall im Guard. Fehlversuche mit Schlüsseln zählen in dieselbe Gesamtgrenze wie Anmeldungen; viele falsche Schlüssel sperren deshalb für 15 Minuten auch die Anmeldung mit Passwort.
