# Sicherheit · Security

## Stand dieser Version

CopyBridge überträgt Text serverlesbar. HTTPS schützt die Übertragung bis zum Betreiber; dort liegt der Text im Klartext im Arbeitsspeicher und wird spätestens zehn Minuten nach Sitzungsstart gelöscht. Eine Ende-zu-Ende-Verschlüsselung ist in PR #1 ausgearbeitet und in dieser Version bewusst nicht aktiv. Diese Version hat noch kein unabhängiges Sicherheitsreview. Sende keine Passwörter, Schlüssel oder vertraulichen Daten.

Das Protokoll, das Bedrohungsmodell und die Abnahmekriterien stehen in `docs/SECURITY_AND_PROTOCOL.md`. Der jeweils geprüfte Stand steht in `docs/PROJECT_STATUS.md`.

## Schwachstellen melden

Bitte melde Schwachstellen nicht über öffentliche Issues. Nutze die private Meldung über GitHub: Reiter **Security** dieses Repositorys, dann **Report a vulnerability**. Alternativ erreichst du den Betreiber über die Kontaktangaben im [PoW24-Impressum](https://pow24.org/de/impressum/).

Hilfreich sind eine Beschreibung des Ablaufs, der betroffene Commit oder die aufgerufene Adresse und die beobachtete Auswirkung. Bitte keine fremden Sitzungen, fremden Daten oder Lasttests gegen den öffentlichen Dienst. Eine lokale Instanz mit `docker compose up --build -d --wait` eignet sich dafür besser.

Dies ist ein Freizeitprojekt ohne zugesicherte Reaktionszeit und ohne Bug-Bounty.

## Reporting a vulnerability

Please do not open a public issue for security problems. Use GitHub's private reporting: the **Security** tab of this repository, then **Report a vulnerability**. You can also reach the operator through the contact details in the [PoW24 imprint](https://pow24.org/en/legal-notice/).

Please include the steps, the affected commit or URL, and the observed impact. Do not touch other people's sessions or data, and do not run load tests against the public service — a local instance started with `docker compose up --build -d --wait` is the better target.

This is a spare-time project with no guaranteed response time and no bug bounty.
