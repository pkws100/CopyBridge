# Entscheidungsvorlage für den manuellen Pilot

**Vorschlag zum Review, 4. Dezember 2026.** Der erste nutzbare Pilot braucht einen kameraunabhängigen Einstieg auf beiden Geräten. Der Code reserviert einen Gastplatz. Danach vergleichen beide Nutzer den vollständigen Fingerprint unabhängig, direkt nebeneinander oder über einen bereits vertrauenswürdigen Kanal. Bei einer Abweichung endet die Sitzung. QR ist eine zusätzliche Möglichkeit und erfordert weiterhin eine unabhängige starke Einladung.

## Was MSC4388 beiträgt

Der Matrix-Vorschlag trennt Rendezvous und Ende-zu-Ende-Kanal. Er kombiniert HPKE im Basismodus mit X25519, HKDF-SHA256 und ChaCha20-Poly1305 und verwendet für die Gegenrichtung ein Verfahren aus Oblivious HTTP. Das ist ein konkretes Gegenbeispiel zur Annahme, ein bidirektionaler Aufbau mit HPKE sei grundsätzlich undokumentiert. Der QR-Code überträgt den öffentlichen Schlüssel des anzeigenden Geräts. Die ergänzende zweistellige Prüfung setzt den QR-Schritt und die physische Situation des Login-Flows voraus. Überträgt man nur den kurzen Rendezvous-Code, fehlt dieser Authentifizierungsschritt. Eine Übernahme würde außerdem die vorgegebenen Algorithmen und das unabhängige QR-Geheimnis ändern. [MSC4388](https://github.com/matrix-org/matrix-spec-proposals/blob/main/proposals/4388-secure-qr-channel.md) · [RFC 9458 §4.4](https://www.rfc-editor.org/rfc/rfc9458.html#section-4.4)

## DEV-Versuch

Zwei isolierte Chromium-Kontexte verwenden den browsernativen, zuverlässigen und geordneten WebRTC-Datenkanal über SCTP/DTLS. Nur der Testtreiber vermittelt die SDP-Beschreibungen und vergibt einen Gastplatz für den manuell eingegebenen Code. Der Testtreiber veröffentlicht seine statischen Dateien ausschließlich an Loopback. Die Datei-Allowlist des Produktservers und der Docker-Build schließen die Testdateien aus. Es gibt keinen Aktivierungsschalter. [WebRTC Data Channels](https://www.rfc-editor.org/rfc/rfc8831.html) · [SDP-Zertifikatsfingerprints](https://www.rfc-editor.org/rfc/rfc8122.html)

Nach dem DTLS-Aufbau berechnet jeder Browser den SHA-256-Wert über die UTF-8-Kodierung eines festen JSON-Arrays aus Kennung, Version, Modus, Sitzungs-ID und den beiden rollenbezogenen SHA-256-Zertifikatsfingerprints. Die Darstellung enthält alle 256 Bit in 16 Vierergruppen. Diese Festlegung dient als überprüfbarer Vergleichsentwurf. Sie deckt die Zertifikate und den Sitzungskontext ab; sie bildet weder den vollständigen DTLS-Handshake noch die flüchtigen ECDHE-Schlüssel direkt ab.

| Ereignis | Wirkung am Endgerät |
|---|---|
| Code eingegeben, DTLS-Kanal offen | Nur Vergleich möglich. |
| Vollwert des anderen Geräts stimmt und Nutzer klickt | Eigene Freigabe wird über genau diesen Datenkanal mit Version, Sitzung, Rolle und Vergleichswert gesendet. |
| Freigabe der anderen Rolle auf demselben Kanal geprüft | Erst zusammen mit eigener Freigabe wird der Testsender aktiv. Empfang prüft dieselbe Bedingung. |
| Ablehnung, Vergleichsfehler, Kanalverlust oder Fristende | Kanal schließt, Text und Vergleichsanzeige werden geleert. Kein erneuter Beitritt im selben Testkontext. |

Der Prototyp akzeptiert je Richtung ausschließlich einen fest eingebauten synthetischen Text. Er belegt die Anwendungslogik und kann keine beliebigen Nutzdaten übernehmen. Reproduktion nach Installation von Python Playwright und Chromium: `python tests/dev-channel/check.py`. Der Test gibt einen Code in einem zweiten Browserkontext ein, prüft die einseitige Freigabe, Ablehnung und den fremden vollständigen Vergleichswert bei gleicher Sitzung und gleichem Gast, aber einem anderen echten Hostzertifikat. Eine unabhängige Python-Berechnung prüft den angezeigten Vollwert. Im Erfolgsfall vergleicht er beide empfangenen Zeichenfolgen einschließlich CR/LF, Unicode und Leerzeichen. Die DEV-Frist ist für diesen Zweig auf zwölf Sekunden verkürzt. Der reguläre Relay-Test in derselben CI prüft separat die echten 600 Sekunden.

## Entscheidung und verbleibende Gates

Über einen bereits unabhängig authentifizierten Kanal kann jede Seite eine bewusste Freigabe als geschützten Anwendungszustand mitteilen. Das benötigt keine zusätzliche selbst entwickelte Verschlüsselung. Die Integrität dieser Nachrichten ergibt sich aus DTLS. Gegen die unveränderte Spezifikation bleiben drei wesentliche Abweichungen:

1. Die Browser-API gibt keinen separaten, vom Benutzerklick abgeleiteten rollenbezogenen HMAC über den vollständigen CopyBridge-Handshake aus. Der Anwendungszustand ist auf dem Kanal geschützt, aber kein Nachweis nach dem bestehenden Wire-Profil.
2. Der Datenkanal transportiert Texte direkt. Redis kann den Zugriff auf diesen Datenpfad, die Nachrichtenzahl, das Datenvolumen sowie Ablauf und sofortigen Widerruf gegenüber einem manipulierten Client nicht durchsetzen. Der DEV-Timer prüft nur die beiden kooperierenden Browser. Unterschiedliche Netze können STUN/TURN erfordern; ein direkter Pfad kann Netzwerkadressen gegenüber dem Peer offenlegen.
3. Für QR fehlen hier Invite-Secret und getrennte Authentifizierungsproofs. Bei manuellem Vergleich bleibt die Zuverlässigkeit des vollständigen Abgleichs durch Menschen auf echten Geräten offen.

**Entscheidung:** Produktbeitritt und öffentliche Übertragung bleiben gesperrt. Die DEV-Ergebnisse rechtfertigen keine Änderung der Sicherheitsgates. Vor einer Übernahme braucht der Review ein konkret interoperables Kanalprofil für den vorgeschriebenen Relay-Datenpfad und eine ausdrückliche Bewertung der Freigabebindung. Danach bleiben Geräteabnahme auf iOS und Android mit Laptop, getrennte Netze, QR als zweiter Weg und unabhängige Sicherheitsprüfung erforderlich.
