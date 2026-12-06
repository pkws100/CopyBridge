# CopyBridge

**Text und Links zwischen Geräten übertragen — ohne Konto, ohne Installation, ohne App.**

Auf beiden Geräten dieselbe Seite öffnen, den achtstelligen Einmalcode eingeben oder den QR-Code scannen, Text senden. Weil nur ein Browser nötig ist, funktioniert dieselbe Strecke zwischen iPhone, Android, Windows, Mac und Linux — auch dort, wo die Bordmittel der Hersteller am Rand ihres eigenen Ökosystems aufhören. Eine Sitzung fasst bis zu vier Geräte und endet spätestens zehn Minuten nach dem Start. Danach löscht der Server die Inhalte. Jedes beteiligte Gerät kann vorher für alle löschen.

**Dienst:** [cc.pow24.org](https://cc.pow24.org) · **Lizenz:** GPL-2.0 · **Selbst betreiben:** [Lokaler Betrieb](#lokaler-betrieb)

![CopyBridge auf zwei Geräten: links die gestartete Sitzung mit Einmalcode und QR-Code, rechts die Startseite des zweiten Geräts](public/tutorial/poster.webp)

> **Der Server kann den Text lesen.** HTTPS schützt die Übertragung bis zum Betreiber; dort liegt der Text im Klartext im Arbeitsspeicher. Sende keine Passwörter, Schlüssel oder vertraulichen Daten. Eine Ende-zu-Ende-Verschlüsselung ist in [PR #1](https://github.com/pkws100/CopyBridge/pull/1) ausgearbeitet und für diese Version bewusst nicht aktiv. Diese Version hat noch kein unabhängiges Sicherheitsreview.

## In English

CopyBridge moves text and links between devices in the browser — no account, no installation, no app. Open the page on both devices, enter the eight-character one-time code or scan the QR code, send text. Up to four devices per session; the session expires ten minutes after it starts and any participant can delete it for everyone before that. Because it only needs a browser, it works iPhone-to-Windows just as well as within one ecosystem.

**The server can read the text.** HTTPS protects the transport up to the operator, where the text sits in memory in the clear. Do not send passwords, keys or confidential data. End-to-end encryption is worked out in [PR #1](https://github.com/pkws100/CopyBridge/pull/1) and is deliberately not active in this version. This version has not had an independent security review.

The interface and all legal texts are available in German and English; this README is German below this point. Run it yourself with Docker and Redis — see [Lokaler Betrieb](#lokaler-betrieb).

## Bedienung

Bestätige die Nutzungsbedingungen und starte auf einem Gerät eine Sitzung. Scanne auf dem anderen Gerät den QR-Code mit der Kamera oder gib den achtstelligen Einmalcode ein. **Code kopieren** übernimmt den Einmalcode mit dem Leerzeichen nach vier Zeichen. Du kannst ihn auch direkt im Codefeld markieren. Der Sitzungsstarter kann weitere Geräte einzeln einladen. Jede zusätzliche Einladung gilt für einen Beitritt und höchstens 60 Sekunden. Eine Sitzung fasst bis zu vier Geräte.

Gesendeter Text erreicht alle anderen Geräte, die zu diesem Zeitpunkt verbunden sind. Neu beigetretene Geräte erhalten danach gesendete Texte. Der zuletzt empfangene Text lässt sich kopieren.

Lädst du denselben Tab neu, verbindet CopyBridge ihn wieder mit der laufenden Sitzung und lädt den zuletzt empfangenen Text vom Server. Die Sitzung endet zehn Minuten nach ihrer Erstellung. Einen ungesendeten Entwurf musst du nach dem Neuladen erneut eingeben.

Jedes teilnehmende Gerät kann die Sitzung vorzeitig beenden und löschen. Nach der Bestätigung entfernt der Server die Sitzungsdaten und Texte sofort. Die anderen Geräte leeren ihre CopyBridge-Anzeige beim nächsten Kontakt mit dem Server.

Die Oberfläche wählt Deutsch oder Englisch anhand der Browsersprache. Mit **DE** und **EN** lässt sich die Sprache auch in einer laufenden Sitzung wechseln. Unter **Design** stehen **System**, **Hell** und **Dunkel** zur Auswahl. Die Sprache und ein manuell gewähltes Design bleiben lokal im Browser gespeichert. **System** folgt dem Gerät und entfernt die gespeicherte Design-Auswahl. Die Oberfläche berücksichtigt reduzierte Bewegung.

**Der Server kann den Text lesen.** HTTPS schützt die Übertragung bis zum Betreiber. Keine Passwörter oder privaten Schlüssel eingeben. Wer den Code zuerst einlöst, erhält den zweiten Platz. In Zwischenablagen und Editoren können Kopien erhalten bleiben.

Über **Tutorial ansehen** erreichst du eine kurze Demo mit der Oberfläche, Beispielen, Sprachausgabe, Untertiteln und einer Textanleitung in der gewählten Sprache. Beide Videos enthalten leise Hintergrundmusik. Die Videos, Vorschaubilder und Untertitel liegen in `public/tutorial/` und werden von CopyBridge ausgeliefert.

## Produktentscheidung

Christian hat für diese erste Version ausdrücklich serverlesbare Kurzzeitsitzungen ohne Kamera, Fingerprintvergleich oder zusätzliche Freigabe gewählt. Der HTTPS-MVP liegt seit PR #2 auf `main`. Die E2EE-Protokolldokumente und PR #1 beschreiben ein eigenes Sicherheitsprofil für spätere Prüfung. Docker-Basis, Runtime-Pins und Teile der HTTP-/Redis-Zugriffskontrolle stammen aus PR #1.

## Lokaler Betrieb

Docker und Compose ab 2.24.4 verwenden. Mit `docker compose up --build -d --wait` starten und auf demselben Gerät http://localhost:8080 öffnen. Diese lokale HTTP-Ausnahme bindet an Loopback. Abbau mit `docker compose down --volumes`.

Für HTTPS setzt der Betreiber HTTPS_ORIGIN auf den exakten Ursprung und kombiniert compose.yaml mit compose.proxy.yaml. Ein TLS-Proxy am internen ingress-Netz leitet den Original-Host weiter. App und Redis veröffentlichen dabei keine Ports. Die CI-Probe bindet an Loopback und verwendet ein vergängliches Testzertifikat.

## Bereitstellung

Änderungen gehen nach einem Review und erfolgreicher **HTTPS MVP acceptance** per Pull Request auf `main`. Der VPS prüft `main` alle 45 Sekunden und stellt den App-Container aus dem geprüften Commit bereit. Der Wechsel erhält offene Sitzungen in Redis. Die öffentliche Betriebsprüfung erfolgt über [CopyBridge Readiness](https://cc.pow24.org/health/ready).

## Überwachung

Die Überwachung hat zwei Teile, weil keiner der beiden allein ausreicht.

**Auf dem Server** prüft `sh scripts/watchdog.sh` die Container und startet einen Dienst neu, der als `unhealthy` geführt wird. Das ist der Fall, den Docker selbst nicht abdeckt: endet der Prozess, greift `restart: unless-stopped`, hängt die App dagegen bei laufendem Prozess, bleibt der Container stehen. Das Skript liest nur Container-Zustände, nie Inhalte. Nach einem Neustart wartet es zehn Minuten, bevor es denselben Dienst erneut anfasst, und meldet stattdessen weiter in das Journal — ein Neustart, der nicht hilft, hilft auch beim fünften Mal nicht. Ist Redis betroffen, bleibt die App in diesem Durchlauf unberührt, da sie ohnehin mitzieht. Einstellbar über `COPYBRIDGE_PROJECT`, `COPYBRIDGE_SERVICES`, `COPYBRIDGE_COOLDOWN` und `COPYBRIDGE_STATE`.

Für den Minutentakt genügt ein systemd-Timer, hier mit den Pfaden der eigenen Bereitstellung:

```ini
# /etc/systemd/system/copybridge-watchdog.service
[Service]
Type=oneshot
Environment=COPYBRIDGE_PROJECT=copybridge
ExecStart=/bin/sh /pfad/zu/watchdog.sh
# Ohne diese beiden Zeilen schreibt systemd je Lauf drei Zeilen in das
# Journal, bei jeder Minute also gut 4000 am Tag. Beide liegen auf der Stufe
# info und fallen damit weg; die Ausgabe des Skripts wird auf warning
# gehoben und bleibt vollstaendig erhalten. Im Ergebnis meldet die
# Überwachung nur, wenn wirklich etwas passiert ist.
SyslogLevel=warning
LogLevelMax=warning
NoNewPrivileges=true
ProtectHome=true
ProtectSystem=full

# /etc/systemd/system/copybridge-watchdog.timer
[Timer]
OnActiveSec=1s
OnUnitInactiveSec=60s
[Install]
WantedBy=timers.target
```

Als Obergrenze unabhängig davon gehört in `/etc/systemd/journald.conf.d/` ein `SystemMaxUse`. Ohne diese Angabe nimmt systemd zehn Prozent der Platte, auf einer großen Platte also mehrere Dutzend Gigabyte. Mit einer festen Grenze rotiert das Journal von selbst und niemand muss je etwas löschen.

**Von außerhalb** fragt der Workflow `Dienst erreichbar` viertelstündlich `/health/ready` ab und prüft die Restlaufzeit des Zertifikats. Nur das erkennt einen Ausfall des Servers selbst, des Netzes, des Proxys oder des Zertifikats. Geprüft wird der Endpunkt, nicht die Startseite, damit die Abfrage nicht als Seitenaufruf zählt. Bei einem Fehlschlag scheitert der Lauf, und GitHub benachrichtigt den Repository-Inhaber per E-Mail. Sind die Secrets `TELEGRAM_BOT_TOKEN` und `TELEGRAM_CHAT_ID` gesetzt, geht die Meldung zusätzlich an diesen Telegram-Chat; sie nennt nur den Grund und den Lauf. Ohne die Secrets bleibt es bei der E-Mail, eine eigene Instanz muss dafür also nichts einrichten. Den Alarmweg kann man absichtlich auslösen, ohne auf eine Störung zu warten: den Workflow von Hand starten und als Ursprung etwas Unerreichbares angeben. Gemeldet wird nur die Störung, nicht die Entwarnung. Grenzen, die man kennen sollte: geplante Läufe starten oft einige Minuten später, bei einem öffentlichen Repository ist die Lauf-Historie und damit eine Störung öffentlich sichtbar, und GitHub schaltet geplante Workflows nach 60 Tagen ohne Aktivität im Repository ab. Eine eigene Instanz setzt die Repository-Variable `MONITOR_ORIGIN` auf ihren Ursprung.

## Platzbedarf

Jede Bereitstellung baut ein Image und hinterlässt Build-Cache. Docker räumt beides nie von selbst auf, es wächst also mit jeder Änderung weiter — auf dem betriebenen Server lag der Cache nach wenigen Tagen bei 6 GB. `sh scripts/prune.sh` begrenzt das: es behält die fünf neuesten Images, entfernt unbenannte Schichten und deckelt den Build-Cache auf 2 GB. `COPYBRIDGE_DRY_RUN=1` zeigt vorher, was es tun würde.

Behalten wird nach Anzahl, nicht nach Alter. Eine Altersregel lässt in einer arbeitsreichen Woche beliebig viele Images zusammenkommen; eine Anzahl begrenzt den Platzbedarf wirklich. Ein Image, das ein Container benutzt, kann das Skript nicht entfernen, weil es ohne `--force` arbeitet und Docker dann ablehnt. Gibt man über `COPYBRIDGE_STATE_FILE` die Zustandsdatei der Bereitstellung an, bleibt auch deren Image unberührt, selbst wenn gerade kein Container darauf läuft. Einstellbar sind außerdem `COPYBRIDGE_IMAGE_REPO`, `COPYBRIDGE_KEEP_IMAGES` und `COPYBRIDGE_CACHE_LIMIT`.

Einmal in der Woche genügt; ein systemd-Timer mit `OnCalendar=weekly` und denselben beiden Zeilen `SyslogLevel=warning` und `LogLevelMax=warning` wie beim Watchdog hält auch hier das Journal ruhig. Eine Falle dabei: zusammen mit `ProtectHome=true` scheitert das Aufräumen des Build-Cache an `mkdir /root/.docker: read-only file system`, weil buildx sein Verzeichnis im Benutzerordner anlegen will. Die Einheit braucht dann ein `Environment=DOCKER_CONFIG=` auf ein beschreibbares Verzeichnis. Die Images werden auch ohne das entfernt, nur der Cache bleibt stehen — und der ist der größere Teil. Nicht angetastet werden Volumes: dort können Daten liegen, über die nur der Betreiber entscheiden kann.

## Rechtliche Hinweise

Die Startseite verlinkt auf die zweisprachigen CopyBridge-Nutzungsbedingungen, die CopyBridge-Datenschutzerklärung und das PoW24-Impressum. Die Weboberfläche verlangt die Bestätigung vor Start und Beitritt. Beim Wiederaufnehmen einer laufenden Sitzung entfällt die erneute Bestätigung. Die Bestätigung bleibt im Arbeitsspeicher der Seite. Bei einem QR-Aufruf bleibt der Code bis zur Bestätigung im Arbeitsspeicher. Stand und Inhalt der Rechtstexte werden in `public/legal/` gepflegt.

## Als Web-App verwenden

Auf iPhone und iPad öffnet Safari die Installation über das Teilen-Menü. Wähle „Zu Home-Bildschirm hinzufügen“ und aktiviere „Als Web-App öffnen“, falls angeboten. In Chrome auf Android findest du die Installationsoption im Browsermenü. Die App startet mit eigenem Symbol. [Apple-Anleitung](https://support.apple.com/de-de/guide/iphone/iphea86e5236/ios) · [Chrome-Anleitung](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=de)

In der gestarteten Web-App zwischenspeichert der Service Worker ausschließlich die freigegebenen statischen Skripte, Stylesheets und Icons. Er versucht zuerst den Abruf vom Server und verwendet den Cache bei fehlgeschlagenem Netzabruf. Einladungsnavigationen, API-Anfragen und Sitzungsinhalte laufen außerhalb des Caches. Für Sitzungen ist eine Verbindung erforderlich.

## Web-Build für Capacitor

Nach `npm ci --ignore-scripts` erzeugt `npm run build:web` in `dist/` dieselben Web-Dateien, die der Server ausliefert. Das Verzeichnis enthält `index.html`, Module, Icons, Manifest und die Rechtstexte und kann später als `webDir` eines Capacitor-Projekts verwendet werden. [Capacitor-Buildanleitung](https://capacitorjs.com/docs/v8/getting-started)

Für eine native App sind der HTTPS-API-Ursprung im API-Modul, die öffentlichen QR-Links und die Zwischenablage gezielt an die native Umgebung anzubinden. Der Browserbetrieb nutzt die bestehende Origin-Prüfung. Bei der späteren Anbindung bleiben Teilnehmer-Tokens im Arbeitsspeicher. [Capacitor-Konfiguration](https://capacitorjs.com/docs/v8/config) · [Capacitor-Zwischenablage](https://capacitorjs.com/docs/v8/apis/clipboard)

## Codeaufteilung

Der Browser-Einstieg in `public/app.js` steuert die Sitzung. `public/assets/` trennt API-Aufrufe und Anzeige. `src/server.js` behandelt HTTP-Anfragen, `src/Http/` listet die öffentlich ausgelieferten Dateien, und `src/Redis/` verwaltet die Verbindung zur Sitzungsspeicherung.

## Sicherheit und Grenzen

- Der Code hat 40 Zufallsbits. Redis verbraucht ihn atomar. Teilnehmer erhalten getrennte 256-Bit-Tokens, deren Hashes im Sitzungsschlüssel liegen. Tokens werden im Authorization-Header übertragen. Zur Wiederaufnahme hält die App im `sessionStorage` des Tabs ausschließlich die Sitzungskennung, das Teilnehmertoken und die ursprüngliche Ablaufzeit. Sobald die App das Ende oder den Ablauf erkennt, entfernt sie den Eintrag. Sitzungsantworten tragen `Cache-Control: no-store`.
- QR-Codes entstehen lokal im Browser mit `qrcode-generator@2.0.4` (MIT). Der Beitrittscode steht im URL-Fragment und wird vor dem Beitritt aus der Adresszeile entfernt. Wer eine gültige Einladung zuerst einlöst, belegt den jeweiligen Platz. [Bibliothek und Lizenz](https://github.com/kazuhikoarase/qrcode-generator/tree/js2.0.4)
- Die ursprüngliche Frist gilt auch beim Neuladen, Einladen und Beitreten. Es gibt maximal 1000 gleichzeitige Sitzungen, 8192 UTF-8-Byte je Text, 32 Texte pro Gerät und insgesamt 64 Texte pro Sitzung. Pro Minute gelten global 360000 Anfragen, 2000 Sitzungsstarts und 1600 Beitrittsversuche sowie pro TCP-Gegenstelle 30 Sitzungsstarts und 60 Beitrittsversuche. Hinter einem Proxy teilen sich Nutzer dessen Kontingent. Behauptete Weiterleitungsheader haben keine Wirkung.
- Der Redis-Datensatz mit den Nachrichten und der zugehörige Eintrag im Kapazitätsindex verfallen zur ursprünglichen Sitzungsfrist. Beim Beenden entfernt Redis beide sowie die noch vorhandenen Einmalcode-Zuordnungen. Eine berechtigte Löschung funktioniert auch am Redis-Speicherlimit. Redis kann den freigegebenen Arbeitsspeicher für neue Sitzungen wiederverwenden.
- CopyBridge führt je UTC-Tag fünf Summen: Aufrufe der Startseite, gestartete Sitzungen, beigetretene Geräte, gesendete Texte und vorzeitig gelöschte Sitzungen. Gespeichert wird nur die Zahl. Es gibt keine Kennung je Besucher, kein Cookie, keine Wiedererkennung und keinen Analysedienst. Fünf Schlüssel je Tag laufen nach 90 Tagen ab, der Speicherbedarf wächst also nicht mit der Zahl der Nutzer. Die Summen sind nicht über HTTP abrufbar. In einer Arbeitskopie des Repositorys zeigt sie `sh scripts/stats.sh [Tage]`, aufgerufen im Verzeichnis der Compose-Datei. Wer ohne Arbeitskopie bereitstellt, kann das Skript aus dem Git-Stand in die Shell leiten. Redis läuft ohne RDB und AOF: eine Auslieferung der App lässt die Summen stehen, ein Neustart von Redis setzt sie auf null.
- Die Browseroberfläche zeigt empfangene Daten als Text. Kopieren erfolgt auf Klick. Bei gesperrtem Clipboard-Zugriff markiert sie den Text für das Gerätemenü. App und Redis verwenden keine persistierten Container-Logs. Redis arbeitet mit einem 768-MiB-Datenlimit im Arbeitsspeicher und ohne RDB, AOF, Slowlog und Crash-Diagnosen. Die Container deaktivieren Swap und Core-Dumps. Infrastruktur-Snapshots und die Konfiguration des vorgeschalteten Proxys gehören zur Betriebsprüfung.
