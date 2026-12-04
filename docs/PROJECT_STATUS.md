# CB-001 · Review-Stand vom 4. Dezember 2026

Basis: main e713af8. Getesteter Anwendungsstand: cf391e1. Für den QR-Pilot sind Beitritt und Textübertragung gesperrt. Der [Protokollentscheid](QR_PROTOKOLLPRUEFUNG.md) dokumentiert drei geprüfte Standards und den HPKE-Vektortest. Der Review-Stand erfüllt die funktionale MVP-Abnahme noch nicht.

## Nachweise

- Lokal: Node 24.22.3, Redis 8.2.3 ohne Persistenz, zwei isolierte Chromium-Kontexte. tests/reservation.py und tests/access.py bestanden. Ein bekannter gültiger Code und zeitgleiche Join-Aufrufe erhalten 403. Das Teilnehmer-Token einer anderen Sitzung erhält 401. Beenden widerruft das Host-Token.
- Der frühere Stand 669fd23 bestand tests/expiry.py mit realen 600 Sekunden unter Polling. Damals geprüfter Gastbeitritt und Widerruf durch den Gast sind historische Ergebnisse. In cf391e1 ist der Gastbeitritt gesperrt.
- Docker Compose config, Build und Start mit Healthchecks gelangen bereits im [ersten GitHub-Actions-Lauf](https://github.com/pkws100/CopyBridge/actions/runs/47344471203). Der nachfolgende Browser-Installationsschritt scheiterte auf Ubuntu 26.04. Der [Lauf für cf391e1 auf Ubuntu 24.04](https://github.com/pkws100/CopyBridge/actions/runs/47345044601) enthält die Docker-, Browser-, Zugriffs- und Ablaufprüfungen.

## Abnahmematrix

PASS bezeichnet hier nur vollständig belegte Zeilen. Bei NOT RUN sind bislang geprüfte Teilaspekte in der letzten Spalte genannt.

| ID | Ergebnis | Beleg oder offene Teilprüfung |
|---|---|---|
| A01 | PASS | GitHub Actions hat den sauberen Checkout mit Compose gebaut und die Dienste bis healthy gestartet; UI separat in Chromium geprüft. |
| A02 | NOT RUN | QR-Pairing gesperrt. |
| A03 | NOT RUN | Manuelles Pairing gesperrt; UI und direkte API-Ablehnung geprüft. |
| A04 | NOT RUN | Nachrichtentransport gesperrt. |
| A05 | NOT RUN | Clipboard-Flow fehlt. |
| A06 | NOT RUN | Reale 600-s-Deadline und Tokenablehnung nachgewiesen; vollständige Redis-Key-Inspektion und Sende-Fall offen. |
| A07 | NOT RUN | Host-Widerruf geprüft; aktive Gast- und Sende-Races offen. |
| A08 | NOT RUN | Gleichzeitige Codebeitritte werden abgewiesen; zugelassener QR-Gast fehlt. |
| A09 | NOT RUN | Fremde Tokens und Nachrichten vor Pairing abgewiesen; aktive gepaarte Rollen offen. |
| A10 | NOT RUN | Last- und Limitabnahme offen. |
| A11 | NOT RUN | Netz-, Speicher- und Loginspektion für Nutzdaten offen. |
| A12 | NOT RUN | Falsche PSK nur isoliert in der HPKE-Bibliothek geprüft. |
| A13 | NOT RUN | Kein aktiver Nachrichtentransport. |
| A14 | NOT RUN | Keine produktiven Richtungskeys. |
| A15 | NOT RUN | Vollständiger Browser-Sicherheitstest offen. |
| A16 | NOT RUN | Kapazitätsgrenzen offen. |
| A17 | NOT RUN | Redis-Ausfall und Wiederanlauf offen. |
| A18 | NOT RUN | Vollständige Containerabnahme offen. |
| A19 | NOT RUN | QR- und Cacheprüfung offen. |
| A20 | NOT RUN | Hintergrund-/Offline-Fluss offen. |
| A21 | NOT RUN | Öffentlicher TLS-Proxy und Geräteansichten offen. |
| A22 | NOT RUN | 40-Client-Lasttest offen. |
| A23 | NOT RUN | Reale Endgeräte und unterschiedliche Netze offen. |

Unabhängige Sicherheitsprüfung, Datenschutz-/Betriebsprüfung, Lizenzentscheidung und Markenprüfung sind offen. Der Entwurfs-PR dient ausschließlich dem Review.

Der [Entscheidungsentwurf zum manuellen Pilot](MANUELLER_PILOT_ENTSCHEID.md) und die isolierte Browser-Fixture unter tests/dev-channel prüfen den vollständigen unabhängigen Vergleich und die anschließenden Freigaben auf einem nativen DTLS-Kanal. Der Produktstatus der Abnahmematrix bleibt offen.

Der [manuelle Relay-Profilentwurf](DEV_RELAY_PROFIL.md) enthält den Test-only-Datenpfad, seine festen Byteformate und den unabhängig erzeugten Referenzvektor. Lokal bestanden am 4. Dezember 2026 mit Node, Redis 8.2.3, Chromium und Python cryptography 50.0.0: Vektorvergleich beider Rollen, manueller Beitritt, einseitige Sperre, Vergleichsfehler, beidseitige HMAC-Freigabe, verschlüsselter Hin-/Rücktransfer, Größen-/Anzahlprüfung und vorzeitiger Widerruf. Die öffentliche Produktabnahme bleibt ausstehend.

Geräteabnahme vorbereitet: [isolierte mTLS-Option und manueller Ablauf](../tests/device-pilot/README.md). Der zusätzliche Test tests/relay-profile/filled.py prüft die Originalfrist einer gefüllten Sitzung bei laufendem Polling, beide Tokens nach Ablauf, Seitenneuladen mit frischen Sitzungsschlüsseln sowie Clipboard-Klick und markierten manuellen Fallback. Der unabhängige Review und der Versuch auf iPhone und Laptop sind gesonderte Freigabeschritte.
