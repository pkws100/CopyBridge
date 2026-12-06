# Codex-Auftrag CB-002 — Zwei Modi: Schnellmodus und geschützter Modus

**Priorität:** P1 · **Status:** bereit zur Implementierung · **Ziel:** Ende-zu-Ende-Verschlüsselung für den QR-Beitritt, ohne den bestehenden Codebeitritt zu verändern oder die Bedienung zu verlangsamen.

Lies vor der Implementierung `AGENTS.md`, `README.md`, `docs/SECURITY_AND_PROTOCOL.md` und `docs/PROJECT_STATUS.md`. Dieser Auftrag ergänzt `docs/CODEX_AUFTRAG_MVP.md`; er ersetzt ihn nicht.

## 1. Produktentscheidung

CopyBridge erhält zwei Modi, die der Nutzer nicht konfiguriert, sondern durch seine Beitrittsart wählt:

| | **Schnellmodus** | **Geschützter Modus** |
|---|---|---|
| Beitritt | achtstelliger Code, zwei Vierergruppen | QR-Code oder Einladungslink |
| Verschlüsselung | nur Transport (HTTPS) | Ende-zu-Ende |
| Server kann mitlesen | **ja** | nein |
| Geräte je Sitzung | bis vier | zwei |
| Wiederaufnahme nach Neuladen | ja, wie heute | nein, siehe 4.4 |
| Gedacht für | Links, Konfigurationszeilen, Notizen | Zugangsdaten und Vertrauliches |

Der Schnellmodus ist das heutige Verhalten. Er bleibt vollständig erhalten und wird **nicht** umgebaut. Der geschützte Modus kommt hinzu.

## 2. Oberste Randbedingung: die Bedienung

Diese Anforderung hat denselben Rang wie die Sicherheitsanforderungen und ist bei Zielkonflikten ausdrücklich zu melden, nicht einseitig zu Lasten der Bedienung aufzulösen.

- **Im geschützten Modus gibt es keinen zusätzlichen Bestätigungsschritt.** Ein Gerät zeigt den QR-Code, das andere scannt ihn und ist verbunden. Scannen, beitreten, fertig.
- Kein Fingerprint-Vergleich, kein Schlüsselabgleich durch den Nutzer, kein Freigabedialog, keine Kette von Bestätigungen.
- Die bestehende Zustimmung zu den Nutzungsbedingungen bleibt der einzige Klick vor dem Start. Es kommt kein weiterer hinzu.
- Die Modusanzeige (4.3) ist eine **Anzeige**, kein Dialog: sie kostet keine Interaktion.

## 3. Schnellmodus — was sich ändert

Funktional nichts. Es kommt ein Hinweis hinzu:

- Beim Start einer Sitzung und beim Beitritt per Code erscheint ein deutlicher Hinweis in der Oberfläche: der Server kann mitlesen, keine Passwörter oder Zugangsdaten senden, für Vertrauliches den QR-Code verwenden.
- Der Hinweis ist eine Meldung, kein Dialog, und blockiert nichts.
- Zusätzlich bleibt im Sendebereich dauerhaft sichtbar, in welchem Modus die Sitzung läuft (4.3).

Unverändert bleiben: Codeformat und Darstellung in zwei Vierergruppen, Kopierfunktion, bis zu vier Geräte, Einzeleinladungen mit 60 Sekunden Gültigkeit, Zehn-Minuten-Frist, Löschen für alle, Wiederaufnahme nach Neuladen, Tagessummen.

## 4. Geschützter Modus — Anforderungen

### 4.1 Einladungsgeheimnis

Heute trägt der QR-Code nur den achtstelligen Beitrittscode (`public/assets/invite.js`, Fragment `#join=`). Dieser Code ist dem Relay bekannt und daher als Grundlage der Authentifizierung ungeeignet.

Für den geschützten Modus erzeugt der **Browser** des Starters ein eigenes Einladungsgeheimnis von mindestens 128 Bit aus einem CSPRNG. Der QR-Code und der Einladungslink enthalten die Rendezvous-Kennung und dieses Geheimnis ausschließlich im URL-Fragment. Das Geheimnis erreicht den Server nie — nicht als Query, Pfad, Header, Body, Referrer, Log oder Metrik. Das zweite Gerät liest es lokal aus und entfernt das Fragment unmittelbar per `history.replaceState`; das dafür vorhandene Muster in `takeInviteFromUrl` ist zu übernehmen. Der Service Worker speichert Navigationen mit Einladungsinformationen nicht.

