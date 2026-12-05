# CopyBridge · HTTPS-MVP

Starte auf einem Gerät eine Sitzung. Scanne auf dem anderen Gerät den QR-Code mit der Kamera oder gib den achtstelligen Einmalcode ein. Das Leerzeichen nach vier Zeichen dient der Lesbarkeit. Der Sitzungsstarter kann weitere Geräte einzeln einladen. Jede zusätzliche Einladung gilt für einen Beitritt und höchstens 60 Sekunden. Eine Sitzung fasst bis zu vier Geräte.

Gesendeter Text erreicht alle anderen Geräte, die zu diesem Zeitpunkt verbunden sind. Neu beigetretene Geräte erhalten danach gesendete Texte. Der zuletzt empfangene Text lässt sich kopieren. Nach zehn Minuten ab Erstellung endet die Sitzung. „Sitzung für alle beenden“ löscht die Texte sofort.

Die Oberfläche wählt Deutsch oder Englisch anhand der Browsersprache. Mit **DE** und **EN** lässt sich die Sprache auch in einer laufenden Sitzung wechseln. Die Auswahl wird lokal im Browser gespeichert. Die Oberfläche nutzt das helle oder dunkle Systemdesign und berücksichtigt reduzierte Bewegung.

**Der Server kann den Text lesen.** HTTPS schützt die Übertragung bis zum Betreiber. Keine Passwörter oder privaten Schlüssel eingeben. Wer den Code zuerst einlöst, erhält den zweiten Platz. In Zwischenablagen und Editoren können Kopien erhalten bleiben.

## Produktentscheidung

Christian hat für diese erste Version ausdrücklich serverlesbare Kurzzeitsitzungen ohne Kamera, Fingerprintvergleich oder zusätzliche Freigabe gewählt. Die bisherigen E2EE-Protokolldokumente und PR #1 beschreiben ein anderes Sicherheitsprofil für spätere Prüfung. Dieser Zweig basiert auf main e713af8. Docker-Basis, Runtime-Pins und Teile der HTTP-/Redis-Zugriffskontrolle stammen aus PR #1.

## Lokaler Betrieb

Docker und Compose ab 2.24.4 verwenden. Mit `docker compose up --build -d --wait` starten und auf demselben Gerät http://localhost:8080 öffnen. Diese lokale HTTP-Ausnahme bindet an Loopback. Abbau mit `docker compose down --volumes`.

Für HTTPS setzt der Betreiber HTTPS_ORIGIN auf den exakten Ursprung und kombiniert compose.yaml mit compose.proxy.yaml. Ein TLS-Proxy am internen ingress-Netz leitet den Original-Host weiter. App und Redis veröffentlichen dabei keine Ports. Die CI-Probe bindet an Loopback und verwendet ein vergängliches Testzertifikat.

## Codeaufteilung

Der Browser-Einstieg in `public/app.js` steuert die Sitzung. `public/assets/` trennt API-Aufrufe und Anzeige. `src/server.js` behandelt HTTP-Anfragen, `src/Http/` listet die öffentlich ausgelieferten Dateien, und `src/Redis/` verwaltet die Verbindung zur Sitzungsspeicherung.

## Sicherheit und Grenzen

- Der Code hat 40 Zufallsbits. Redis verbraucht ihn atomar. Teilnehmer erhalten getrennte 256-Bit-Tokens, deren Hashes im Sitzungsschlüssel liegen. Tokens werden im Authorization-Header übertragen. Der Browser hält sie im Arbeitsspeicher. Antworten tragen no-store.
- QR-Codes entstehen lokal im Browser mit `qrcode-generator@2.0.4` (MIT). Der Beitrittscode steht im URL-Fragment und wird vor dem Beitritt aus der Adresszeile entfernt. Wer eine gültige Einladung zuerst einlöst, belegt den jeweiligen Platz. [Bibliothek und Lizenz](https://github.com/kazuhikoarase/qrcode-generator/tree/js2.0.4)
- Die ursprüngliche Frist gilt auch beim Einladen und Beitreten. Es gibt maximal 100 gleichzeitige Sitzungen, 8192 UTF-8-Byte je Text, 32 Texte pro Gerät und insgesamt 64 Texte pro Sitzung. Erstellen und Raten sind pro TCP-Gegenstelle und global begrenzt. Hinter einem Proxy teilen sich Nutzer dessen Kontingent. Behauptete Weiterleitungsheader haben keine Wirkung.
- Die Browseroberfläche zeigt empfangene Daten als Text. Kopieren erfolgt auf Klick. Bei gesperrtem Clipboard-Zugriff markiert sie den Text für das Gerätemenü. Der Stack deaktiviert Docker-Logging, Redis-Slowlog, RDB und AOF. Host-Swap, Core-Dumps, VM-Snapshots und Proxy-Logs gehören vor echtem Betrieb zur Betriebsprüfung.
