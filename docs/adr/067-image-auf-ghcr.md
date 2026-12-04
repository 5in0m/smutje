# ADR-067 · Image auf ghcr.io mit Herkunftsbescheinigung

**Stand:** 04.12.2026 · **Status:** angenommen · **Schritt:** R2 · ergänzt ADR-034, ADR-066

- **Anlass:** (Nutzer, P45) ADR-034 ließ andere Haushalte Smutje aus dem Quellcode bauen und versprach ein fertiges Image, sobald das Repository öffentlich ist. Mit ADR-066 gibt es das öffentliche Repository mit einem Tag je Version. Ein Raspberry Pi braucht dafür ein Image für `arm64`, die meisten Server eins für `amd64`.
- **Entscheidung:**
  - (Nutzer) **ghcr.io**, die Registry von GitHub: Das Repository liegt dort schon, ein weiteres Konto braucht es nicht. Name `ghcr.io/<besitzer>/<repository>`; im Workflow kommt er aus `github.repository` und steht nicht ausgeschrieben.
  - (Nutzer) **Beim Tag `v*`** baut der Workflow `.github/workflows/image.yml` aus `deploy/Dockerfile.selbst` und vergibt zwei Tags: die Version (`0.1.0`) und `latest`. `workflow_dispatch` holt einen Tag nach, der gepusht wurde, solange das Repository noch privat war.
  - **Beide Architekturen in einem Job** mit QEMU und Buildx; Buildx legt das Manifest für beide selbst an.
  - (Nutzer) **Herkunftsbescheinigung keyless** mit `actions/attest-build-provenance` (GitHub Attestations, Sigstore): kein eigener Schlüssel. Prüfen mit `gh attestation verify oci://ghcr.io/<besitzer>/smutje:<version> --owner <besitzer>`. `create-storage-record: false`, denn Storage-Records gibt es nur für Repositorys einer Organisation; dafür entfällt das Recht `artifact-metadata: write`.
  - **Actions nach Commit-Kennung gepinnt** (40 Zeichen, Version als Kommentar), jeweils die neueste Version mit mindestens 14 Tagen Reife. Rechte oben `{}`, im Job nur `contents: read`, `packages: write`, `id-token: write`, `attestations: write`; `actions/checkout` ohne gespeicherte Zugangsdaten.
  - (Nutzer) **Bau nur im öffentlichen Repository:** Die Bedingung `!github.event.repository.private` hält die Werkstatt und jede private Kopie davon ab; ein Lauf ohne Tag baut auch nicht.
  - **Compose mit `image:` und `build:`:** `deploy/compose.selbst.yml` nennt `ghcr.io/5in0m/smutje:latest`. `dc pull && dc up -d` holt und startet das Image; `dc up -d --build` baut wie bisher und gibt dem Ergebnis denselben Namen. Fehlt das Image lokal, holt Compose es zuerst und baut nur, wenn die Registry keins hat.
  - Shell-Test `deploy/selbst.test.sh` prüft `image:` und `build:` in Compose sowie im Workflow die Pinnung, beide Plattformen, den Dockerfile und die Bedingung.
- **Verworfen:**
  - **Docker Hub:** eigenes Konto und Grenzen für Abrufe ohne Anmeldung.
  - **Signatur mit eigenem Schlüssel** (etwa cosign mit Schlüsselpaar): Der Schlüssel müsste verwahrt und gewechselt werden.
  - **Läufer je Architektur** (`ubuntu-24.04-arm`): schneller, aber zwei Jobs und ein Manifest, das ein dritter Job zusammenfügt. Nur, falls QEMU zu langsam wird.
  - **Update-Hinweis in der App:** Die App müsste ghcr.io oder GitHub abfragen, ein neues Netzziel (ARCHITECTURE §11).
  - **Actions nach Tag** (`@v4`): Ein Tag lässt sich verschieben; eine Kennung nicht.
- **Folgen:** Das Paket auf ghcr.io ist nach dem ersten Lauf privat und muss einmal von Hand auf öffentlich gestellt werden. Der Bau für `arm64` unter QEMU dauert bei GitHub deutlich länger als der für `amd64`. Neue Versionen der Actions werden von Hand gepinnt (Kennung und Kommentar ändern). Wer Smutje verändert und selbst veröffentlicht, ändert den Namen in `deploy/compose.selbst.yml`; der Workflow nimmt den eigenen Repository-Namen von selbst. Der eigene Deploy (ADR-015) bleibt unberührt.
