# CopyBridge · Dateien und Bilder

Dieses Profil ergänzt den Text-MVP um einen optionalen Dateikanal. `COPYBRIDGE_FILES` ist standardmäßig `0`. Für die reguläre Freigabe stehen Geräteabnahme und unabhängiges Review aus. Verwende im Pilottest Beispieldateien.

## Bedienung und Grenzen

In einer verbundenen Sitzung wählst du eine Datei oder ein Foto aus und bestätigst **Datei senden**. Auf dem Desktop stehen auch Ablegen und bewusstes Einfügen eines Bildes zur Verfügung. Am Ziel öffnet **Bild öffnen** eine lokale Vorschau für PNG und JPEG. **Speichern** liefert die Originalbytes, auch wenn keine Vorschau verfügbar ist. Unterstützte Browser bieten zusätzlich System-**Teilen** und **Bild kopieren** für geeignete PNGs an.

Eine Datei umfasst 1 bis 5.000.000 Byte. Pro Sitzung sind höchstens zwei Abschlüsse und eine laufende Reservierung möglich. Ein abgebrochener Versuch belegt keinen der zwei Plätze, verbraucht aber eine Sequenznummer. Jede Rolle hat maximal 32 Reservierungsversuche. Alle Geräte müssen Dateiprofil 1 unterstützen. Empfänger im Schnellmodus sind die anderen Geräte, die zum Zeitpunkt des erfolgreichen Uploadabschlusses verbunden waren. Ein späterer Beitritt gewährt keinen Zugriff auf ältere Dateien.

## Übergabe aus dem Android-Teilen-Menü

Bei aktivem Dateikanal enthält das Manifest ein Share Target für installierte Browser-Web-Apps. Der Service Worker verarbeitet genau einen Multipart-Dateianhang für `/share-target/` lokal und ignoriert eine mitgelieferte Bildunterschrift. Er puffert Eingangsdaten ausschließlich im Arbeitsspeicher, hält einen ausstehenden Entwurf höchstens 45 Sekunden und verwendet den Cache weiterhin nur für freigegebene statische Dateien. Die Übernahme ist an ein bereits verbundenes Sitzungsfenster gebunden. Bei mehreren offenen Fenstern oder unbekannter Request-Herkunft bestätigt der Nutzer die Übernahme im gewünschten Fenster. Erst **Datei senden** startet den bereits bestehenden Dateitransfer.

Die lokale Antwort `204` hält das aktuelle Sitzungsdokument bei einer WebAPK-Navigation offen. Der Reverse Proxy braucht auf dem kanonischen HTTPS-Host zusätzlich die exakte Location `/share-target/` mit `return 204` und ohne Weiterleitung oder Zugriffsprotokoll. Damit übernimmt der Relay den Anhang auch bei fehlendem Service Worker nicht. In diesem Rückfall kann der Browser bereits Daten an den TLS-Endpunkt gesendet haben, bevor die Ablehnung eintrifft. [Referenzkonfiguration](../tests/files-nginx.conf)

## Authentifizierter Binärkanal

Alle Routen liegen unter `/api/v1/sessions/:id/files` und verwenden den existierenden Bearer-Token- und Origin-Vertrag. Die autorisierte Zustandsantwort meldet `fileTransfer: true`, sobald der Dateikanal auf der Instanz aktiv und die Sitzung verbunden ist. Der Relay prüft Sitzung, Rolle und absolute Frist atomar. Im geschützten Modus dürfen nur die beiden geschützten Teilnehmer nach vollständiger Bestätigung auf den Dateikanal zugreifen. Der Browser prüft den Peer vor dem Registrieren der Dateifunktion.

| Methode und Zusatzpfad | Verhalten |
| --- | --- |
| `POST /capability` | Meldet mit dem leeren JSON-Objekt `{}` Unterstützung für Dateiprofil 1 für den aktuellen Teilnehmer. |
| `GET` | Liefert `ready`, `busy`, `role`, `remaining` und bis zu zwei abgeschlossene Deskriptoren `{id, role, index, size}` in Abschlussreihenfolge. Enthält eigene Versandbestätigungen für die Auflösung eines verlorenen Upload-Ergebnisses. |
| `POST` | Reserviert `{size}` Wire-Bytes und liefert die Datei-ID, Rolle, Sequenz und Uploadfrist. |
| `PUT /:fileId` | Beansprucht die Reservierung einmalig und übernimmt `application/octet-stream` erst nach vollständiger Prüfung des Uploads. |
| `GET /:fileId` | Liefert nur an einen vorgesehenen Empfänger den vollständigen Binärwert. |
| `DELETE /:fileId` | Entfernt die ausstehende Reservierung des Senders. Ein bereits abgeschlossener Upload liefert `409`. |

Die Listen enthalten lediglich Zustelldaten. Bei verlorenem Upload-Status prüft der Client die Liste und klärt die Reservierung, bevor er einen neuen Versuch zulässt. Er wiederholt keinen PUT mit derselben Sequenz. Die HTTP-Binärantwort hat einen generischen Namen, `Cache-Control: no-store` und `Content-Disposition: attachment`. Die Web-App hält empfangene Dateidaten im Arbeitsspeicher der Seite. Ein gültiger Schnellmodus-Tab kann nach Neuladen die ihm zugeordneten Dateien aus Redis erneut abrufen. Eine geschützte Sitzung braucht nach Verlust des Browserzustands ein neues Pairing.

