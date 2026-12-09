# CopyBridge — Abnahme und Docker-Deployment

## Betrieb des aktuellen Dienstes

Der öffentliche Pilottest auf CopyBridge.org verarbeitet Text und Dateien. Der Schnellmodus per Tippcode verbindet bis zu vier Geräte und der Relay kann Inhalte lesen. Der geschützte Modus per Start-QR oder Einladungslink verbindet zwei Geräte und verschlüsselt Inhalte und Dateinamen Ende zu Ende. Beide Modi behalten die feste Zehn-Minuten-Frist. Verwende im Pilottest Beispieldaten. [Projektstatus](PROJECT_STATUS.md) · [Geschütztes Protokollprofil](PROTECTED_PROFILE.md) · [Dateiprofil](FILE_TRANSFER.md)

Für den lokalen Start gilt Docker Compose ab Version 2.24.4.

```bash
docker compose config --quiet
docker compose up --build -d --wait
docker compose ps
curl --fail http://localhost:8080/health/ready
```

Die Standardkonfiguration bindet die App nur an Loopback. Redis erhält keinen veröffentlichten Port. Für Dateien setzt du beim Start `COPYBRIDGE_FILES=1`. Für die Reproduktion der Datei-Abnahme mit TLS und ohne veröffentlichte App- oder Redis-Ports verwende den isolierten Compose-Aufbau. [Dateiprofil](FILE_TRANSFER.md)

### GitHub und VPS

