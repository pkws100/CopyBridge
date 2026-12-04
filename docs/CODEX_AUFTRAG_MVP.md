# Codex-Auftrag CB-001 — CopyBridge MVP

**Priorität:** P1 · **Status:** bereit zur Implementierung · **Ziel:** funktionsfähiger, getesteter Docker-MVP, zunächst für internen Pilotbetrieb.

## 1. Produktziel

Ein Nutzer möchte einen Text, eine URL oder eine App-Konfiguration von einem iPhone, Samsung, Pixel, PC oder Mac auf ein anderes Gerät übertragen, ohne E-Mail, Messenger, Installation oder Registrierung. Geräte dürfen in unterschiedlichen Netzen sein. Die Anwendung transportiert Text, nicht beliebige App-Einstellungen automatisch.

Leitmotiv: Eine Website. Zwei Geräte. Ein Code. Fertig. Sicherheit und eine kurze, verständliche Pairing-Bestätigung sind die einzige notwendige Ausnahme von maximaler Einfachheit.

## 2. User Journey

- Startseite mit zwei gleichwertigen Aktionen: **Neue Session** / **Session beitreten**. Mobil zuerst, große Touch-Ziele, keine Werbung.
- Gerät A erstellt eine Session. Anzeige: Beitrittscode (8 zufällige Crockford-Base32-Zeichen, gut lesbar, Bindestrich nur Darstellung), kopierbarer Einladungslink, lokal erzeugter QR-Code, Countdown 10:00. QR darf einen geheimen Fragmentanteil enthalten (siehe SECURITY_AND_PROTOCOL).
- Gerät B öffnet dieselbe Webanwendung und gibt den Code ein oder öffnet den QR-Einladungslink. Beide Geräte bestätigen das Pairing gemäß Sicherheitsprotokoll. Kein stiller Beitritt oder automatisches Ersetzen eines Geräts. Unbekannte oder nicht bestätigte Gegenstellen erhalten keine Nachrichten.
- Beide Geräte sehen nach bestätigter Verbindung ein Eingabefeld, optional eine bewusste Einfügeaktion, Senden und einen Empfangsbereich. Senden in beiden Richtungen, mehrere Nachrichten pro Session. Jede Nachricht mit Kopieren-Schaltfläche und verständlicher Rückmeldung. Zeilenumbrüche, Unicode, JSON/INI/XML, URLs und Quellcode unverändert als reiner Text.
- Kein automatischer Zugriff auf andere Apps. Clipboard API nur nach Nutzeraktion; auf Browsern mit verweigertem Zugriff manuelles Einfügen/Markieren anbieten. Keine automatische Zwischenablagesynchronisation.
- Zustände: initial, wartend, Pairing-Prüfung, verbunden, Übertragung ausstehend/erfolgreich, getrennt, beendet, abgelaufen, Fehler. Keine fiktive Bestätigung des Empfangs. Nach erfolgreicher API-Annahme klar zwischen gesendet und beim Empfänger bestätigt unterscheiden; echte Empfangsbestätigung nur falls implementiert.
- Session läuft absolut 600 Sekunden ab Erstellung, auch wenn sie aktiv ist; Countdown beruht auf Serverdeadline, keine Clientverlängerung. Beide Teilnehmer können vorzeitig beenden; Server löscht Sessiondaten. Tab-Neuladen/Browserabbruch kann neue Session erfordern; keine persistierten Sitzungsschlüssel.
- Deutsch und Englisch mit einfacher lokaler Sprachwahl. Keine externen Fonts, CDNs, Tracking oder Drittanbieter-QR-Dienste. Barrierearme Bedienung, Tastatur, Screenreader-Status, ausreichender Kontrast, Dark/Light-Modus nach Systemeinstellung.

## 3. Architektur / Docker

