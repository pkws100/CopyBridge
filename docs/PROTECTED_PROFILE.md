# CopyBridge CB-002 · Protokoll des geschützten QR-Beitritts

Dieses Profil übernimmt die kanonische Rahmung und die kryptografischen Verfahren aus dem manuellen Entwicklungsprofil von CB-001. CB-002 verwendet ein unabhängiges QR-Einladungsgeheimnis und eine eigene Protokollkennung. Die Übereinstimmung der Implementierungen ist durch einen Testvektor prüfbar. Die unabhängige Sicherheitsprüfung steht aus; [die Prüfanfrage](REVIEW_REQUEST.md) nennt auf Englisch die Zusagen, die ausdrücklichen Nicht-Zusagen und die selbst gefundenen Schwachstellen. [Manuelles Ausgangsprofil](https://github.com/pkws100/CopyBridge/blob/codex/cb-001-mvp/docs/DEV_RELAY_PROFIL.md) · [Web Cryptography API](https://www.w3.org/TR/webcrypto-1/)

## Einladungen und Schlüssel

Starter und Beitretender erzeugen je ein flüchtiges ECDH-P-256-Schlüsselpaar. Der private Schlüssel ist in Web Crypto nicht exportierbar. Der Starter erzeugt zusätzlich 32 unabhängige Zufallsbytes mit `crypto.getRandomValues`. Die öffentlichen Schlüssel, Rollen und Sitzungskennung sind Bestandteile des bestätigten Transkripts. Die Rendezvous-Kennung dient beim Beitritt zur Zuordnung der Einladung. Das Einladungsgeheimnis wird ausschließlich über das URL-Fragment im QR-Code oder kopierten Link weitergegeben. Beim Öffnen des Links entfernt der Browser das Fragment sofort aus der Adresszeile. Der Scanner in der Web-App prüft die Origin und den App-Pfad des decodierten Links und liest das Fragment direkt im Arbeitsspeicher aus.

Vor der Ableitung prüfen beide Seiten ihren eigenen öffentlichen Schlüssel gegen den lokal erzeugten Schlüssel. Sie verwerfen identische öffentliche Schlüssel und importieren den Punkt der Gegenstelle mit Web Crypto. Die Geräte veröffentlichen zuerst ihre QR-Proofs. Jede Seite veröffentlicht die Schlüsselbestätigung erst nach gültigem QR-Proof der Gegenstelle. Vor Senden und Anzeigen von Text müssen sowohl die eigene Schlüsselbestätigung als auch die kryptografisch geprüfte Gegenbestätigung vorliegen.

Redis bemisst die Frist für das Pairing mit seiner eigenen Uhr. Der bestätigte Beitritt muss innerhalb von 60 Sekunden und vor der ursprünglichen Sitzungsfrist zustande kommen. Die Clients prüfen die vom Relay gemeldete Frist auf gültiges Format, Konsistenz und Bindung an die Sitzungsfrist. Ein lokaler Timer begrenzt zusätzlich die Wartezeit. Für die Anfragen beim geschützten Beitritt und bei der Schlüsselbestätigung gilt ein Timeout von sechs Sekunden mit `AbortController`.

Der Nutzer gibt die Teilnahme bewusst frei, indem der Starter die Einladung anzeigt und das zweite Gerät diese Einladung scannt oder den gezielt übergebenen Link öffnet. Ein weiterer Dialog gehört nicht zur Bedienung. Die automatische Schlüsselbestätigung bleibt verpflichtend. Die Auslegung der Nutzerfreigabe nach Abschnitt 5 von CB-002 bleibt Teil des unabhängigen Sicherheitsreviews.

## Kanonische Bytes

`F(a, b, …)` verkettet die Felder. Ein Feld besteht aus einer 32-Bit-Länge in Netzwerkbytefolge, unmittelbar gefolgt von genau so vielen UTF-8-Bytes. Bei Hexwerten gehören die kleingeschriebenen ASCII-Hexzeichen in das Feld. Öffentliche Schlüssel stehen als unkomprimierte SEC1-Punkte mit 65 Bytes vor der Hexkodierung im Transkript. Die Sitzungskennung ist hexkodiert und 16 Bytes lang, das Einladungsgeheimnis ist im Fragment hexkodiert und 32 Bytes lang.

| Größe | Exakter Inhalt |
|---|---|
| Version und Suite | `V = CopyBridge/protected-qr-v1`, `S = P256/HKDF-SHA256/HMAC-SHA256/AES256GCM` |
| Transkript | `T = F(V, qr, S, sessionId, host, hostPublicHex, guest, guestPublicHex)` |
| Transkripthash | `H = SHA-256(T)`, `hex(H)` ist die kleingeschriebene Hexdarstellung |
| QR-Proof | `HMAC-SHA256(inviteSecretBytes, F(V, qr-auth, sender, hex(H)))` |
| Schlüsselableitung | `HKDF-SHA256(IKM = ECDH-Shared-Secret, Salt = H, Info = F(V, purpose, sender), Länge = 32)` |
| Schlüsseltrennung | `purpose = confirmation` oder `traffic`, `sender = host` oder `guest` |
| Schlüsselbestätigung | `HMAC-SHA256(confirmationKey, F(V, key-confirmed, sender, hex(H)))` |
| Nachrichten-IV | Sequenznummer als 96-Bit-Ganzzahl in Netzwerkbytefolge, je Richtung ab 1 und bis 32 |
| AAD | `F(V, text, sessionId, hex(H), sender, dezimaleSequenz)` |
| Nachrichtenumschlag | `base64url(AES-256-GCM(trafficKey, IV, AAD, UTF-8-Text))`, inklusive angehängtem 128-Bit-Tag |

QR-Proof und Schlüsselbestätigung verwenden je 64 kleingeschriebene Hexzeichen. Der Nachrichtenumschlag verwendet das RFC-4648-Base64url-Alphabet mit kanonischen Nullbits und ohne Padding. Der Klartext umfasst 1 bis 8192 UTF-8-Bytes. Netzumschläge enthalten damit 23 bis 10944 Base64url-Zeichen. Die Kodierung erhält Unicode, CR/LF und einen vorhandenen UTF-8-BOM als Bestandteil des Textes. Fehler bei Schlüsseln, Proofs, Sequenz oder Entschlüsselung beenden den geschützten Clientablauf. [RFC 4648](https://www.rfc-editor.org/rfc/rfc4648.html#section-5) · [WHATWG Encoding Standard](https://encoding.spec.whatwg.org/#interface-textdecoder)

Der Client reserviert eine Sende-Sequenz vor der Verschlüsselung. Bei einem Wiederholungsversuch wäre nur derselbe fertig verschlüsselte Umschlag zulässig. Die Schlüssel und Richtungszähler einer geschützten Sitzung bleiben im Arbeitsspeicher. Eine neu geladene Seite kann diesen Kontext nicht wiederverwenden.

Bleibt die Seite beim App-Wechsel oder während einer Browserpause im Speicher, behält sie Schlüssel und beide Richtungszähler. Die Seite pausiert weitere Statusabfragen im Hintergrund. Beim Zurückkehren prüft sie dieselbe Sitzung und ihre ursprüngliche Frist vor dem nächsten Versand. Ein vorübergehender Transportfehler beim Lesen kann erneut abgefragt werden. Fehler bei der Authentifizierung oder Protokollprüfung beenden die Sitzung weiterhin. Schreibanfragen mit unklarem Ausgang werden nicht erneut gesendet. Beim Verlust des Browserzustands verfällt ein verbliebener Relay-Datensatz spätestens zu seiner ursprünglichen Frist.

## Unabhängiger Testvektor

`tests/protected-profile/reference.py` reproduziert `vector.json` mit Python und OpenSSL über `cryptography`. Die Testskalare 1 und 2 sowie das Test-Einladungsgeheimnis sind öffentlich und kommen nur in der Testumgebung zum Einsatz. `tests/protected-profile/check.py` führt dasselbe Profil mit dem ausgelieferten Browsermodul und Chromium-WebCrypto aus. Beide Rollen müssen QR-Proofs, Bestätigungen und Umschläge für zwei aufeinanderfolgende Nachrichten bitgenau reproduzieren sowie den jeweiligen Gegenverkehr unverändert entschlüsseln. Der Browserteil prüft außerdem falsche und reflektierte Proofs, Reihenfolge, Wiederholungen, ungültige Kurvenpunkte, die Nachrichtenlänge und eine neue Schlüsselvereinbarung.

```sh
python -m pip install cryptography==50.0.0 playwright==1.56.0
python -m playwright install chromium
python tests/protected-profile/reference.py
python tests/protected-profile/check.py
```

Der kryptografische Vektor prüft den Bytevertrag. Einsatzgrenzen wie ausgeliefertes JavaScript, Browser und Gegenstelle bleiben Teil des Bedrohungsmodells. Ein Betreiber, der das ausgelieferte JavaScript austauschen kann, kann Klartext und Schlüssel abgreifen. [Sicherheitsanforderungen](SECURITY_AND_PROTOCOL.md)
