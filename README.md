# CopyBridge · HTTPS-MVP

Öffne auf zwei Geräten die Seite. Starte auf Gerät A eine Sitzung und tippe auf Gerät B den achtstelligen Einmalcode ein. Beide Geräte können mehrzeiligen Text senden und den zuletzt empfangenen Text per Klick kopieren. Nach zehn Minuten ab Erstellung endet die Sitzung automatisch. „Sitzung beenden“ löscht die Texte für beide sofort. Neuladen verliert den lokalen Zugang.

Die Oberfläche nutzt das helle oder dunkle Systemdesign und berücksichtigt die Einstellung für reduzierte Bewegung. Auf schmalen Bildschirmen stehen Start und Beitritt sowie Senden und Empfangen jeweils untereinander.

**Der Server kann den Text lesen.** HTTPS schützt die Übertragung bis zum Betreiber. Keine Passwörter oder privaten Schlüssel eingeben. Wer den Code zuerst einlöst, erhält den zweiten Platz. In Zwischenablagen und Editoren können Kopien erhalten bleiben.

## Produktentscheidung

Christian hat für diese erste Version ausdrücklich serverlesbare Kurzzeitsitzungen ohne Kamera, Fingerprintvergleich oder zusätzliche Freigabe gewählt. Die bisherigen E2EE-Protokolldokumente und PR #1 beschreiben ein anderes Sicherheitsprofil für spätere Prüfung. Dieser Zweig basiert auf main e713af8. Docker-Basis, Runtime-Pins und Teile der HTTP-/Redis-Zugriffskontrolle stammen aus PR #1.

## Lokaler Betrieb

Docker und Compose ab 2.24.4 verwenden. Mit `docker compose up --build -d --wait` starten und auf demselben Gerät http://localhost:8080 öffnen. Diese lokale HTTP-Ausnahme bindet an Loopback. Abbau mit `docker compose down --volumes`.

Beim später separat freizugebenden HTTPS-Betrieb setzt der Betreiber HTTPS_ORIGIN auf den exakten Ursprung und kombiniert compose.yaml mit compose.proxy.yaml. Ein eigener TLS-Proxy wird an das interne ingress-Netz angeschlossen und leitet den Original-Host weiter. App und Redis veröffentlichen dann keine Ports. Die CI-Probe bindet ausschließlich an Loopback und verwendet ein vergängliches Testzertifikat.

## Codeaufteilung

Der Browser-Einstieg in `public/app.js` steuert die Sitzung. `public/assets/` trennt API-Aufrufe und Anzeige. `src/server.js` behandelt HTTP-Anfragen, `src/Http/` listet die öffentlich ausgelieferten Dateien, und `src/Redis/` verwaltet die Verbindung zur Sitzungsspeicherung.

## Sicherheit und Grenzen

- Der Code hat 40 Zufallsbits. Redis verbraucht ihn atomar. Teilnehmer erhalten getrennte 256-Bit-Tokens, deren Hashes im Sitzungsschlüssel liegen. Tokens werden im Authorization-Header übertragen. Der Browser hält sie im Arbeitsspeicher. Antworten tragen no-store.
- Die ursprüngliche Frist gilt durchgehend. Es gibt maximal 100 gleichzeitige Sitzungen, 8192 UTF-8-Byte je Text und 32 Texte pro Richtung. Erstellen und Raten sind pro TCP-Gegenstelle und global begrenzt. Hinter einem Proxy teilen sich Nutzer dessen Kontingent. Behauptete Weiterleitungsheader haben keine Wirkung.
- Die Browseroberfläche zeigt empfangene Daten als Text. Kopieren erfolgt auf Klick. Bei gesperrtem Clipboard-Zugriff markiert sie den Text für das Gerätemenü. Der Stack deaktiviert Docker-Logging, Redis-Slowlog, RDB und AOF. Host-Swap, Core-Dumps, VM-Snapshots und Proxy-Logs gehören vor echtem Betrieb zur Betriebsprüfung.