- Vanilla JavaScript (ES Modules), HTML/CSS, Web Crypto API. Kein SPA-Framework notwendig.
- PHP 8.4 als bevorzugter Ausgangspunkt; aktuell unterstützte Version bei Implementierung verifizieren, Abweichung begründen. Schlanke REST-API, PHP Redis-Erweiterung oder nachvollziehbar gewählte kleine Bibliothek. Kein PHP-Entwicklungsserver im produktiven Container.
- Docker Compose v2 mit zwei Diensten: app (Webserver und PHP, statisches Frontend und API aus gleicher Origin) und redis (nur privates internes Netz, keine Ports zum Host, keine Volumes für Daten, RDB/AOF aus). Webserver-Auswahl begründen; möglichst unprivilegiert betreiben, siehe Deployment.
- Keine SQL-Datenbank. Redis hält ausschließlich kurzlebige Session-Metadaten, öffentliche Schlüssel, opaque Ciphertext-Envelopes und begrenzte Abuse-Control-Zähler; keine Klartext-Nutzdaten. Atomare Zustandsübergänge und TTL-Prüfung mit Lua/Transaktionen. Keine Redis KEYS-Scans im Request.
- Polling zunächst ca. alle 1–2 Sekunden im Vordergrund; backoff bei Fehlern, beim Wiederaktivieren sofort prüfen, bei Ablauf beenden. Kein WebSocket/WebRTC-Zwang im MVP. Browser im Hintergrund kann pausieren.
- Installierbare PWA optional über Web App Manifest, lokale Icons, Service Worker nur für geprüfte statische Assets. Kein API-/Session-/URL-Cache, keine Offline-Sitzungen, keine Hintergrundsync. Ohne Installieren voll nutzbar.
- Keine externen Runtime-Dienste außer optionalem HTTPS-Reverse-Proxy. Kein Hosting- oder Payment-Zwang. Docker Compose muss lokal ohne proprietären Dienst funktionieren.

### Zielstruktur (anpassen, falls begründet)

    README.md
    AGENTS.md
    compose.yaml
    Dockerfile
    .dockerignore
    .gitignore
    .env.example
    public/
      index.html
      assets/
      manifest.webmanifest
      sw.js
    src/
      Http/
      Session/
      Redis/
      Security/
    docker/
      web/
      redis/
    tests/
      unit/
      integration/
      e2e/
    docs/
      CODEX_AUFTRAG_MVP.md
      SECURITY_AND_PROTOCOL.md
      ABNAHME_UND_DEPLOYMENT.md
      PROJECT_STATUS.md

Nur public/ und ausdrücklich definierte API-Routen ausliefern; keine .env, source, tests, docs oder .git über HTTP.

## 4. API-Vertrag (Vorschlag, genaue JSON-Schemata dokumentieren)

Alle Endpunkte unter /api/v1, JSON, TLS in produktionsnahen Umgebungen. Kein Session-Token in URL oder Cookie, sondern Authorization: Bearer für Teilnehmer. Keine Nutzdaten in Query-Strings. Statuscodes, Fehlerobjekte und Grenzen dokumentieren. Alle mutierenden Vorgänge POST/DELETE, nicht GET.

| Methode | Pfad | Zweck |
|---|---|---|
| POST | /sessions | Session erzeugen, öffentliche Initiator-Daten, ID, Token, Rendezvous-Code, expiry |
| POST | /sessions/join | Code und öffentliche Gast-Daten, atomar einen Pending-Peer reservieren |
| GET | /sessions/{id}/state | Teilnehmerstatus, Peer-Public-Key, Deadline, zulässige Protokolldaten |
| POST | /sessions/{id}/handshake | Rollenbezogene, kryptografisch gebundene Proofs / Bestätigung |
| POST | /sessions/{id}/messages | Verschlüsseltes Envelope mit Version, Richtung, Sequenz und authentifizierten Metadaten |
| GET | /sessions/{id}/messages?after=... | Nur für den Empfänger bestimmte Envelopes, Cursor begrenzt |
| DELETE | /sessions/{id} | Session mit allen zugehörigen Schlüsseln widerrufen/löschen |
| GET | /health/live | Liveness ohne Detailinfos |
| GET | /health/ready | Readiness inkl. Redis-Erreichbarkeit, keine Interna |