Die Kopie des Einladungslinks enthält damit den Schlüssel. Die Oberfläche sagt das in beiden Sprachen: nur an das gewünschte Gerät geben.

### 4.2 Schlüsselaustausch

Umzusetzen ist das in `docs/SECURITY_AND_PROTOCOL.md` Abschnitt 2 und 3 festgelegte Verfahren. Als geprüfte Vorlage dient das Profil aus dem Branch `codex/cb-001-mvp`: `tests/relay-profile/` samt Testvektor und `docs/DEV_RELAY_PROFIL.md`. Die Primitive und die kanonische Transkriptkodierung sind von dort zu übernehmen, nicht neu zu entwerfen.

- Web Crypto, ECDH P-256 flüchtig je Client, HKDF-SHA-256, AES-GCM-256 mit 128-Bit-Tag, HMAC-SHA-256.
- Authentifizierung beider öffentlicher Schlüssel über gegenseitige, rollen- und transkriptgebundene HMAC-Proofs mit dem Einladungsgeheimnis. Das Geheimnis selbst geht nie über den Relay.
- Schlüsselbestätigung beidseitig und **automatisch**. Sie ist kryptografisch und kostet keine Interaktion; sie darf nicht entfallen.
- Der Modus ist im Transkript gebunden. **Kein stilles Zurückfallen** in den Schnellmodus: sind Proofs ungültig, fehlen sie oder läuft der Handshake ab, wird die Sitzung beendet und keine Nachricht übertragen. Fail closed.
- Ein Beitritt per getipptem Code in eine Sitzung des geschützten Modus wird abgelehnt, nicht herabgestuft.
- Der Relay erhält ausschließlich öffentliche Schlüssel und opake Umschläge. Kein Klartext, keine Vorschau, kein Inhalt in AAD.
- Nonce und Sequenz je Richtung und Schlüssel streng monoton; bei verlorenem Zustand Sitzung schließen.

### 4.3 Modusanzeige

Im Sendebereich beider Geräte ist dauerhaft sichtbar, ob die Sitzung Ende-zu-Ende verschlüsselt ist oder ob der Server mitlesen kann — nicht nur in einer Meldung beim Beitritt, die zehn Minuten vor dem Senden weggeklickt wurde. Wer Zugangsdaten tippt, muss im selben Blickfeld sehen, woran er ist. Unterschiedliche Formulierung und unterschiedliche Farbgebung je Modus, beide Sprachen, ausreichender Kontrast, Zustand auch für Screenreader.

### 4.4 Neuladen

Schlüssel und Geheimnisse bleiben ausschließlich im Arbeitsspeicher. Kein `localStorage`, kein `sessionStorage`, kein IndexedDB, keine Export- oder Wiederherstellungsfunktion. Ein Neuladen beendet die Sitzung des geschützten Modus daher zwangsläufig; die Oberfläche erklärt das verständlich und bietet einen neuen Start an.

Das ist ein bewusster Verlust gegenüber dem Schnellmodus, der die Wiederaufnahme behält. Die Wiederaufnahme in `public/app.js` (`resumeSavedSession`, `sessionStorage`) bleibt für den Schnellmodus unverändert und darf im geschützten Modus keine Schlüssel ablegen.

## 5. Dokumentierte Abweichung — bitte genau lesen

`docs/SECURITY_AND_PROTOCOL.md` Abschnitt 2 verlangt vor dem Aktivieren „beidseitige Schlüsselbestätigung und bewusste Nutzerfreigabe". Diese zwei Dinge sind zu trennen:

- Die **Schlüsselbestätigung** ist kryptografisch, automatisch und bleibt vollständig erhalten.
- Als **bewusste Nutzerfreigabe** gilt in diesem Auftrag das Scannen eines QR-Codes, den der Nutzer auf dem Bildschirm des Gegengeräts vor sich sieht, zusammen mit der ausgelösten Beitrittsaktion. Die bewusste Handlung des Starters ist das Anzeigen der Einladung, die des beitretenden Geräts das Scannen genau dieses Bildschirms.

Ein zusätzlicher Freigabedialog ist daher **nicht** zu implementieren. Diese Auslegung ist eine Entscheidung des Auftraggebers, sie ist hier festgehalten und sie ist ein offener Punkt für das unabhängige Sicherheitsreview. Sie ist in `docs/PROJECT_STATUS.md` als solche zu vermerken. Sie rechtfertigt keine weitere Abschwächung: alles andere in Abschnitt 2 und 3 der Spezifikation gilt unverändert.

