# Smutje

Smutje is a self-hosted kitchen assistant for one household: collect recipes, keep track of the pantry with best-before dates and barcodes, plan the week, turn the plan into a shopping list, and get suggestions that fit what is at home, what expires soon and what is in season.

**The user interface and the documentation are in German.**

## Run it yourself

Smutje runs as a single container on your own server, NAS or Raspberry Pi (amd64 or arm64). All data stays in one folder on your machine; personal data is encrypted with a key only you hold.

Guide (German): [docs/SELBST-BETREIBEN.md](docs/SELBST-BETREIBEN.md) · User manual (German): [docs/HANDBUCH.md](docs/HANDBUCH.md)

## Development

Node 26 and pnpm: `pnpm install`, then `pnpm dev`. `pnpm verify` runs all checks. Architecture and decisions: [ARCHITECTURE.md](ARCHITECTURE.md), [docs/adr/](docs/adr/).

This repository holds released versions only, one commit per release.

## License

[AGPL-3.0-or-later](LICENSE). If you run a modified version for others, you must offer them its source code. Smutje links to its source at the bottom of the settings page (Einstellungen); set `repository.url` in `package.json` to your own repository.
