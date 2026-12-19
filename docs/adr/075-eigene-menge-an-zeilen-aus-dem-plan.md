# ADR-075 · Eigene Menge an Zeilen aus dem Plan

**Stand:** 19.12.2026 · **Status:** angenommen · **Schritt:** E22

- **Anlass:** (Nutzer, P61) Die Menge ließ sich nur an eigenen Zeilen ändern. Wer weniger oder mehr Zwiebeln kaufen will, als der Plan rechnet, konnte das nicht festhalten; „Mit Plan abgleichen“ hätte es ohnehin überschrieben (ADR-074, Fall „Offen: F gilt“).
- **Entscheidung:**
  - Die Menge jeder offenen Zeile (Status geplant oder nicht gekauft) lässt sich ändern, auch bei Zeilen aus Plan und Mindestvorrat. Gekaufte, verworfene und strittige Zeilen nicht.
  - Eine Zeile aus dem Plan behält dabei ihren **Schlüssel** und ihre Ereignisse, auch wenn die Einheit wechselt (Falle „Schlüssel einer Plan-Zeile mit eigener Menge“). Eine eigene Zeile bekommt wie in E17 den Schlüssel der neuen Einheit.
  - Neues Feld **`planAmount`** (`{ amount?, unit? }`, nur bei `manual: false`): was Plan oder Mindestvorrat für die Zeile rechnen. Ist es da, ist die Menge der Zeile eine eigene. Wird die Menge wieder gleich der Planmenge, verschwindet das Feld.
  - **Abgleich** (`reconcileLines`): Eine offene oder strittige Zeile mit `planAmount` behält ihre Menge; `planAmount` wird auf die neu gerechnete Planmenge gesetzt, die Packungen folgen der eigenen Menge (`packsOfFields`). Eine gekaufte Zeile, die wieder offen wird, beginnt mit der Planmenge. Ohne frische Zeile fällt sie wie jede Plan-Zeile weg.
  - `sameLine` lässt `planAmount` weg, damit der Abgleich eine eigene Menge nicht als „Geändert“ zählt.
  - Ändern nur mit Netz.
- **Verworfen:**
  - Die Menge als eigene Zeile neben der Plan-Zeile führen: zwei Zeilen für dasselbe Lebensmittel.
  - Den Schlüssel mit der Einheit wechseln lassen: Ereignisse und Häkchen gingen verloren, der Abgleich fände die Zeile nicht mehr.
  - Die eigene Menge im Abgleich immer überschreiben: der Wunsch ginge nach jedem Abgleich verloren.
- **Folgen:** Oberfläche in E23. Eine alte App im Cache liest einen Zettel mit `planAmount` erst nach „Jetzt laden“, wie bei `openedAt` (Falle P58). Eine eigene Zeile, die der Plan ebenfalls braucht, nimmt weiter die Planmenge (ADR-074).
