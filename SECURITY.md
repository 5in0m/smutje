# Security Policy

## Supported Versions

Smutje is a small project maintained in spare time. Only the latest release
receives security fixes. Please update to it before reporting an issue.

| Version         | Supported          |
| --------------- | ------------------ |
| latest release  | :white_check_mark: |
| older releases  | :x:                |

## Reporting a Vulnerability

Please do **not** open a public issue for security problems. Report them
privately through GitHub: **Security → Report a vulnerability** in this
repository (https://github.com/5in0m/smutje/security/advisories/new).

Helpful details:

- the Smutje version (shown at the bottom of the settings page),
- how you run it (container image or built from source),
- steps to reproduce, and what an attacker could gain.

What to expect:

- **First answer** within two weeks, then an update at least every four weeks
  until the report is closed.
- **If accepted:** the fix ships in a new release. The advisory is published
  once that release is available, with credit to you if you wish.
- **If declined:** you get a short explanation why (for example, out of scope
  or not exploitable). You are then free to discuss it publicly.

### Scope

In scope: the Smutje server, the web interface, the API for shortcuts and
assistants, and the published container image.

Out of scope: your own server setup (reverse proxy, TLS, firewall) and
third-party services you connect (AI provider, calendars, Open Food Facts).
