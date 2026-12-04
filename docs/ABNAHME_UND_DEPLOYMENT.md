# Abnahme und Betrieb des Review-Stands

## Vertrag für die Gerätezuordnung

Alle Routen unter /api/v1/sessions verwenden JSON. Schreibzugriffe erfordern den exakten konfigurierten Origin. Bei Erstellung und Beitritt gilt Content-Type application/json und ein Limit von 256 Bytes. Sitzungsgebundene Routen verlangen Authorization: Bearer mit dem eigenen Teilnehmer-Token.

| Methode und relativer Pfad | Eingabe | Erfolg |
|---|---|---|
| POST /api/v1/sessions | {} | 201 mit id, token, deadline, code |
| POST /api/v1/sessions/join | {"code":"ABCDEFGH"} | 200 mit id, token, deadline |
| GET /api/v1/sessions/{id}/state | Bearer | 200 mit state und deadline |
| DELETE /api/v1/sessions/{id} | Bearer | 200 mit {} |
| POST /api/v1/sessions/{id}/handshake | Bearer | gesperrt |
| GET oder POST /api/v1/sessions/{id}/messages | Bearer | gesperrt |

Die Deadline ist Unixzeit in Sekunden. WAITING bedeutet freier Gastplatz, PENDING bedeutet reserviert. Die Instanz erzeugt IDs aus 16 und Tokens aus 32 Zufallsbytes. Ein Lua-Skript setzt die absoluten Fristen und reserviert genau einen Gast. Redis speichert Token-Hashes. Der serverinterne Code-Index läuft mit der Sitzung ab. Nach Ende oder Ablauf erhalten beide Tokens 401. Generische Fehler verwenden {"error":"request_failed"}. 400/415 betreffen Format und Medientyp, 403 die Origin- oder Funktionssperre, 409 einen gescheiterten Beitritt, 413 die Eingabegröße, 429 das Anfragelimit, 503 die Kapazität oder Erreichbarkeit. GET /health/live prüft den Prozess, GET /health/ready zusätzlich Redis.

## Lokale Abnahme

Nach dem Start laut README in einer frischen Testinstanz:

```sh
python -m venv .venv
.venv/bin/pip install playwright==1.56.0
.venv/bin/playwright install chromium
.venv/bin/python tests/reservation.py
.venv/bin/python tests/access.py
.venv/bin/python tests/expiry.py
```

Der erste Test prüft zwei getrennte Chromium-Kontexte, den freien Gastplatz, Ablehnung eines weiteren Gasts, ungültiges Token, gesperrte Nachrichten beider Teilnehmer sowie Beenden am Gast und Widerruf. Der Zugriffstest prüft zwei zeitgleiche Beitritte, Tokens einer anderen gültigen Sitzung, Widerruf durch den Ersteller und den Code nach Widerruf. Der Ablauftest wartet bei laufendem Polling die echte Frist ab. CHROMIUM kann auf eine vorhandene ausführbare Chromium-Datei zeigen.

Für die funktionale MVP-Abnahme müssen beide Geräte nach authentifiziertem Pairing synthetische Unicode-Texte einschließlich Zeilenumbrüchen und Code unverändert in beide Richtungen empfangen. Hinzu kommen Tests für Manipulation, Replay, Rollenbindung, gleichzeitige Beitritte, Größen- und Kapazitätsgrenzen, Safari/iOS, Android, Desktop, getrennte Netze sowie Clipboard-Verweigerung. Eine unabhängige Sicherheitsprüfung ist Voraussetzung für öffentlichen Betrieb.

## Späterer VPS-Betrieb

Für den internen Review lokal starten. Für einen später freigegebenen Stand mit bestehendem TLS-Reverse-Proxy dieselben Compose-Dateien und eine .env mit PUBLIC_ORIGIN=https://<eigener-host> verwenden. Der Host-Proxy terminiert TLS und leitet ausschließlich an 127.0.0.1:8080 weiter. Redis verbleibt im internen Netz. Bei einem Container-Proxy muss der Betreiber dessen Verbindung zur App ausdrücklich konfigurieren. Die lokale Loopback-Adresse eines anderen Containers erreicht die App nicht.

Proxy-Access-Logs, Body-Tracing und Header-Aufzeichnungen für diesen Host deaktivieren. Webserver-Fehlerseiten dürfen weder Token noch URL wiedergeben. TLS und HSTS am Proxy prüfen. Der Relay ignoriert Forwarded-Header, daher teilen sich Geräte hinter dem Proxy dessen IP-Limit. Die Konfiguration vor einem Mehrnutzerpilot unter Last abnehmen. Swap, Core Dumps und Backups auf dem Host so konfigurieren, dass flüchtige Sitzungsdaten nicht persistiert werden. Die Anwendung garantiert keine physische RAM-Löschung.

Vor einer Freigabe Laufzeit, Container-Limits, Image-Digests, Datenvolumes, Logging und HTTPS auf der konkreten Zielinstallation prüfen. Ein Neustart von Redis verwirft laufende Sitzungen. Zum Stoppen docker compose down ausführen.
