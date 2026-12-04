# CopyBridge

Der Review-Stand ermöglicht das Erstellen und Beenden einer zehnminütigen Testsitzung. Beitritt, QR-Einladung und Texttransport sind gesperrt. Die geprüften Kandidaten und die Ergebnisse der Browser-Testvektoren stehen im [Protokollentscheid](docs/QR_PROTOKOLLPRUEFUNG.md).

## Lokal ausprobieren

Docker Engine und Compose v2 sind erforderlich.

```sh
cp .env.example .env
docker compose config --quiet
docker compose up -d --build --wait
```

Öffnen Sie http://localhost:8080 und wählen Sie „Neue Session“. Der Countdown folgt der Serverfrist. „Session beenden“ widerruft Ihr Token. Ein zweites Browserprofil kann der Sitzung auch mit einem gültigen Rendezvous-Code nicht beitreten.

```sh
docker compose down
```

## Architektur und Grenzen

Node.js 24 LTS führt Webserver und API in einem Prozess aus. Diese Abweichung vom bevorzugten PHP-Stack ermöglicht den lokalen Integrationstest mit der verfügbaren Node-Laufzeit und reduziert die Anzahl der Laufzeitkomponenten. Der Redis-Client und seine Abhängigkeiten sind im Lockfile fixiert. Node.js und @redis/client verwenden MIT, cluster-key-slot verwendet Apache-2.0. Redis 8 wird unter AGPLv3, RSALv2 oder SSPLv1 angeboten. Die Container-Image-Manifeste sind per Digest fixiert. [Node.js Releasezyklus](https://nodejs.org/en/about/previous-releases) · [Redis-Lizenzen](https://redis.io/legal/licenses/)

Die Anwendung nutzt kurzlebige Metadaten. Netzwerkadresse, Zeit und Größe bleiben für Betreiber beobachtbar. Wer den ausgelieferten Browsercode oder ein Endgerät kontrolliert, kann dessen Speicher lesen. Für die Reservierung sind weder Zwischenablagezugriff noch externe Browserdienste erforderlich.

[Auftrag](docs/CODEX_AUFTRAG_MVP.md) · [Sicherheitsanforderungen](docs/SECURITY_AND_PROTOCOL.md) · [Abnahme und Deployment](docs/ABNAHME_UND_DEPLOYMENT.md) · [Projektstatus](docs/PROJECT_STATUS.md)

CopyBridge ist der Arbeitsname. Lizenz-, Marken- und Domainentscheidungen bleiben beim Auftraggeber.
