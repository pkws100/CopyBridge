# Entscheidung zum QR-Pilot am 4. Dezember 2026

**Ergebnis: QR-Pairing bleibt gesperrt.** Für dieses Review wurde kein etabliertes Browserprofil gefunden, das sämtliche verbindlichen Anforderungen aus Abschnitt 2 der [Sicherheitsspezifikation](SECURITY_AND_PROTOCOL.md) erfüllt. Das Repo enthält weder eine eigene Handshake-Konstruktion noch eine neue Kryptobibliothek.

| Geprüfter Kandidat | Was er abdeckt | Konkreter Unterschied zum geforderten Profil |
|---|---|---|
| HPKE im PSK-Modus, @hpke/core 1.10.1 | Browser-WebCrypto, P-256, HKDF-SHA256 und AES-256-GCM. Das unabhängige QR-Geheimnis könnte als PSK eingehen. | Ein Senderkontext verschlüsselt für einen Empfängerkontext. RFC 9180 definiert weder eine beidseitige interaktive Schlüsselauthentifizierung noch den rollenbezogenen Freigabebeweis nach beiden Nutzeraktionen. Zwei HPKE-Kontexte, zusätzliche Exporter-Schlüssel und eigene Freigabenachrichten würden ein neues Anwendungsprotokoll bilden. |
| Noise NNpsk0, Revision 34; Noise Explorer mit WASM-Ausgabe | Ein unabhängiger PSK, flüchtiger DH-Austausch und getrennte Transportschlüssel sind Teil des Frameworks. Noise Explorer dokumentiert Tests gegen Cacophony-Vektoren. | Die Standard-DH-Funktionen in §12 sind 25519 und 448. Die PSK-Token mischen das Geheimnis in den Handshake; die projektspezifischen getrennten QR-HMACs und klickgebundenen HMAC-Freigaben sind kein Bestandteil des Musters. Ein zusätzliches Proof-Format wäre selbst zu spezifizieren. |
| TLS 1.3 mit externem PSK und DHE, RFC 8446 | PSK-Binder, authentifiziertes Transkript, Finished und bidirektionaler Record-Layer. | TLS_AES_256_GCM_SHA384 verwendet SHA-384. Der PSK-Binder und Finished haben festgelegte Bedeutungen und bilden nicht die zwei geforderten Paarungen von Invite-Proof und nach Nutzeraktion gebildetem Freigabe-Proof ab. Der gewöhnliche HTTPS-Browserkanal endet außerdem am Server. |

Quellen: [RFC 9180 §§5, 6, 9](https://www.rfc-editor.org/rfc/rfc9180.html), [hpke-js](https://github.com/dajiaji/hpke-js), [Noise §§7, 9, 12](https://noiseprotocol.org/noise.html), [Noise Explorer](https://github.com/SymbolicSoft/noiseexplorer), [RFC 8446 §§4.2.11, 4.4.4 und Anhang B.4](https://www.rfc-editor.org/rfc/rfc8446.html).

## Durchgeführter Bibliothekstest

Außerhalb der Anwendung wurde @hpke/core 1.10.1 mit Node 24 WebCrypto und als lokales Bundle in Headless Chromium ausgeführt. Quelle war der [öffentliche CFRG-Vektorsatz](https://github.com/cfrg/draft-irtf-cfrg-hpke/blob/master/test-vectors.json). SHA-256 der geprüften Datei: `61fc662f01996cd06d713dacf5e133167bd309a1f329442d53f1e21a47b3ede6`.

Auswahl: mode=1, kem_id=16, kdf_id=1, aead_id=2. Aus ikmR wurde das Empfängerschlüsselpaar mit der Bibliotheksfunktion deriveKeyPair abgeleitet. createRecipientContext erhielt enc, info, psk und psk_id aus dem Vektor. In beiden Laufzeiten lieferte open für alle 257 Ciphertexts mit zugehöriger AAD bytegenau den erwarteten Klartext. In Chromium wurde zusätzlich ein Bit der PSK invertiert. Ein neuer Empfängerkontext verwarf den ersten Ciphertext.

Die 257 Prüfungen belegen die getestete HPKE-Empfängerrichtung. Die Ablehnung des falschen Schlüssels ist ein Bibliothekstest. Auf Anwendungsebene gibt es keine Einladung und keinen zweiten bestätigten Teilnehmer. Falsche Einladung, beidseitige Freigabe sowie Hin- und Rücktransfer sind deshalb als **NOT RUN** geführt.

Eine Fortsetzung erfordert entweder ein bereits dokumentiertes vollständiges Profil mit passenden Interoperabilitätsvektoren oder eine fachlich geprüfte Änderung der verbindlichen Vorgaben zugunsten eines konkreten Standardprofils. Bis dahin lehnt der Relay jeden Beitritt sowie Handshake und Nachrichten ab.
