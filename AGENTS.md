# AGENTS.md — CopyBridge

## Auftrag und Reihenfolge

- Lies README.md und alle drei Spezifikationen unter docs/ vollständig, bevor du implementierst.
- Der MVP-Auftrag ist docs/CODEX_AUFTRAG_MVP.md; bei Widersprüchen haben docs/SECURITY_AND_PROTOCOL.md und die Sicherheits-Abnahmekriterien Vorrang.
- Der aktuelle Auftrag ist docs/CODEX_AUFTRAG_E2EE.md (CB-002). Er ergänzt den MVP-Auftrag und enthält in Abschnitt 5 eine ausdrücklich festgehaltene Abweichung von docs/SECURITY_AND_PROTOCOL.md; diese eine Abweichung gilt, alles andere dort bleibt vorrangig.
- Arbeite den MVP eigenständig in einer nachvollziehbaren Reihenfolge ab: Architektur/Threat Model, Docker-Grundgerüst, API/Redis, Browser-Kryptografie, UI/PWA, Tests, Deployment-Dokumentation.
- Liefere tatsächlich ausführbaren Code, nicht nur weitere Konzepte. Kleine nachvollziehbare Änderungen, keine unnötigen Frameworks oder Features.
- Prüfe verfügbare, unterstützte Runtime- und Bibliotheksversionen; pinne nachvollziehbar und verwende keine veralteten/aufgegebenen Abhängigkeiten. Dokumentiere Auswahl und Lizenzen.

## Unverhandelbare Anforderungen

- Keine Konten, keine SQL-Datenbank, keine Übertragung von Nutzdaten im Klartext an den Relay, keine Inhalte/Secrets in Logs, keine dauerhafte Speicherung von Sessions.
- Der kurze Beitrittscode ist ausschließlich Rendezvous, kein Schlüssel. Keine Nachricht vor authentifiziertem Pairing und beidseitiger Schlüsselbestätigung. Keine eigene PAKE- oder improvisierte Kurzcode-Kryptografie. Wenn eine Sicherheitsanforderung nicht zuverlässig umgesetzt/testbar ist, fail closed und dokumentiere die Blockade.
- Keine dynamische HTML-Interpretation fremder Texte, keine externen Skripte oder CDNs, keine automatische Clipboard-Auslese, kein automatisches Öffnen empfangener Links.
- Keine Produktiv-Geheimnisse, personenbezogenen Daten, Zugangsdaten oder VPS-Konfigurationen im öffentlichen Repo. Keine Änderung der Repository-Sichtbarkeit oder Lizenz ohne Auftrag.
- Keine unaufgeforderte Bereitstellung auf echten Servern, keine Domainregistrierung, kein Zahlungssystem.
- Keine Löschung fremder Änderungen, keine Force-Pushs. Arbeite im zugewiesenen Codex-Branch; erstelle bei passender Umgebung einen PR statt eigenmächtig main zu überschreiben.

## Abschluss

- Führe die Tests und Compose-Checks aus, soweit die Umgebung es zulässt. Fehlende Docker-/Browser-/Netzwerkfähigkeiten ehrlich als nicht ausgeführt ausweisen, nie Testerfolg behaupten.
- Pflege README.md (Start, Nutzung, Grenzen), docs/PROJECT_STATUS.md (Datum, Version, erledigt, offen, Testergebnisse, Sicherheitsfreigabe) und die tatsächliche Deployment-Anleitung.
- Weise deine Mitarbeit in jedem Commit aus: setze als letzte Zeile der Commit-Nachricht den Trailer `Co-Authored-By: OpenAI Codex <noreply@openai.com>`. Ohne diesen Trailer erscheint deine Arbeit nirgends, weil alle Commits auf dem Konto des Betreibers laufen. Entferne keinen fremden Trailer.
- Dokumentiere konkrete Kommandos, Logs ohne Nutzdaten, Abweichungen und nächste Schritte. Keine Produktionsreife vor bestandenen Freigabeprüfungen und unabhängiger Sicherheitsprüfung behaupten.
