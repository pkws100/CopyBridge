# Geschützte Internet-Geräteabnahme auf Debian

Review-Handoff für den ausgewählten Namen **cc.pow24.org**. Die private Windows-Abnahme verwendet weiter ihre eigene Compose-Datei. Das zusätzliche Overlay verwendet HAProxy 3.2 LTS im TCP-Modus. HAProxy transportiert die verschlüsselte Verbindung unverändert. Der vorhandene Node-Listener ist der TLS-Endpunkt und kontrolliert TLS 1.3, Client-CA, die beiden exakten SHA-256-Blattfingerprints, HTTP-Host und bei POST die Origin. Weitergeleitete Zertifikatsheader haben keine Berechtigungswirkung. Vor der Geräteaufnahme werden keinerlei Inhalte ausgeliefert: Ein Client ohne Zertifikat scheitert beim TLS-Handshake; ein dritter, von derselben CA signierter Client erhält HTTP 403. Das Serverzertifikat ist beim TLS-Verbindungsaufbau sichtbar. [HAProxy-Versionen](https://www.haproxy.org/) · [HAProxy-3.2-Konfigurationsreferenz](https://docs.haproxy.org/3.2/configuration.html#4-mode) · [Compose-Mergeregeln ab 2.24.4](https://docs.docker.com/reference/compose-file/merge/#replace-value)

Nur der Proxy erhält einen veröffentlichten TCP-Port. App und Redis liegen ausschließlich in internen Netzen; der Proxy erreicht Redis nicht. Beide Listener enden nach spätestens 20 Minuten regulärem Lauf. Der Vordergrundbetrieb baut anschließend den gesamten projektspezifischen Stack ab. Alle drei Dienste verwenden deaktiviertes Docker-Logging. Der Browser erlaubt für diese Probe nur die vorgegebenen synthetischen Texte. Keine Telemetrie und keine externen Browserressourcen.

## Vorbedingungen pro Runde

- Reviewentscheidung für den exakten SHA, authentifizierte Bedienung durch den Serverhalter, Docker Engine mit Compose mindestens 2.24.4. Host und Projektzuordnung, beabsichtigten DNS-Zustand und tatsächlich freien TCP-Port 443 vor Ort erneut prüfen. Ein früherer Portcheck ist keine Reservierung. Firewall und Erreichbarkeit sind gesonderte Betreiberentscheidungen.
- Ein separat bereitgestelltes gültiges öffentlich vertrauenswürdiges **Serverzertifikat** für cc.pow24.org mit vollständiger Zwischenzertifikatskette und passendem privaten Schlüssel. Der Stack betreibt keinen ACME-Client und veröffentlicht keinen Port 80. Domainbesitz, Zertifikat und DNS wurden hier nicht geprüft.
- Außerhalb des Checkouts ein nur für diese Runde bestimmtes Serververzeichnis mit genau fünf regulären Dateien bereitstellen: server.pem (Serverblatt zuerst, danach Intermediate-Kette), server.key, clients-ca.pem (ausschließlich private Runden-CA), laptop.pem und phone.pem (öffentliche Blätter). Nicht das öffentliche CA-Bundle als Client-CA einsetzen. Die vom Windows-Rundenhelfer erzeugten lokalen Serverdateien sind für die Internetprobe durch das passende Serverpaar zu ersetzen. Die vorhandene IP-SAN-Prüfung der LAN-Anleitung eignet sich nicht als Nachweis für den DNS-Namen. Allgemeine Prüfung mit `openssl x509 -in server.pem -checkhost cc.pow24.org -noout` ergänzen; auf erfolgreichen Hostnamenvergleich, Gültigkeit, vollständige Vertrauenskette und übereinstimmenden öffentlichen Schlüssel achten. Den Schlüssel nicht ausgeben.
- Der reguläre Containerbenutzer (UID 1000 im geprüften App-Image) benötigt Leserecht auf server.key. Prüfmaterial, CA-Signaturschlüssel, private Clientschlüssel, PKCS#12-Dateien und Passwörter gehören nicht in den Container-Mount. Vertrauenskette und importierte Identitäten vorab auf beiden Geräten kontrollieren. Für den Server sollte das vorhandene öffentliche Browservertrauen genügen; die private Runden-CA ist für die Verifikation der **Client**-Zertifikate am Listener vorgesehen.
- Runde 1: nur Windows und iPhone enrolieren. Runde 2 erst nach vollständigem Abbau: neue Runden-CA, neue Windows- und Samsung-Identitäten, Austausch beider Pins und frisches Redis. [Geräteablauf und Rückbau der Clientidentitäten](../WINDOWS.md)

## Befehle für den Betreiber nach Freigabe

Im ausgecheckten PR-Stand unter tests/device-pilot. Werte ausschließlich auf dem Zielhost setzen. Ohne explizite Änderung ist der Edge-Port nur an Loopback gebunden.

```sh
export PILOT_BIND_IP=127.0.0.1  # Interpolation der LAN-Basisdatei; deren Port wird entfernt
export PILOT_IDENTITY_DIR=/absoluter/pfad/zum/geschuetzten/rundenverzeichnis
dc() { docker compose -p copybridge-edge-acceptance -f compose.yaml -f edge/compose.yaml "$@"; }
dc config --quiet
dc pull redis edge
dc build pilot
```

Erst für das separat freigegebene Zeitfenster die konkrete zugewiesene Host-IPv4 in CB_EDGE_IP und 443 in CB_EDGE_PORT setzen. Den effektiven Port, die internen Netze und die Mounts in `dc config` kontrollieren. Der einzige Hostport gehört zu edge; pilot und redis dürfen keine Hostports haben. Vorhandene Container desselben Projekts zunächst identifizieren. Ein späterer Start erfolgt interaktiv und beaufsichtigt:

```sh
export CB_EDGE_IP CB_EDGE_PORT
( set -eu
  test -n "${CB_EDGE_IP:-}" && test "$CB_EDGE_IP" != 0.0.0.0
  test "${CB_EDGE_PORT:-}" = 443
  test -z "$(dc ps -aq)"
  trap 'dc down --volumes' EXIT
  trap 'exit 1' HUP INT TERM
  dc up --abort-on-container-exit --exit-code-from pilot
)
```

Nach aufgebautem TLS mit dem exakten Host und **vor** Nutztext zuerst anonymen Zugriff und eine nicht zugelassene Identität prüfen; beide müssen abgewiesen werden. Dann ausschließlich mit dem eingeschriebenen Paar /peer.html öffnen und den Geräteablauf durchführen. Nach Ende `dc ps -aq`, Portfreigabe, Entfernung der Projektnetze und Rückbau der privaten Clientidentitäten prüfen. Nach Hostabsturz bzw. unterbrochenem Abbau nur das identifizierte Projekt aufräumen. Eine neue Runde beginnt mit frischer Testdatenbank.

## CI-Nachweis und Grenzen

Die CI verwendet das bestehende kurzlebige Loopback-Testzertifikat und verbindet sich ausschließlich zu 127.0.0.1; der HTTP-Host ist der geplante Name. Sie prüft die tatsächlich gestartete Compose-Topologie, die Syntax mit dem per Digest fixierten HAProxy, beide berechtigten Geräteidentitäten, Zurückweisung anonymer Clients, eines dritten CA-signierten Zertifikats mit behaupteter Headeridentität, falschen Hosts und falscher POST-Origin. Anschließend kontrolliert sie den Abbau. Der Test kontaktiert weder den vorgesehenen DNS-Namen noch den VPS. Er ersetzt keine Prüfung der öffentlichen Zertifikatskette, des realen Netzes oder der Endgeräte.

Für eine Installation ohne vorhandenes Serverzertifikat übernimmt der separate [Certbot-Job mit geprüftem Rundensnapshot](acme/README.md) die Ausstellung und Erneuerung. Er ersetzt die manuelle Bereitstellung des Serverpaars in den obigen Vorbedingungen.