- Opaque Session-ID und separate, kryptografisch zufällige Teilnehmer-Tokens (mindestens 256 Bit). Server speichert nur Token-Hashes. Strikte Teilnehmer-/Rollenprüfung pro Request; keine öffentliche Sessionabfrage.
- Redis-Operationen für Code-Kollision, Join, Aktivierung, Senden, Limit und Löschen atomar. Sessionzustand mit unveränderlicher Deadline, jeder Kind-Key mit gleicher oder kürzerer Rest-TTL; niemals durch Polling verlängern. Redis-Serverzeit bzw. konsistente Serverzeit verwenden.
- Maximal zwei Teilnehmer; wenn falscher Pending-Peer beitritt, Session abbrechen und neu erstellen, keine Wiederverwendung desselben Pairing-Kontexts. Kein Race, das dritten Teilnehmer oder Rollentausch erlaubt.
- Einheitliche generische Join-Fehler, Schutz gegen Enumeration und Brute Force. HTTP 413/429/410/409/401 etc. sinnvoll und ohne sensible Details; Auth-Fehler dürfen Sessionexistenz nicht verraten.
- Statisches Frontend und API same-origin, kein Wildcard-CORS, nicht als JSONP oder iframe nutzbar.

## 5. Initiale Betriebsgrenzen (konfigurierbar, mit sicheren Obergrenzen)

- Lebensdauer: 600 s; nur Admin-Konfiguration beim Deployment, keine Verlängerung durch Client. MVP-Vorgabe 600 s.
- Text: 256 KiB UTF-8 pro Nachricht. Client prüft vor Verschlüsselung, Server begrenzt encoded Ciphertext und Requestgröße passend inklusive Overhead, Empfänger prüft entschlüsselte Länge.
- Max. 20 Nachrichten insgesamt pro Session, max. 8 MiB serverseitig gespeicherter Envelope-Daten pro Session, mit atomaren Limits. Keine unbegrenzte History, keine Dateianhänge/Base64-Datei-Funktion.
- Startwerte: max. 100 aktive Sessions pro Instanz, 10 Erstellungen je IP je Minute, 5 Join-Versuche je IP je Minute, zusätzlich globales Join-/Request-Limit und Code-bezogene Limits gegen verteilte Versuche; Polling gesondert ausreichend dimensionieren. Werte unter Last validieren und für VPS-Ressourcen anpassen. IPv6-Präfix-/NAT-Aspekte berücksichtigen, keine unbeschränkten Counter-Keys.
- Redis-Speicher und Container-Ressourcen begrenzen; bei Kapazitätsgrenzen sauber ablehnen, nicht laufende Sessions unkontrolliert verdrängen. Keine Persistenz. Keine Nutzdaten in Error Responses.

## 6. Umsetzung in sechs Schritten

1. Docker-Grundgerüst, Reverse-Proxy-Vertrag, Healthchecks, statische Startseite; lokal startbar.
2. Session-State-Machine, TTL, Rate Limits, Auth, Redis-Atomicity, API-Tests.
3. Browser-Krypto, QR und manuelles Pairing, beidseitige Schlüsselbestätigung, Anti-Replay; Security-Tests vor Textfreigabe. Bei ungelöster Protokollsicherheit stoppen/fail closed.
4. Responsiver End-to-End-Flow, Texttransfer, Clipboard-Fallback, Ablauf, Abbruch, DE/EN, PWA nur statische Assets.
5. Integrationstests, Browser-E2E, Missbrauchs- und Race-Tests, Prüfung der Container/Log-Konfiguration, CI.
6. README, echte VPS-Installationsanleitung, PROJECT_STATUS, Abnahmebericht mit konkret ausgeführten Tests und offenen Punkten. Keine Produktionsfreigabe ohne Prüfung.

## 7. Nicht im MVP

Dateien, Bilder, dauerhaft verbundene Geräte, Accounts, QR-Kamera innerhalb der Webapp (Systemkamera genügt), öffentliche Clipboard-URLs, Verlauf über Sessions hinweg, Native Apps, Synchronisation im Hintergrund, Multi-Device-Räume, Monetarisierung, Tracking, Admin-Dashboard. Web Share Target kann später nach Plattformprüfung kommen.

## 8. Ergebnis für den Auftraggeber

Implementierung im zugewiesenen Codex-Branch mit Dockerfile, Compose, .env.example, vollständigem Code, dokumentiertem API-Vertrag, reproduzierbaren Tests, CI und nachvollziehbarem Deployment. PR falls möglich. Verbindliche Details und Abnahmen in den zwei weiteren Spezifikationen. Keine reine Mock-Oberfläche und keine behauptete Sicherheit ohne Nachweis.