## Dateirahmen und Ende-zu-Ende-Verschlüsselung

Der Klartext ist eine 32-Bit-Metadatenlänge in Netzwerkbytefolge, gefolgt von höchstens 1024 Byte UTF-8-JSON `{name,type,size}` und genau `size` unveränderten Dateibytes. `size` ist eine ganze Zahl. Der Empfänger prüft Länge, Typ und Namensgrenzen und ersetzt ungeeignete Zeichen im lokalen Downloadnamen. Der Schnellmodus sendet diesen Rahmen über HTTPS. Im geschützten Modus ist der gesamte Rahmen der AES-GCM-Klartext.

Das Dateiprofil übernimmt den ECDH-Kontext und die kanonische Funktion `F` aus dem [geschützten Textprofil](PROTECTED_PROFILE.md). Für jede Senderrolle wird ein eigener AES-GCM-256-Schlüssel mit HKDF-SHA-256 abgeleitet. Das Salz ist der Transkripthash, die Info ist `F(CopyBridge/protected-qr-v1, file-traffic, Senderrolle)`. Zusatzdaten sind `F(CopyBridge/protected-file-v1, file, Sitzungs-ID, Transkripthash-Hex, Senderrolle, Datei-ID, dezimale Sequenz)`. Der 96-Bit-IV kodiert die jeweilige Dateisequenz in Netzwerkbytefolge. Das Anhängen des 128-Bit-Tags ergibt höchstens 5.001.044 Wire-Bytes. Der Empfänger akzeptiert je Richtung ausschließlich steigende Sequenzen. Abgebrochene Reservierungen können Lücken erzeugen. Fehler an Umschlag oder Klartextrahmen beenden den geschützten Clientablauf. Der Relay sieht Rollen, zufällige IDs, Reihenfolge, Wire-Größe und Zustellzeit. Wer das ausgelieferte JavaScript austauschen kann, kann weiterhin Klartext und Schlüssel abgreifen.

## Speicher, Proxy und Abnahme

Node lässt höchstens vier Uploads und zwölf Downloads gleichzeitig zu und setzt eine harte Transferfrist von bis zu 120 Sekunden innerhalb der ursprünglichen Sitzungsfrist. Feste Längen und Grenzen werden vor und beim Lesen geprüft. Teilkörper bleiben im Arbeitsspeicher der Anwendung. Redis übernimmt nur vollständige Binärwerte im bestehenden Sitzungs-Hash. Die Kapazitätsreservierungen laufen spätestens mit der Sitzung ab, das globale Budget beträgt 64 MiB. Bei der Zulassung bleibt ein Speicherpuffer für den Textbetrieb. Abbruch, Session-DELETE und Redis-Ablauf entfernen Reservierungen sowie zugehörige Dateidaten. Server, Redis und Browser schließen aktive Transfers nach Möglichkeit beim Beenden und verhindern neue Abrufe ab Frist. Die Zusage bezieht sich auf Zugriff und Datensätze, nicht auf physisches Überschreiben des RAM oder auf bereits gespeicherte Kopien bei Teilnehmern.

Je Sitzung sind höchstens drei gleichzeitige Downloads und je Teilnehmer höchstens einer erlaubt. Vor dem Lesen aus Redis gelten zusätzliche Byte-Grenzen von 16 MiB je Empfänger und 192 MiB insgesamt je UTC-Minute. Die Empfängerzähler gehören zur Sitzung und verfallen spätestens zu ihrer ursprünglichen Frist. Die globale Summe verzeichnet lediglich die für Downloads freigegebene Bytezahl innerhalb einer Minute.

Für den Produktivproxy ist die Datei-Location in [der isolierten Nginx-Konfiguration](../tests/files-nginx.conf) die Referenz. Verwende denselben internen App-Upstream und denselben Host wie für den Textdienst. Prüfe für den Dateipfad `client_max_body_size 5001044`, Upstream-HTTP/1.1, ausgeschalteten Request- und Response-Puffer, deaktivierten Cache und keine Proxy-Tempdateien. Stelle sicher, dass weder Body noch Sitzungs- oder Datei-IDs in Logs, Diagnoseaufzeichnungen, Festplattenpuffern oder Backups landen. Prüfe Swap, Dumps und Infrastruktur-Snapshots. Text und Dateikanal bleiben privat zum Proxy. [Nginx-Proxy-Direktiven](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_request_buffering)

Der Workflow **File transfer acceptance** startet die freigeschaltete Testinstanz nur auf TLS-Loopback mit isoliertem Redis. Lokal kann man dieselbe Instanz über `compose.yaml`, `compose.proxy.yaml` und `tests/files.compose.yaml` starten. Dazu setzt man `HTTPS_ORIGIN` auf `https://localhost:18443` und `TEST_TLS_PEM` auf eine kombinierte Schlüssel- und Zertifikatsdatei für `localhost`. Für den Python-Test gibt `CB_TEST_TLS_CERT` nur das öffentliche Prüf-Zertifikat an. Die Text-Abläufe bleiben in ihren bisherigen Abnahmen. Auf physischen Geräten prüft der Betreiber Windows mit iPhone und Android einschließlich System-Teilen, Speichern, PNG-Kopieren und Abbruch auf langsamer Verbindung.
