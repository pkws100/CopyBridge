# CopyBridge

CopyBridge soll Texte zwischen zwei Browsern übertragen. Dieser Review-Stand implementiert die temporäre Reservierung zweier Geräte. Das authentifizierte Pairing und der Nachrichtentransport sind gesperrt. Der achtstellige Code ordnet den zweiten Browser der Sitzung zu. Wer ihn kennt, kann den freien Platz belegen.

## Lokal ausprobieren

Docker Engine und Compose v2 sind erforderlich.

```sh
cp .env.example .env
docker compose config --quiet
docker compose up -d --build --wait
```

Öffnen Sie http://localhost:8080 in zwei getrennten Browserprofilen. Wählen Sie im ersten „Neue Session“, geben Sie im zweiten den angezeigten Code ein und wählen Sie „Session beitreten“. Beide sehen die Reservierung. Beide können die Sitzung beenden. Die Serverfrist beträgt zehn Minuten ab Erstellung. Ein Neuladen verliert das Teilnehmer-Token.

```sh
docker compose down
```

## Architektur und Grenzen

Node.js 24 LTS führt Webserver und API in einem Prozess aus. Diese Abweichung vom bevorzugten PHP-Stack ermöglicht den lokalen Integrationstest mit der verfügbaren Node-Laufzeit und reduziert die Anzahl der Laufzeitkomponenten. Der Redis-Client und seine Abhängigkeiten sind im Lockfile fixiert. Node.js und @redis/client verwenden MIT, cluster-key-slot verwendet Apache-2.0. Redis 8 wird unter AGPLv3, RSALv2 oder SSPLv1 angeboten. Die Container-Image-Manifeste sind per Digest fixiert. [Node.js Releasezyklus](https://nodejs.org/en/about/previous-releases) · [Redis-Lizenzen](https://redis.io/legal/licenses/)

Die Anwendung nutzt kurzlebige Metadaten. Netzwerkadresse, Zeit und Größe bleiben für Betreiber beobachtbar. Wer den ausgelieferten Browsercode oder ein Endgerät kontrolliert, kann dessen Speicher lesen. Für die Reservierung sind weder Zwischenablagezugriff noch externe Browserdienste erforderlich.

[Auftrag](docs/CODEX_AUFTRAG_MVP.md) · [Sicherheitsanforderungen](docs/SECURITY_AND_PROTOCOL.md) · [Abnahme und Deployment](docs/ABNAHME_UND_DEPLOYMENT.md) · [Projektstatus](docs/PROJECT_STATUS.md)

CopyBridge ist der Arbeitsname. Lizenz-, Marken- und Domainentscheidungen bleiben beim Auftraggeber.
