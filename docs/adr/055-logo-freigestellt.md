# ADR-055: Logo freigestellt

Status: angenommen (U23). Ersetzt die betreffenden Sätze von ADR-021; ADR-021 bleibt unverändert.

- **Vorlage:** Die Vorlage ist jetzt `assets/logo/smutje-logo.png`, ein runder Ausschnitt mit durchsichtigen Ecken (RGBA). Sie entsteht einmalig von Hand mit `scripts/cut-logo.ts` aus einem JPG (Kreis auf schwarzem Grund); der Radius ist um 2 px verkleinert, damit kein schwarzer Saum bleibt.
- **Symbole:** Alle Dateien unter `public/icons/` zeigen das Logo auf 90 % der Fläche (maskable: 80 %) auf `#F5F7F2`. iOS und Android füllen durchsichtige Ecken sonst schwarz.
- **Oberfläche:** `public/logo-320.png` hat durchsichtige Ecken (Alpha). Der Innenrand `LOGO_INSET` und der cremefarbene Behelfsring (P33) entfallen.
- **Hintergrundfarbe:** ADR-021 nennt `#F7F5F0`, der Generator nutzt `#F5F7F2`. Maßgeblich ist `#F5F7F2`, wie im Manifest.
