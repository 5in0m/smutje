# ADR-050 · Knopfarten, Symbole und Hinweise

**Stand:** 25.11.2026 · **Status:** angenommen · **Schritt:** U8

- **Anlass:** Knöpfe sahen je Seite anders aus. Dunkel- und Hellgrün hatten keine feste Bedeutung, Links sahen aus wie Aktionen, nur 7 von etwa 255 Knöpfen erklärten sich (`title`, am Telefon unsichtbar). Am iPhone stießen umbrechende Knopfreihen aneinander, und im Wochenplan lief das Datum rechts aus dem Bild (Nutzer, P29).
- **Entscheidung:** (Nutzer, P29)
  1. **Knopfarten:**

     | Art | Klasse | Aussehen | Bedeutung | wann |
     | --- | --- | --- | --- | --- |
     | Hauptaktion | `primary` | dunkelgrün gefüllt | das, was man hier meistens tut oder womit ein Ablauf endet (Speichern, Übernehmen, Senden, Einlagern) | höchstens eine je Seite, Karte oder Dialog |
     | Aktion | `secondary` (Vorgabe) | hellgrün | jede weitere Aktion | beliebig |
     | Wechsel | `ghost` an `<a>` | grüner Text mit Symbol, ohne Fläche | führt auf eine andere Seite, ändert nichts | jeder Link, der wie ein Knopf aussah |
     | Gefahr | `danger` | rot umrandet | löschen, verwerfen, zurücksetzen | immer mit Rückfrage, Rückgängig oder Halten |
     | Umschalter | `.segmented` | Spur mit erhobenem Teil | Ansicht oder Filter | nie für Aktionen |
     | Symbol-Knopf | `icon-button` | rund, 44 × 44 px, nur Symbol | wiederkehrende Aktion in Zeilen (−, +, Bearbeiten, Löschen, Wochen blättern) | immer mit `aria-label` und Hinweis |

  2. **Symbole:** eigene Zeichnungen in `src/ui/icons/` (24er-Raster, Strich 1,75, runde Enden, `currentColor`, `aria-hidden`), kein Paket; 47 Stück. Hauptaktionen zeigen Symbol und Text, wiederkehrende Knöpfe in Zeilen nur das Symbol. Zuordnung:

     | Aktion | Symbol |
     | --- | --- |
     | Neu, Anlegen, hinzufügen, + | `Plus` |
     | weniger, − | `Minus` |
     | Löschen, Entfernen | `Trash` |
     | Bearbeiten, Ändern | `Pencil` |
     | Speichern, Übernehmen, Gekauft, Gekocht | `Check` |
     | Schließen, Abbrechen | `Close` |
     | Suchen | `Search` |
     | Scannen | `Scan` |
     | Foto | `Camera` |
     | Rückgängig | `Undo` |
     | Senden | `Send` |
     | Zu einer anderen Seite (ohne eigenes Symbol) | `ArrowRight` |
     | Zurück, vorherige | `ChevronLeft` |
     | nächste | `ChevronRight` |
     | Einlagern | `BoxIn` |
     | Erfassen | `Clipboard` |
     | Als Text | `TextLines` |
     | KI, Planen lassen, Frag Smutje | `Sparkle` |
     | Abgleichen | `Sync` |
     | Einstellungen | `Gear` |
     | Filter | `Filter` |
     | Sortieren | `Sort` |
     | Herunterladen, Export | `Download` |
     | Hochladen, Import, Datei | `Upload` |
     | Link | `Link` |
     | Kopieren | `Copy` |
     | Abmelden | `Logout` |
     | Schlüssel | `Key` |
     | Uhrzeit, Essenszeiten | `Clock` |
     | Korb | `Basket` |
     | Einkauf | `Cart` |
     | Plan, Kalender | `Calendar` |
     | Kochen, Jetzt kochen | `Pan` |
     | Rezepte | `Book` |
     | Vorrat | `Jar` |
     | Lebensmittel | `Leaf` |
     | Produkte | `Tag` |
     | Läden | `Store` |
     | Auswertung | `Chart` |
     | Haushaltsartikel | `Spray` |
     | Tauschen, Umplanen | `Swap` |
     | Wertung | `Star` |
     | Liebling | `Heart` |
     | Erklärung | `Info` |
     | Person, Ich | `Person` |
     | Gewichte | `Sliders` |
     | Heute | `Today` |

  3. **Hinweis:** ein eigener Baustein statt `title`: die Aktion `use:tip={text}` (`src/ui/tip.ts`) und genau ein Element `role="tooltip"` (`TipLayer.svelte` in `Shell.svelte`).
     - Maus: nach 500 ms Ruhe über dem Knopf; er bleibt, solange der Zeiger auf dem Hinweis steht, und geht 150 ms nach dem Verlassen.
     - Tastatur: bei `:focus-visible` sofort, beim Verlassen weg; `Escape` schließt (WCAG 1.4.13).
     - Touch: langer Druck 500 ms zeigt ihn, der folgende Klick wird einmal verworfen; mehr als 10 px Bewegung bricht ab. Kein Kontextmenü und keine Textauswahl (`[data-tip]`, Pointer-Events mit `setPointerCapture`, Falle P23). Er geht nach 4 s, beim nächsten Tipp oder beim Rollen.
     - Elemente mit eigenem langem Druck (`data-hold`, gesetzt von `HoldButton`) bekommen den Hinweis nur über Maus und Tastatur.
     - Lage: über dem Knopf, sonst darunter, 16 px Abstand zum Bildschirmrand, höchstens 16rem breit. Farben `--tip-bg` und `--tip-text` (Text und Fläche getauscht), Kontrast mindestens 4,5:1 in beiden Modi.
     - Der Text steht immer als `aria-describedby` am Knopf, unabhängig vom Schalter.
  4. **Texte:** ein Satz, höchstens 90 Zeichen, beginnt mit einem Verb in der 3. Person, sagt, was passiert, und eine nicht offensichtliche Folge; keine Anrede, kein „Klicken“. Ablage in `de.ts` unter `tips.<bereich>.<knopf>`.
  5. **Schalter je Gerät:** „Ich“ › „Dieses Gerät“ › „Hinweise zu Knöpfen“, Vorgabe an, gespeichert in `DeviceMeta.tips` wie die Ansicht (ADR-044); er bleibt beim Abmelden. Aus heißt: kein sichtbarer Hinweis, `aria-describedby` bleibt.
  6. **Abstände:** Blöcke einer Seite trennt nur `.page` (`gap: 1rem`, Kinder ohne `margin-block`), Knöpfe einer Gruppe nur `.button-row` (8 px in Zeile und Spalte); kein `margin` am einzelnen Knopf. Überschrift und Zusatz stehen in `.page-head` untereinander (`.page-meta`), nie nebeneinander. Umbrechende Umschalter haben 8 px zwischen den Zeilen.
  7. **Vollständigkeit:** `src/ui/tip-coverage.test.ts` verlangt `use:tip` an jedem `<button>` und jedem `<a class="button …">`, `tip` an jedem `HoldButton` und `aria-label` an jedem `icon-button`; Ausnahmen nur in `TIP_TODO`, bis U9 sie leert. `tests/e2e/layout.ts` (`expectTidyLayout`) prüft Abstände mit Zahlen bei 320 und 390 px.
- **Verworfen:** `title` (am Telefon nie sichtbar, Text erscheint zweimal im Bildschirmleser). Ein Symbol-Paket (neue Abhängigkeit, anderer Stil). Den Schalter je Konto speichern („Ich“ speichert alles Gerätebezogene auf dem Gerät, und am Telefon will man Hinweise eher abschalten als am Rechner). Hinweise an Eingabefeldern (dort steht der Hinweis als Text darunter).
- **Folgen:**
  - Jeder neue Knopf braucht einen Hinweistext in `de.tips` und, wenn er nur ein Symbol zeigt, ein `aria-label`; sonst ist der Test rot.
  - Ein langer Druck auf Knöpfe und Links öffnet am iPhone kein Kontextmenü mehr („Link in neuem Tab“ fällt dort weg; am Rechner bleibt das Kontextmenü).
  - Der Haushaltsartikel-Punkt der Leiste zeigt `Spray` statt `Jar`.
  - U8 stellt Leiste, Abgleich, Heute, Wochenplan, Vorrat und Ich um; U9 die übrigen Seiten.