- Prüfe Änderungen in einem Pull Request mit **HTTPS MVP acceptance**, **Protected QR acceptance** und **File transfer acceptance**. Übernimm nach dem Review den geprüften PR-Kopf per Fast-Forward nach `main`. Das VPS-Deployment prüft `main` im 45-Sekunden-Takt und baut das App-Image aus dem übernommenen Commit.
- Der VPS aktiviert das Image und prüft die Betriebsbereitschaft. Schlägt die Aktivierung fehl, versucht das Deployment, das vorherige Image wieder zu starten. Gleiche nach einem Rollout den Commit auf `main` mit dem laufenden Image und der öffentlichen Readiness ab. Ein reiner App-Wechsel erhält aktive Redis-Sitzungen. Ein Redis-Neustart beendet sie. [Öffentliche Readiness](https://copybridge.org/health/ready)
- Die App liest den exakten öffentlichen HTTPS-Ursprung aus `PUBLIC_ORIGIN`. Bei Einsatz von `compose.proxy.yaml` setzt du `HTTPS_ORIGIN`. Die Compose-Ergänzung übergibt den Wert als `PUBLIC_ORIGIN` an den Container. Der Proxy leitet diesen Host an die App weiter. Daraus erzeugt die App kanonische URLs, absolute Sprach- und Vorschaulinks sowie die Sitemap. HTTPS-Aliase erhalten eigene gültige Zertifikate und leiten den ursprünglichen Pfad und die Query dauerhaft an den Hauptursprung weiter. Die interne Bereitschaftsprobe und `MONITOR_ORIGIN` verwenden den Hauptursprung. Bei einem Wechsel des Browser-Ursprungs bleiben alte Tab-Sitzungsdaten an ihren ursprünglichen Ursprung gebunden.

### Aktuelle Geräteabnahme

- Prüfe das Neuladen einer wartenden und einer verbundenen Schnellmodus-Sitzung im selben Tab. Nach der Wiederaufnahme gelten die ursprüngliche Ablaufzeit und der zuletzt empfangene Text. Senden und Empfangen müssen wieder möglich sein. Der Tab-Eintrag enthält ausschließlich Kennung, Teilnehmertoken und Ablaufzeit. Prüfe den regulären Ablauf, das Entfernen lokaler Sitzungsdaten und den verworfenen Entwurf. Im geschützten Modus beendet Neuladen die lokale Verbindung und zeigt einen Hinweis an.
- Wechsle in der installierten Android-Web-App nach dem Kopieren eines empfangenen Texts zu einer anderen App, füge ihn dort ein und kehre zurück. Prüfe in beiden Modi denselben empfangenen Text, dieselbe Frist und den erneuten Transfer in beide Richtungen. Die Browserabnahme führt einen Wechsel mit im Speicher gehaltener Seite und eine unterbrochene Statusabfrage im geschützten Modus nach. Prüfe auf dem Gerät auch den Ablauf während eines App-Wechsels und einen erzwungenen Neustart.
- Prüfe auf einer frischen Seite in beiden Sprachen **Sitzung starten**, **Beitreten** und **QR-Code scannen**. Bis zur Zustimmung bleiben Sitzungsanfragen und Kamerazugriff aus. **Akzeptieren und weiter** führt die gewählte Aktion direkt aus. Beim Beitritt mit leerem oder ungültigem Code bleibt die Eingabeprüfung aktiv. **Abbrechen** und Escape verwerfen die Aktion und geben den Fokus an die Schaltfläche oder das Codefeld zurück. Prüfe auch, dass die Zustimmung für die geöffnete Seite gilt. Ein direkt geöffneter Einladungslink führt nach Bestätigung im Hinweis auf der Startseite automatisch zum Beitritt.
- Scanne den geschützten Start-QR über **QR-Code scannen** in der geöffneten oder installierten Web-App. Prüfe, dass sie in derselben Ansicht beitritt und die Kamera beim erfolgreichen Scan oder beim Schließen stoppt. Prüfe auch die manuelle Codeeingabe bei verweigerter Kamerafreigabe.
- Löse einen fehlgeschlagenen geschützten QR-Beitritt in einem heruntergescrollten Fenster aus. Prüfe auf Mobilgerät und Desktop, dass die Meldung ohne Scrollen zu sehen ist. Verstelle anschließend die Uhr auf einem Gerät und prüfe dort den konkreten Hinweis auf automatische Datums- und Uhrzeiteinstellungen. Der Hinweis darf allein keinen Beitritt abbrechen.
- Teste auf einem physischen Mobilgerät, ob die Kamera bei ausstehender Zustimmung direkt aus dem Bestätigungsklick startet. Prüfe Beschriftung, Tasten und Fokus des Zustimmungsdialogs im Hoch- und Querformat.
- Prüfe Abbrechen und Bestätigen der Löschaktion von einem teilnehmenden Gerät. Nach Bestätigung müssen Datensatz, Kapazitätsindex und verbleibende Einmalcode-Zuordnungen in Redis entfernt sein. Andere Teilnehmer müssen beim nächsten Kontakt das Sitzungsende anzeigen und ihre lokale Anzeige leeren. Ein abgelehnter oder unterbrochener Löschversuch darf keinen Erfolg anzeigen.
- Prüfe in Hell und Dunkel die roten Schaltflächen für das Beenden und Bestätigen und den anfänglichen Dialogfokus auf **Abbrechen**. Teste Senden und Kopieren nach einer Statusmeldung auf einem schmalen Handy, im kurzen Querformat, auf Tablet und Desktop. Prüfe bei gemeldeten Foldable-Segmenten Buch- und Tischmodus sowie die freie Bedienbarkeit neben dem Scharnier.

- Teile ein Beispiel-PDF über **Teilen → CopyBridge** einmal mit bereits verbundener Android-Web-App und einmal vor dem Verbindungsaufbau. Prüfe beim ersten Ablauf dieselbe Sitzung und Frist nach der Rückkehr. Beim zweiten Ablauf muss die Datei beim Start oder Beitritt als Entwurf erhalten bleiben. Prüfe auch das Verhalten eines zweiten CopyBridge-Fensters und eines vorhandenen Dateientwurfs. Die Übertragung beginnt erst mit **Datei senden**.
- Sende ein PNG oder JPEG von Windows an ein iPhone. Wähle **Bild öffnen**, schließe die Vorschau und sende in derselben Sitzung zurück. Prüfe die ursprüngliche Frist, den Textentwurf und das Schließen der Vorschau, wenn das Gegengerät die Sitzung für alle beendet.

Der öffentliche Pilottest verwendet den freigeschalteten Dateikanal. Bei eigenen Installationen ist er standardmäßig deaktiviert. Prüfe bei Aktivierung den tatsächlichen Proxy-Block für den Dateikanal und den separaten Rückfallpfad `/share-target/`. Der Projektstatus enthält den bestätigten Samsung-Gerätetest und die Ergebnisse der automatisierten Browserprofile. Das unabhängige Sicherheitsreview steht aus. [Dateiprofil](FILE_TRANSFER.md) · [Projektstatus](PROJECT_STATUS.md)

## Historische Abnahmespezifikation für CB-001

Die folgenden Abschnitte halten die ursprünglichen Ziele und Prüfanforderungen fest. Die aktuelle Betriebsanleitung steht oben. Das veröffentlichte QR-Profil und die Auslegung der Nutzerfreigabe sind in CB-002 dokumentiert. [CB-002](CODEX_AUFTRAG_E2EE.md) · [QR-Profil](PROTECTED_PROFILE.md)

### 1. Ziel: Installation ohne manuelle PHP-/Redis-Einrichtung

Der ursprüngliche Auftrag fordert Containerkonfigurationen und eine praktisch geprüfte Docker-Anleitung. Ein vorhandener VPS mit Docker wird vorausgesetzt. Für die heute gültigen Compose-Befehle und die Bereitschaftsprobe gilt der Abschnitt zum aktuellen Dienst.

Der lokale Healthcheck muss ohne Nutzdaten funktionieren. Die endgültigen Dienstnamen, Ports und Konfigurationsvariablen müssen der realen Implementierung entsprechen. Keine geheimen Beispielwerte als echte Defaults. Konfiguration mindestens für Host-Bind-Adresse/Port, erlaubte Origin, Proxy-Vertrauensgrenze, Rate Limits, Sessionkapazität, max. Request-/Nachrichtengröße, Redis-Speicher und Container-Ressourcen. Keine Session-Inhalte in Umgebungsvariablen.

### 2. Docker und VPS

- app und redis in Compose; ausschließlich app erreichbar, Redis in privatem Netz ohne veröffentlichte Ports; keine Docker-Socket-Mounts, kein privileged, keine Host-Netzwerkpflicht.
- Standard-Hostport 127.0.0.1:8080 (oder begründeter, dokumentierter alternativer Port). HTTPS über vorhandenen Reverse Proxy. Für Nginx Proxy Manager in Docker optional eine bewusst konfigurierte gemeinsame externe Proxy-Netzwerkverbindung ausschließlich für app, ohne Redis; NPM erreicht app über Container-/Netzwerk-DNS. NPM in einem Container erreicht den Host-Loopback nicht über sein eigenes localhost. Separate getestete Anleitung für Host-Proxy und Docker-Proxy geben; keine öffentliche unverschlüsselte Portfreigabe als Workaround.
- Öffentliches HTTPS mit korrektem Zertifikat, HTTP-Weiterleitung, Proxy-Origin-/Host-Prüfung, Forwarded-Header nur von vertrauenswürdigem Proxy, passende Body-/Timeout-/Request-Limits, keine Protokollierung sensibler URLs oder Header. Reverse-Proxy-Access-Logs explizit berücksichtigen.
- Base-Images und Abhängigkeiten auf unterstützte Versionen pinnen, Lockfiles wo anwendbar, keine unkontrollierten latest-Tags. Nicht als root ausführen, soweit praktisch; minimaler Dateisystemzugriff, read-only plus tmpfs für erforderliche Pfade, no-new-privileges, unnötige Linux-Capabilities entfernen, keine Secrets ins Image. Ausnahmen nachvollziehbar begründen und dokumentieren.
- Redis AOF deaktiviert (appendonly no), automatische RDB-Saves deaktiviert (save ""), kein persistentes Datenvolume; persistente Standard-Image-Volumes/Verzeichnisse explizit ausschließen, geeignete tmpfs-Mounts verwenden. Kein SAVE/BGSAVE durch App-Account, Redis-ACLs und Zugriff auf administrative/persistierende Befehle begrenzen. Keine Backups der Session-Daten. Redis maxmemory und noeviction passend zu Containerlimit konfigurieren; genügend Overhead-/Fragmentierungspuffer. Host-Swap/Core Dumps und Container-/Host-Backups für tatsächliche Datenschutzgrenzen behandeln.
- Healthchecks, restart unless-stopped oder begründete Alternative, Abhängigkeit von Redis readiness, saubere Fehlerbehandlung bei Redis-Ausfall, begrenzte Logrotation, CPU-/RAM-/PID-Limits. Initialer VPS-Richtwert 1–2 vCPU/1–2 GiB RAM für kleinen Pilot, ausdrücklich keine zugesicherte Kapazität; Lasttest vor Freigabe.
- Alle Docker-Konfigurationen durch tatsächliches docker compose config und Build/Start prüfen. Logs dürfen keine Texte, Keys, Tokens, Codes, kompletten API-Pfade mit IDs oder Request Bodies enthalten. Nur technische Fehlerklassen ohne vertrauliche Details. Kein PHP debug display_errors in Produktion.
- Kurze Betriebsanleitung: Start/Stop, Status, Health, Update (git pull, compose build/up nach Prüfung), Rollback auf vorherigen Commit/Image, optional NPM, Zertifikat, DNS, Firewall, Fehlerdiagnose und bewusstes Beenden alter Sessions bei Neustart/Update. Kein automatischer produktiver Rollout. Bei Neustart des Redis-Containers muss die alte Session unbrauchbar sein; eine reine App-Neustart-Session kann bis zum unveränderten TTL-Ende weiterlaufen, sofern alle Sicherheitszustände konsistent sind.

### 3. Abnahmematrix — P0 Sicherheit / P1 Funktion

| ID | Prio | Prüfung | Erwartung |
|---|---|---|---|
| CB-A01 | P1 | Clean clone, dokumentierte Befehle | App und Redis healthy; UI erreichbar |
| CB-A02 | P1 | Zwei getrennte Browserkontexte: QR-Pairing | Verbindung erst nach erfolgreicher Authentifizierung und Bestätigung |
| CB-A03 | P1 | Zwei getrennte Kontexte: manueller Code | Sicherer Vergleich/Handshake, keine Freigabe allein mit Code |
| CB-A04 | P1 | A->B und B->A mehrfach | Exakter Text inkl. Unicode/Emoji, mehrzeiligem JSON, CR/LF und Leerzeichen; kein doppeltes Anzeigen bei Retry |
| CB-A05 | P1 | Clipboard erlauben/verweigern | Klick-Kopie oder verständlicher manueller Fallback |
| CB-A06 | P0 | Ablauf einer Session unter Polling/Send | Absolutes 600-s-Limit, keine Verlängerung; API verweigert Daten, alle zugehörigen Keys abgelaufen |
| CB-A07 | P0 | Beide Rollen beenden, parallel Send/Delete | Widerruf, keine Wiederbelebung, alle Sessiondaten gelöscht; UI löscht referenzierte Inhalte |
| CB-A08 | P0 | Dritter Join, parallele Join-Races | Max. zwei Teilnehmer, keine Überschreibung, keine fremden Daten |
| CB-A09 | P0 | Falsche Tokens/Session-IDs, Rollenwechsel, direkte API-Aufrufe | Kein IDOR, keine Daten vor bestätigtem Pairing, generische Auth-Fehler |
| CB-A10 | P0 | Kurzcode-Raten, falsche Codes, Rate-Limit-Key-Flut | Begrenzter Ressourcenverbrauch, 429/saubere Ablehnung; keine Enumeration über Fehlerdetails |
| CB-A11 | P0 | Mitschnitt/Redis-Inspektion mit bekanntem Testtext | Kein Klartext/privater Schlüssel/Invite-Secret in Requests, Redis, Proxy-/App-Logs oder Browser-Persistenz |
| CB-A12 | P0 | Manipulierte Public Keys, falscher QR-Proof, Fingerprint-Mismatch, Moduswechsel, gefälschte Bestätigung | Client sperrt Transfer/fail closed |
| CB-A13 | P0 | Manipulation von Ciphertext/AAD/Nonce/Version/Richtung, Replay, cross-session injection | Authentifizierungsfehler/Verwerfung, keine Klartextanzeige und keine Duplikate |
| CB-A14 | P0 | Mehrfachsendung und Netzwerk-Retry, Browser-Reload | Nachweis einmaliger Nonces pro Schlüssel, kein Wiederverwenden nach Stateverlust |
| CB-A15 | P0 | HTML/XSS-Payloads, javascript:-URLs, fremde Origin, iframe, CORS | Nur Text, keine Code-Ausführung, kein automatisches Laden von URLs, sichere Header |
| CB-A16 | P0 | Überlange Bodies, Nachrichten-/Speicher-/Sessionlimits | 413/429/503 bzw. definierte sichere Fehler; keine unbeschränkten Keys oder Speicher |
| CB-A17 | P0 | Redis Neustart, Redis nicht erreichbar/OOM | Fail closed, keine wiederhergestellte Session aus Persistenz; Health korrekt |
| CB-A18 | P0 | Container-Portscan, Mount-/Image-/Redis-Konfigurationsprüfung | Redis nicht öffentlich, keine Datendisk, keine unnötigen Privilegien/Secrets |
| CB-A19 | P0 | Browser-Cache/SW/Storage/History/Referrer | Keine Klartextdaten/Session-Keys im persistenten Browser-Storage, kein API-Caching, QR-Fragment lokal entfernt |
| CB-A20 | P1 | Offline/Background/Resume, Browser-Reload, Timeout | Korrekte Zustände, kein vorgetäuschter Erfolg; neue Session bei Schlüsselverlust |
| CB-A21 | P1 | HTTPS hinter Proxy, DE/EN, Dark/Light, 320px+ | Vollständiger Flow, lesbar, Tastatur bedienbar, kein Mixed Content |
| CB-A22 | P1 | Lasttest mit 20 parallelen Sessions / 40 Clients (Pilot) | Metriken für Latenz, Fehler, CPU/RAM; innerhalb dokumentierter Pilotgrenzen; keine Sicherheitsverletzung |
| CB-A23 | P1 | Reale iOS-Safari/Android-Chrome-Geräte, Geräte in getrennten Netzen | Pairing, Transfer, Kopieren und Ablauf praktisch bestätigt; manuelle Prüfung dokumentieren |

### 4. Automatisierung und Freigabe

- Unit-Tests: Code-/Token-Format, TTL/State, Eingabegrenzen, eindeutige Transkript-/AAD-Kodierung, Crypto-Testvektoren inkl. unabhängiger Referenz soweit möglich. Reproduzierbare Befehle.
- Integrationstests mit realem Redis in Compose: Session/Join/Delete-Races, Auth, TTL, Rate Limits, Memory-/Body-Limits, Health, Restart. Zeitverkürzung ausschließlich in Testumgebung konfigurierbar; Produktionsdefault 600 s zusätzlich prüfen.
- Browser-E2E (z. B. Playwright Chromium, WebKit und Firefox sofern praktikabel): zwei isolierte Browserkontexte, echte Crypto API, QR-Link und manueller Flow, Verweigerung, Unicode, Clipboard-Fallback, Replay, XSS, Ablauf. Emulierte mobile Viewports sind kein Ersatz für reale iPhones/Samsung/Pixel.
- CI (GitHub Actions): Lint, PHP-/JS-Tests, Compose config/build, Integration, Browser-E2E, Dependency-/Image-Prüfung soweit möglich. Minimale Permissions, keine produktiven Secrets. Ergebnisse tatsächlich ausführen und dokumentieren.
- P0 und automatisierbare P1 müssen vor MVP-Freigabe bestanden sein; fehlende manuelle Geräte-/Sicherheitsprüfung ausdrücklich als offen markieren. Vor öffentlichem Dienst: unabhängige Sicherheitsprüfung des Protokolls und der Implementierung, reale Geräte-/HTTPS-Tests, Betriebs-/Datenschutzprüfung (inkl. verantwortlicher Stelle, IP-/Proxy-Logs, Datenschutzhinweise und ggf. Impressum). Kein echtes Geheimnis im Pilot. Keine irreführenden Garantien zur physischen Löschung oder Anonymität.
- docs/PROJECT_STATUS.md enthält pro Test-ID PASS/FAIL/NOT RUN mit Datum, Umgebung und Beleg bzw. Blocker, verbleibende Risiken, konkrete nächste Maßnahmen und Versions-/Commitbezug. Ein grüner Unit-Test allein ist keine Produktionsfreigabe.