Die in `AGENTS.md` genannte Regel, dass vor authentifiziertem Pairing und beidseitiger Schlüsselbestätigung keine Nachricht fließt, bleibt in Kraft und ist einzuhalten.

## 6. Ausdrücklich nicht Gegenstand dieses Auftrags

- Keine Ende-zu-Ende-Verschlüsselung für den getippten Code. Keine eigene PAKE, keine kurze SAS, kein verkürzter Fingerprint, kein Schlüssel aus dem achtstelligen Code.
- Kein geschützter Modus für mehr als zwei Geräte. Die Erweiterung über die bestehenden Einzeleinladungen ist ein späterer Schritt.
- Keine neuen Laufzeitabhängigkeiten. Web Crypto genügt; `qrcode-generator` bleibt.
- Nicht anzufassen: `scripts/deploy.sh`, `scripts/watchdog.sh`, `scripts/prune.sh`, `scripts/stats.sh`, `.github/workflows/uptime.yml`, die systemd-Einheiten, die Compose-Dienststruktur, das Tutorial, die Tagessummen.
- Nicht zu ändern: Zehn-Minuten-Frist, Mengen- und Anfragelimits, Vier-Geräte-Grenze im Schnellmodus, Löschen für alle, Codeformat.
- Kein HTTP-Endpunkt für Statistik. Keine Bereitstellung, keine Secrets, keine Änderung von Sichtbarkeit oder Lizenz des Repositorys.
- Keine Löschung fremder Änderungen, kein Force-Push. Eigener Branch, Pull Request gegen `main`.

## 7. Abnahme

Die bestehende Abnahme `HTTPS MVP acceptance` muss **unverändert** grün bleiben; sie ist der Nachweis, dass der Schnellmodus nichts verloren hat. Hinzu kommen:

1. **Der Relay sieht keinen Klartext.** Während einer aktiven Sitzung des geschützten Modus wird der vollständige Redis-Inhalt ausgelesen. Der gesendete Text darf darin nicht vorkommen, auch nicht in Teilen, und das Einladungsgeheimnis ebenfalls nicht.
2. **Das Geheimnis verlässt den Browser nicht.** Kein Request enthält es in Pfad, Query, Header oder Body; kein Log und keine Metrik enthalten es.
3. **Fail closed.** Ein manipulierter oder reflektierter Proof, ein fehlender Proof und ein abgelaufener Handshake führen jeweils zum Abbruch. Keine Anzeige von Inhalt, keine Übertragung, kein Wechsel in den Schnellmodus.
4. **Ein getippter Code in eine geschützte Sitzung** wird abgelehnt.
5. **Unabhängiger Testvektor.** Python/OpenSSL gegen Chromium-WebCrypto, wie in `tests/relay-profile/`.
6. **Texttransfer** in beide Richtungen, mehrzeilig, Unicode und CRLF unverändert, Kopieren, Löschen für alle, Ablauf nach Frist.
7. **Neuladen:** geschützter Modus endet mit verständlicher Meldung, Schnellmodus nimmt wieder auf.
8. **Modusanzeige** im Sendebereich in beiden Modi und beiden Sprachen vorhanden.
9. **Keine Interaktion mehr als nötig:** die Schrittfolge im geschützten Modus ist Sitzung starten, scannen, senden. Ein Abnahmeschritt zählt die Klicks und schlägt fehl, wenn ein Bestätigungsdialog hinzugekommen ist.

## 8. Abschluss

Pflege `README.md` (beide Modi, Grenzen je Modus, die unveränderte Aussage zum ausgelieferten JavaScript), die Rechtstexte in beiden Sprachen und `docs/PROJECT_STATUS.md` mit Datum, Erledigtem, Offenem, tatsächlichen Testergebnissen und der Abweichung aus Abschnitt 5. Nenne fehlende Docker-, Browser- oder Netzwerkfähigkeiten ehrlich als nicht ausgeführt. Behaupte keine Produktionsreife und keine Sicherheitsfreigabe; das unabhängige Sicherheitsreview bleibt offen.

Der Satz, dass ein Betreiber, der das ausgelieferte JavaScript austauschen kann, Klartext und Schlüssel abgreifen kann, bleibt in README und Datenschutzhinweis stehen. Der geschützte Modus verschiebt diese Grenze, er beseitigt sie nicht.
