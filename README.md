# CopyBridge

**Texte, Links und Dateien zwischen Geräten übertragen. Direkt im Browser, ohne Konto.**

Öffne CopyBridge auf beiden Geräten. Tritt per achtstelligem Einmalcode oder geschütztem QR-Code bei und sende Text oder im öffentlichen Pilottest eine Beispieldatei bis 5 MB. Die Sitzung endet spätestens zehn Minuten nach dem Start. Jedes beteiligte Gerät kann sie vorher für alle löschen.

**Dienst:** [CopyBridge](https://copybridge.org/) · [Deutsch](https://copybridge.org/de/) · [English](https://copybridge.org/en/) · **Lizenz:** [AGPL-3.0-or-later](#lizenz) · **Selbst betreiben:** [Lokaler Betrieb](#lokaler-betrieb)

![CopyBridge auf zwei Geräten: links die gestartete Sitzung mit Einmalcode und QR-Code, rechts die Startseite des zweiten Geräts](public/tutorial/poster.webp)

> **Im Schnellmodus kann der Server den Text lesen.** HTTPS schützt die Übertragung bis zum Betreiber; dort liegt der Text im Klartext im Arbeitsspeicher. Sende in diesem Modus keine Passwörter, Schlüssel oder vertraulichen Daten.
>
> **Der geschützte Modus verschlüsselt Ende zu Ende.** Er gilt für den Start-QR-Code und seinen Einladungslink und verbindet zwei Geräte. Ein Betreiber, der das ausgelieferte JavaScript austauschen kann, kann auch dort Klartext und Schlüssel abgreifen.
>
> Ein unabhängiges Sicherheitsreview steht für beide Modi aus. Verwende im öffentlichen Pilottest Beispieldaten.

## In English

CopyBridge moves text, links and files between devices in the browser, without an account. Enter the eight-character code for quick mode with up to four devices. Scan the protected start QR code or open its invitation link for an end-to-end encrypted session between two devices. The first successful join sets the mode. Either mode ends no later than ten minutes after start, and any participant can end and delete it early.

The public pilot supports up to two sample files per session, up to 5 MB each. The file channel is off by default on self-hosted instances. Choose a file, confirm **Send file**, then save or share it on the receiving device. Supported browsers can copy eligible PNG images. The quick-mode relay can read files and filenames. Protected mode encrypts both end to end. [File transfer profile](docs/FILE_TRANSFER.md)

To share a file into CopyBridge on Android, select **Share → CopyBridge** in the source app. CopyBridge uses an open connected window when it can identify a single one. You can also share before connecting. The local draft waits while you start or join a session. The receiver can use a regular browser tab. Review the draft, then tap **Send file**. **Open image** previews received PNG or JPEG files within the current session. On iPhone, save a PDF from the source app to Files and use **Choose file** in CopyBridge.

The operator confirmed the Android share flow on a Samsung phone after the December 7, 2026 update. [Device test status](docs/PROJECT_STATUS.md#android-dateifreigabe-vor-und-während-einer-sitzung)

If you have yet to accept the terms, selecting **Start session**, **Join** or **Scan QR code** opens the terms dialog. Choose **Accept and continue** to carry out that action or **Cancel** to return to the button or code field. For an in-app scan, the browser may then ask for camera access. To join from a direct invitation link, accept in the notice on the start page if prompted. Use the red **End and delete for everyone** button and confirm to end a session.

Connection errors stay visible near the top of the screen while scrolling. If CopyBridge detects a wrong clock on this device, it suggests turning on automatic date and time.

Switching apps or tabs preserves an active session in either mode while the browser keeps the page in memory. The original deadline still applies. If the browser reloads or discards the page, quick mode can recover the session in the same tab when its tab data is still available. Protected mode needs a new session because its keys live only in page memory.

**In quick mode, the server can read the text.** Keep passwords, keys and confidential information out of that mode. The protected QR code and link contain the invitation key and should only be shared with the intended device. An operator who can replace the delivered JavaScript can capture plaintext and keys even in protected mode. Independent security review is pending.

**Reviewers:** the protected mode has had no independent security review and we are asking for one. [What we claim, what we do not, and where we think the soft spots are](docs/REVIEW_REQUEST.md) — in English.

CopyBridge is licensed under the GNU Affero General Public License v3.0 or later. Releases published before this change remain available under GPL-2.0. See [Lizenz](#lizenz).

The interface and all legal texts are available in German and English; this README is German below this point. Run it yourself with Docker and Redis — see [Lokaler Betrieb](#lokaler-betrieb).

## Bedienung

Wähle auf einem Gerät **Sitzung starten**. Solange deine Zustimmung zu den Nutzungsbedingungen aussteht, öffnen **Sitzung starten**, **Beitreten** und **QR-Code scannen** den Bestätigungsdialog. **Akzeptieren und weiter** führt die gewählte Aktion direkt aus. **Abbrechen** oder Escape verwirft die Aktion und gibt den Fokus an die ursprüngliche Schaltfläche oder das Codefeld zurück. Die Nutzungsbedingungen lassen sich auch vorab im Hinweis auf der Startseite bestätigen.

Der erste Beitritt legt den Modus für beide Geräte fest. Der Sendebereich zeigt den aktiven Modus dauerhaft an.

Bei Verbindungsfehlern bleibt die Meldung am oberen Bildschirmrand sichtbar. Erkennt CopyBridge eine abweichende Uhr auf diesem Gerät, empfiehlt die Meldung automatische Datums- und Uhrzeiteinstellungen.

- **Schnellmodus.** Gib auf dem zweiten Gerät den Einmalcode in zwei Vierergruppen ein. Du kannst ihn markieren oder per Schaltfläche kopieren. Der Starter kann bis zu drei andere Geräte einzeln einladen. Jede Folgeeinladung gilt einmal und höchstens 60 Sekunden. Ihr QR-Code bleibt als Schnellmodus gekennzeichnet. Texte gehen an die derzeit verbundenen Geräte. Der Server kann den Text lesen. Passwörter, private Schlüssel und vertrauliche Daten gehören aus diesem Modus heraus. Derselbe Tab kann die Sitzung bis zur ursprünglichen Frist wieder aufnehmen.
- **Geschützter Modus.** Scanne auf dem zweiten Gerät den geschützten Start-QR-Code oder öffne den geschützten Einladungslink. Nach der Zustimmung zu den Nutzungsbedingungen bestätigen sich die beiden Geräte kryptografisch im Hintergrund. Sobald der Sendebereich Ende-zu-Ende-Verschlüsselung anzeigt, kann gesendet werden. QR-Code und Link enthalten den Einladungsschlüssel. Teile sie nur mit dem gewünschten Gerät. Der Modus verbindet zwei Geräte. Beim Neuladen gehen die Schlüssel verloren und eine neue Sitzung ist erforderlich.

Beim Wechsel zu einer anderen App oder einem anderen Tab bleibt eine laufende Sitzung in beiden Modi bis zur ursprünglichen Frist erhalten, solange der Browser die Seite im Arbeitsspeicher behält. Lädt die Seite neu oder verwirft der Browser ihren Zustand, kann der Schnellmodus die Sitzung im selben Tab mit den noch verfügbaren Tab-Daten wiederaufnehmen. Der geschützte Modus braucht dann eine neue Sitzung, weil seine Schlüssel nur im Arbeitsspeicher der Seite liegen.

Wähle in der geöffneten oder installierten Web-App unter **Beitreten** die Option **QR-Code scannen**. Bestätige bei Bedarf die Nutzungsbedingungen und erlaube den Kamerazugriff, wenn dein Browser danach fragt. Nach einem gültigen Scan tritt die App direkt bei. Die Kamera-App des Geräts kann Einladungslinks ebenfalls öffnen.

Jedes teilnehmende Gerät kann über die rote Schaltfläche **Für alle beenden und löschen** die Sitzung vorzeitig beenden. Nach der Bestätigung entfernt der Server die Sitzungsdaten und Texte sofort. Die anderen Geräte leeren ihre CopyBridge-Anzeige beim nächsten Kontakt mit dem Server.

## Dateien und Bilder

Wähle in einer verbundenen Sitzung **Datei wählen** oder **Bild wählen** und danach **Datei senden**. Bis zu zwei Dateien mit je höchstens 5 MB lassen sich pro Sitzung übertragen. Am Ziel stehen **Bild öffnen** für die Vorschau von PNG und JPEG in derselben Sitzung, **Speichern**, unterstütztes System-**Teilen** und **Bild kopieren** für geeignete PNGs bereit. Im Schnellmodus sind Dateien und Dateinamen für den Server lesbar. Im geschützten Modus verschlüsseln die beiden Browser den gesamten Dateirahmen Ende zu Ende.

Wähle in der Android-Quell-App **Teilen → CopyBridge**. Die über Chrome installierte Web-App bevorzugt ein bereits verbundenes Fenster, wenn es sich eindeutig zuordnen lässt. Du kannst auch vor dem Verbinden teilen. Der lokale Entwurf wartet, während du eine Sitzung startest oder ihr beitrittst. Auf dem zweiten Gerät genügt ein normaler Browser-Tab. Prüfe den Dateinamen und tippe auf **Datei senden**. Für PDFs aus Genius Scan wählst du auf dem iPhone **In Dateien sichern** und anschließend in CopyBridge **Datei wählen**.

Der Betreiber bestätigte die Android-Dateifreigabe auf einem Samsung-Smartphone nach dem Update vom 7. Dezember 2026. [Stand der Geräteabnahme](docs/PROJECT_STATUS.md#android-dateifreigabe-vor-und-während-einer-sitzung)

Dateien übernehmen die ursprüngliche Zehn-Minuten-Frist. Beim bestätigten Beenden werden Dateien und Reservierungen mit der Sitzung gelöscht. Gespeicherte oder geteilte Kopien bleiben auf den beteiligten Geräten. Auf CopyBridge.org ist der Dateikanal für den Pilottest freigeschaltet. Eigene Installationen starten standardmäßig mit deaktiviertem Dateikanal. [Dateiprofil und lokale Abnahme](docs/FILE_TRANSFER.md)

## Sprache, Design und Anzeige

Der Einstieg unter `/` verwendet die gespeicherte Sprache oder die Browsersprache. `/de/` öffnet auf Deutsch und `/en/` auf Englisch. Mit **DE** und **EN** lässt sich die Sprache auch in einer laufenden Sitzung wechseln. Unter **Design** stehen **System**, **Hell** und **Dunkel** zur Auswahl. Die Sprache und ein manuell gewähltes Design bleiben lokal im Browser gespeichert. **System** folgt dem Gerät und entfernt die gespeicherte Design-Auswahl. Die Oberfläche berücksichtigt reduzierte Bewegung.

Auf breiten, ausreichend hohen Displays stehen **Senden** und **Kopieren** nebeneinander auf gleicher Höhe. Die Textfelder nutzen dort mehr Platz. Meldet der Browser die Displaysegmente eines Foldables, passt sich die Sitzungsansicht an Buch- und Tischmodus an.

Ein Betreiber, der das ausgelieferte JavaScript austauschen kann, kann auch im geschützten Modus Klartext und Schlüssel abgreifen. In Zwischenablagen und Editoren können Kopien erhalten bleiben.

Die Startseite bietet einen Neun-Sekunden-Clip zum Gerätewechsel mit Sprachausgabe, Musik und Untertiteln. Tippe auf **Kurzvideo mit Ton**, um ihn abzuspielen. Über **Tutorial ansehen** erreichst du die ausführlichere Demo mit Beispielen und einer Textanleitung in der gewählten Sprache. Die Medien kommen direkt von CopyBridge. [Kurzclip auf Deutsch](https://copybridge.org/promo/clip-de.mp4?v=2) · [Short clip in English](https://copybridge.org/promo/clip-en.mp4?v=2)

## Produktentscheidung

Der HTTPS-MVP aus PR #2 ist der Schnellmodus. CB-002 ergänzt den geschützten Modus anhand des QR-Profils. Die bewusste Freigabe besteht beim QR-Beitritt im Anzeigen beziehungsweise Scannen der Einladung. Im geschützten Modus geht die automatische kryptografische Bestätigung beider Seiten jedem Transfer voraus. [QR-Profil](docs/PROTECTED_PROFILE.md) · [Protokollanforderungen](docs/SECURITY_AND_PROTOCOL.md)

## Lokaler Betrieb

Docker und Compose ab 2.24.4 verwenden. Mit `docker compose up --build -d --wait` starten und auf demselben Gerät http://localhost:8080 öffnen. Diese lokale HTTP-Ausnahme bindet an Loopback. Abbau mit `docker compose down --volumes`.

Für HTTPS setzt der Betreiber HTTPS_ORIGIN auf den exakten Ursprung und kombiniert compose.yaml mit compose.proxy.yaml. Ein TLS-Proxy am internen ingress-Netz leitet den Original-Host weiter. App und Redis veröffentlichen dabei keine Ports. Die CI-Probe bindet an Loopback und verwendet ein vergängliches Testzertifikat.

## Bereitstellung

Änderungen gehen nach Review und bestandenen **HTTPS MVP acceptance**, **Protected QR acceptance** und **File transfer acceptance** aus dem Pull Request per Fast-Forward auf `main`. Der VPS prüft `main` alle 45 Sekunden und baut den App-Container aus dem übernommenen Commit. Bei einem reinen App-Wechsel laufen offene Redis-Sitzungen bis zu ihrer ursprünglichen Frist weiter. [Betriebs- und Abnahmeanleitung](docs/ABNAHME_UND_DEPLOYMENT.md) · [Öffentliche Readiness](https://copybridge.org/health/ready) · [Sitemap](https://copybridge.org/sitemap.xml)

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

## Mitwirkende

An CopyBridge haben drei Beteiligte gearbeitet. Die Commit-Historie nennt sie nicht vollständig: alle Commits laufen auf das GitHub-Konto des Betreibers, und Mitwirkende erscheinen nur über `Co-Authored-By`, das nicht von Anfang an gesetzt wurde. Deshalb hier die tatsächliche Aufteilung.

- **Christian Pittroff** — Produktentscheidungen, Betrieb des Dienstes, Erprobung auf eigenen Geräten.
- **OpenAI Codex** — der größte Teil der Anwendung, darunter HTTPS-MVP, Oberfläche, Rechtstexte, geschützter QR-Modus samt Krypto-Profil, integrierter QR-Scanner und Abnahmetests.
- **Claude (Anthropic)** — Aufträge und Spezifikationsarbeit, Review der Ergebnisse, Ausfallüberwachung, Log- und Speichergrenzen, Betriebsskripte.

## Lizenz

CopyBridge steht unter der GNU Affero General Public License, Version 3 oder später (`AGPL-3.0-or-later`). Der vollständige Lizenztext liegt in [`LICENSE`](LICENSE).

Erlaubt sind Nutzung, Änderung, Weitergabe und auch kommerzieller Betrieb. Wer CopyBridge verändert und die veränderte Fassung als Netzwerkdienst anbietet, muss den Nutzern dieses Dienstes den vollständigen Quelltext seiner Fassung unter derselben Lizenz zugänglich machen (Abschnitt 13 der AGPL). Die AGPL enthält außerdem eine ausdrückliche Patentlizenz der Mitwirkenden.

Die vor diesem Wechsel veröffentlichten Stände, darunter die Releases `v0.1.0` und `v0.2.0`, bleiben unter der GPL-2.0 erhältlich, unter der sie herausgegeben wurden. Rechteinhaber ist Christian Pittroff.

## Rechtliche Hinweise

Die Startseite verlinkt auf die zweisprachigen CopyBridge-Nutzungsbedingungen, die CopyBridge-Datenschutzerklärung und das PoW24-Impressum. Bei einem direkt geöffneten Einladungslink wartet der Beitritt bei ausstehender Zustimmung auf die Bestätigung im Hinweis auf der Startseite. Danach tritt CopyBridge automatisch bei. Die Zustimmung bleibt im Arbeitsspeicher der geöffneten Seite und gilt beim Wiederaufnehmen einer Schnellmodus-Sitzung im selben Tab weiter. Eine wartende Einladung bleibt ebenfalls im Arbeitsspeicher. Stand und Inhalt der Rechtstexte werden in `public/legal/` gepflegt.

## Als Web-App verwenden

Auf iPhone und iPad öffnet Safari die Installation über das Teilen-Menü. Wähle „Zu Home-Bildschirm hinzufügen“ und aktiviere „Als Web-App öffnen“, falls angeboten. In Chrome auf Android findest du die Installationsoption im Browsermenü. Die App startet mit eigenem Symbol. [Apple-Anleitung](https://support.apple.com/de-de/guide/iphone/iphea86e5236/ios) · [Chrome-Anleitung](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=de)

Der Service Worker speichert ausschließlich freigegebene statische Skripte, Stylesheets und Icons im Cache. Er versucht zuerst den Abruf vom Server und verwendet den Cache bei fehlgeschlagenem Netzabruf. Unter Android kann er sich schon vor der Installation der Web-App registrieren, damit die Übergabe aus dem Teilen-Menü auch beim ersten Öffnen funktioniert. Einladungsnavigationen, API-Anfragen, Dateientwürfe und Sitzungsinhalte bleiben außerhalb des Caches. Für Sitzungen ist eine Verbindung erforderlich.

## Web-Build für Capacitor

Nach `npm ci --ignore-scripts` erzeugt `npm run build:web` in `dist/` ein Web-Paket mit `index.html`, Modulen, Icons, Manifest und Rechtstexten. Der Build ist unabhängig vom öffentlichen Ursprung und kann später als `webDir` eines Capacitor-Projekts verwendet werden. Die Android-Dateiübergabe aus dem Teilen-Menü setzt die freigeschaltete Server-Web-App voraus. [Capacitor-Buildanleitung](https://capacitorjs.com/docs/v8/getting-started)

Für eine native App sind der HTTPS-API-Ursprung im API-Modul, die öffentlichen QR-Links und die Zwischenablage gezielt an die native Umgebung anzubinden. Der QR-Scanner braucht dort auch die Kamerafreigabe der jeweiligen Plattform. Der Browserbetrieb nutzt die bestehende Origin-Prüfung. Bei der späteren Anbindung bleiben Teilnehmer-Tokens im Arbeitsspeicher. [Capacitor-Konfiguration](https://capacitorjs.com/docs/v8/config) · [Capacitor-Zwischenablage](https://capacitorjs.com/docs/v8/apis/clipboard)

## Codeaufteilung

Der Browser-Einstieg in `public/app.js` steuert die Sitzung. `public/assets/` trennt API-Aufrufe und Anzeige. `src/server.js` behandelt HTTP-Anfragen, `src/Http/` listet die öffentlich ausgelieferten Dateien, und `src/Redis/` verwaltet die Verbindung zur Sitzungsspeicherung.

## Sicherheit und Grenzen

- Der Schnellcode hat 40 Zufallsbits. Redis verbraucht Einladungen atomar. Teilnehmer erhalten getrennte 256-Bit-Tokens, deren Hashes im Sitzungsdatensatz liegen. Tokens werden im Authorization-Header übertragen. Für die Wiederaufnahme des Schnellmodus speichert der Tab ausschließlich Sitzungskennung, Schnellmodus-Token und ursprüngliche Ablaufzeit. Sobald die App das Ende oder den Wechsel in den geschützten Modus erkennt, entfernt sie den Eintrag. Geschützte Tokens und Schlüssel bleiben im Arbeitsspeicher. Sitzungsantworten tragen `Cache-Control: no-store`.
- QR-Codes entstehen lokal mit `qrcode-generator@2.0.4` (MIT). Der Browser entfernt das Einladungsfragment beim Öffnen. Das geschützte Einladungsgeheimnis erreicht den Server nicht. Für den geschützten Modus trägt Redis ausschließlich öffentliche Schlüssel, Proofs, Zustelldaten und verschlüsselte Umschläge. Eine unbestätigte geschützte Sitzung verfällt nach höchstens 60 Sekunden nach der Redis-Uhr. Beim Neuladen oder Verwerfen der Seite gehen die Schlüssel sofort verloren. Wenn der Browser noch Code ausführen kann, versucht er, den Relay-Datensatz zu löschen. Andernfalls verfällt er zur ursprünglichen Frist. [Bibliothek und Lizenz](https://github.com/kazuhikoarase/qrcode-generator/tree/js2.0.4)
- Der Scanner lädt `qr@0.7.2` unter MIT-Lizenz aus derselben Origin. Er wertet Kamerabilder im Browser aus und verarbeitet nur Einladungs-URLs derselben Origin mit den App-Pfaden `/`, `/de/` oder `/en/`. Das geschützte Fragment bleibt im Arbeitsspeicher. [QR-Decoder und Lizenz](https://github.com/paulmillr/qr)
- Die ursprüngliche Frist gilt auch beim Neuladen, Einladen und Beitreten. Es gibt maximal 1000 gleichzeitige Sitzungen, 8192 UTF-8-Byte je Text, 32 Texte pro Gerät und insgesamt 64 Texte pro Sitzung. Pro Minute gelten global 360000 Anfragen, 2000 Sitzungsstarts und 1600 Beitrittsversuche sowie pro TCP-Gegenstelle 30 Sitzungsstarts und 60 Beitrittsversuche. Hinter einem Proxy teilen sich Nutzer dessen Kontingent. Behauptete Weiterleitungsheader haben keine Wirkung.
- Der Redis-Datensatz mit den Nachrichten und der zugehörige Eintrag im Kapazitätsindex verfallen zur ursprünglichen Sitzungsfrist. Beim Beenden entfernt Redis beide sowie die noch vorhandenen Einmalcode-Zuordnungen. Eine berechtigte Löschung funktioniert auch am Redis-Speicherlimit. Redis kann den freigegebenen Arbeitsspeicher für neue Sitzungen wiederverwenden.
- CopyBridge führt je UTC-Tag sechs Summen: Aufrufe der Startseite, gestartete Sitzungen, beigetretene Geräte, gesendete Texte, abgeschlossene Dateiübertragungen und vorzeitig gelöschte Sitzungen. Die Dateisumme steigt erst beim abgeschlossenen Upload und kennt weder Name noch Typ, Größe oder Modus; ohne freigeschalteten Dateikanal bleibt sie leer. Gespeichert wird nur die Zahl. Es gibt keine Kennung je Besucher, kein Cookie, keine Wiedererkennung und keinen Analysedienst. Sechs Schlüssel je Tag laufen nach 90 Tagen ab, der Speicherbedarf wächst also nicht mit der Zahl der Nutzer. Die Summen sind nicht über HTTP abrufbar. In einer Arbeitskopie des Repositorys zeigt sie `sh scripts/stats.sh [Tage]`, aufgerufen im Verzeichnis der Compose-Datei. Wer ohne Arbeitskopie bereitstellt, kann das Skript aus dem Git-Stand in die Shell leiten. Redis läuft ohne RDB und AOF: eine Auslieferung der App lässt die Summen stehen, ein Neustart von Redis setzt sie auf null.
- Die Browseroberfläche zeigt empfangene Texte als Text. Die Vorschau für PNG und JPEG öffnet sich erst auf Klick. Bei gesperrtem Clipboard-Zugriff markiert die Oberfläche den Text für das Gerätemenü. App und Redis verwenden keine persistierten Container-Logs. Redis arbeitet mit einem 768-MiB-Datenlimit im Arbeitsspeicher und ohne RDB, AOF, Slowlog und Crash-Diagnosen. Die Container deaktivieren Swap und Core-Dumps. Infrastruktur-Snapshots und die Konfiguration des vorgeschalteten Proxys gehören zur Betriebsprüfung.
