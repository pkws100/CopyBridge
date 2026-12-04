# CopyBridge — Projektstatus

Stand: 2026-12-04
Auftrag: CB-001
Phase: Spezifikation / bereit zur Implementierung

## Erledigt

- Projektziel, MVP-Grenzen, Docker-Architektur, API-Entwurf.
- Sicherheitsanforderungen, Pairing- und Verschlüsselungsvorgaben.
- Deployment- und Abnahmematrix.
- Einstiegspunkt für Codex in AGENTS.md.

## Offen

- Implementierung sämtlicher Laufzeitkomponenten (Dockerfile, compose.yaml, PHP, Redis, Browser, PWA).
- Detaillierte Wire-Spezifikation und Bedrohungsmodell mit Review.
- Automatisierte Tests, CI, Container-Build und lokaler Pilot.
- Reale iOS-/Android-Tests, HTTPS/Reverse-Proxy-Tests, Lasttest.
- Unabhängige Sicherheitsprüfung, Datenschutz-/Betriebsprüfung vor öffentlicher Freigabe.
- Lizenzentscheidung, Namens-/Markenprüfung und Domainwahl.

## Abnahme

Alle Prüfungen CB-A01 bis CB-A23: **NOT RUN** (noch keine Implementierung vorhanden).

Codex aktualisiert diese Datei nach jedem Meilenstein mit Commit/Datum, Ergebnis pro Test-ID (PASS/FAIL/NOT RUN), Testumgebung/Befehl, konkretem Beleg und Rest-Risiken. Keine Produktionsreife behaupten. Keine echte vertrauliche Nutzlast bis zur überprüften Sicherheitsfreigabe.

## Nächster Schritt

docs/CODEX_AUFTRAG_MVP.md umsetzen. Zunächst Architektur/Threat Model und Docker-Grundgerüst, anschließend API/Redis und abgesicherter Pairing-Flow. Erst danach Texttransfer, UI, Tests und Deployment-Anleitung.
