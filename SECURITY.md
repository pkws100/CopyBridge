# Sicherheit · Security

## Stand dieser Version

Auf copybridge.org sind beide Textmodi verfügbar. Beim Beitritt per Einmalcode schützt HTTPS den Transport. Im Schnellmodus kann der Server die Inhalte lesen. Der geschützte Start-QR und sein Einladungslink verbinden zwei Geräte mit Ende-zu-Ende-Verschlüsselung. Ein Betreiber, der das ausgelieferte JavaScript austauschen kann, kann auch im geschützten Modus Klartext und Schlüssel abgreifen. [CopyBridge](https://copybridge.org/)

Sitzungsdaten sind spätestens zehn Minuten nach dem Start nicht mehr abrufbar. Ein beteiligtes Gerät kann sie vorher für alle löschen. Der Dateikanal ist auf dem öffentlichen Dienst für einen Pilottest mit Beispieldateien aktiv. Die unabhängige Sicherheitsprüfung steht aus. Verwende Beispieldaten ohne Passwörter, private Schlüssel oder vertrauliche Inhalte.

Die aktuelle Umsetzung des geschützten Modus und des Dateikanals ist in den Protokollprofilen beschrieben. Die Anforderungen und der geprüfte Stand stehen in den zugehörigen Projektdokumenten. [QR-Profil](docs/PROTECTED_PROFILE.md) · [Dateiprofil](docs/FILE_TRANSFER.md) · [Anforderungen und Bedrohungsmodell](docs/SECURITY_AND_PROTOCOL.md) · [Projektstatus](docs/PROJECT_STATUS.md)

## Schwachstellen melden

Bitte melde Schwachstellen nicht über öffentliche Issues. Nutze die private Meldung über GitHub: Reiter **Security** dieses Repositorys, dann **Report a vulnerability**. Alternativ erreichst du den Betreiber über die Kontaktangaben im [PoW24-Impressum](https://pow24.org/de/impressum/).

Hilfreich sind eine Beschreibung des Ablaufs, der betroffene Commit oder die aufgerufene Adresse und die beobachtete Auswirkung. Bitte keine fremden Sitzungen, fremden Daten oder Lasttests gegen den öffentlichen Dienst. Eine lokale Instanz mit `docker compose up --build -d --wait` eignet sich dafür besser.

Dies ist ein Freizeitprojekt ohne zugesicherte Reaktionszeit und ohne Bug-Bounty.

## Current status

Both text modes are available at copybridge.org. When participants join with a one-time code, HTTPS protects data in transit. In quick mode, the server can read the content. The protected QR code and its invitation link connect two devices with end-to-end encryption. An operator who can replace the delivered JavaScript can capture plaintext and keys even in protected mode. [CopyBridge](https://copybridge.org/)

Session data becomes inaccessible no later than ten minutes after the session starts. Any participant can delete it earlier for everyone. File transfer is enabled on the public service for a pilot with sample files. Independent security review is pending. Use sample data without passwords, private keys or confidential information.

The protocol profiles describe how protected pairing and file transfer work. The project documents cover the requirements and current verification status. [Protected QR profile](docs/PROTECTED_PROFILE.md) · [File transfer profile](docs/FILE_TRANSFER.md) · [Requirements and threat model](docs/SECURITY_AND_PROTOCOL.md) · [Project status](docs/PROJECT_STATUS.md)

## Reporting a vulnerability

Please do not open a public issue for security problems. Use GitHub's private reporting: the **Security** tab of this repository, then **Report a vulnerability**. You can also reach the operator through the contact details in the [PoW24 imprint](https://pow24.org/en/legal-notice/).

Please include the steps, the affected commit or URL, and the observed impact. Do not touch other people's sessions or data, and do not run load tests against the public service — a local instance started with `docker compose up --build -d --wait` is the better target.

This is a spare-time project with no guaranteed response time and no bug bounty.
