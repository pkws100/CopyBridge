# CopyBridge

**Copy anywhere. Paste everywhere.**

Temporäre, bidirektionale Textübertragung zwischen iPhone, Android, PC und Mac – direkt im Browser, ohne Benutzerkonto, ohne Installation und unabhängig vom gemeinsamen WLAN.

## Projektstatus

Konzept / initialer Entwicklungsauftrag. Noch keine lauffähige Anwendung, kein produktiver Dienst und kein abgeschlossenes Sicherheitsaudit.

## Start für Codex

1. [AGENTS.md](AGENTS.md) lesen.
2. [docs/CODEX_AUFTRAG_MVP.md](docs/CODEX_AUFTRAG_MVP.md) vollständig lesen.
3. [docs/SECURITY_AND_PROTOCOL.md](docs/SECURITY_AND_PROTOCOL.md) als verbindliche Sicherheitsanforderungen lesen.
4. [docs/ABNAHME_UND_DEPLOYMENT.md](docs/ABNAHME_UND_DEPLOYMENT.md) beachten.
5. MVP implementieren, Tests ausführen, Ergebnisse und offene Punkte im Projektstatus dokumentieren.

Der Auftrag ist die Spezifikation, nicht eine bereits vorhandene Implementierung. Sicherheitsanforderungen haben Vorrang gegenüber Komfort und Zeitersparnis.

## Geplanter MVP

- Neue Session erstellen oder per kurzem Code / QR-Link beitreten.
- Zwei Geräte, in beiden Richtungen Text senden, empfangen und kopieren.
- Absolute Sessionlaufzeit von zehn Minuten ab Erstellung, vorzeitiges Beenden möglich.
- Browserseitige Verschlüsselung, authentifizierte Verbindung, kein Klartext auf dem Relay.
- Responsive Oberfläche auf Deutsch und Englisch, installierbare PWA als Option.
- Docker Compose: Web/API (PHP 8.4 oder eine begründet gewählte unterstützte PHP-Version) und privater Redis-Speicher ohne Persistenz.
- Kein MySQL, keine Benutzerkonten, keine Tracker, keine Dateien im MVP.

## Zielinstallation (nach Umsetzung)

```bash
git clone https://github.com/pkws100/CopyBridge.git
cd CopyBridge
cp .env.example .env
docker compose up -d --build
```

Die Befehle sind Zielvorgaben für die Implementierung; sie sind erst nach Fertigstellung der Docker-Dateien ausführbar. Öffentlich nur mit HTTPS und nach bestandenen Freigabeprüfungen betreiben. Ein vorhandener Reverse Proxy (z. B. Nginx Proxy Manager) soll nutzbar sein.

## Lizenz und Projektname

CopyBridge ist der Arbeitsname. Keine Lizenzentscheidung, Markenprüfung oder Domainregistrierung erfolgt. Bis zur Entscheidung keine eigene Open-Source-Lizenz hinzufügen und keine Nutzungsrechte behaupten. Abhängigkeiten und deren Lizenzen dokumentieren.
