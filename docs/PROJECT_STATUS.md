# Reviewstand · 5. Dezember 2026

Start, Beitritt und Texttransfer verwenden ein Mobile-First-Layout mit größeren Touch-Zielen, Systemdesign und reduzierbarer Bewegung. Browser-API, Anzeige, HTTP-Dateiliste und Redis-Zugriff liegen in separaten Modulen.

Das Design lässt sich oben zwischen System, Hell und Dunkel umschalten. Eine manuelle Auswahl bleibt lokal im Browser gespeichert und gilt auch für die CopyBridge-Rechtstexte. Das Systemdesign folgt dem Gerät.

Das zweisprachige Tutorial zeigt den Beitritt auf einem zweiten Gerät, einen mehrzeiligen Texttransfer in beide Richtungen und das Kopieren. Beide Fassungen haben eine eigene lokal eingebundene Aufnahme mit der passenden Oberfläche, Beispielsprache und Sprachausgabe. Die Hintergrundmusik wurde für das Tutorial erzeugt. Untertitel und eine sichtbare Anleitung in Textform sind verfügbar.

Die Oberfläche verwendet Deutsch oder Englisch anhand der Browsersprache und speichert eine ausdrücklich gewählte Sprache lokal. Ein Sprachwechsel erhält die laufende Sitzung. Der Datenschutzhinweis erklärt den serverseitigen Ablauf der Sitzungsinhalte nach zehn Minuten und das frühere Löschen beim Beenden. Ein lokaler Chromium-Test mit Node und Redis prüfte deutsche und englische Browserprofile, englische Vorauswahl für Französisch, Speicherung der Auswahl und Sprachwechsel während eines Texttransfers.

Der HTTPS-MVP zeigt Einmalcodes in zwei Vierergruppen und erzeugt QR-Codes für denselben Beitritt. Der Sitzungsstarter kann bis zu drei andere Geräte einzeln einladen. Zusätzliche Einladungen verfallen nach höchstens 60 Sekunden. Lokale Tests mit Node, Redis und Chromium prüften den gruppierten Code, konkurrierende Beitritte, vier Plätze, die unveränderte Sitzungsfrist, Texttransfer und Kopieren. Ein unabhängiger Decoder las beide QR-Codes aus dem Canvas. Ein weiterer Test bestätigte, dass bestehende Zwei-Geräte-Sitzungen mit ihrer ursprünglichen Frist weiterlaufen.

Das Web-App-Manifest, Startbildschirm-Icons und Favicon ermöglichen die Installation im Browser. Der Service Worker kann beim Start als Web-App freigegebene statische Dateien zwischenspeichern. Installationshilfe, CopyBridge-Datenschutzhinweis und Verweise auf PoW24 sind auf Deutsch und Englisch verfügbar. Der Web-Build stellt die installierbaren Web-Dateien für einen späteren Capacitor-Wrapper zusammen.

Die zweisprachigen Nutzungsbedingungen regeln die zulässige Nutzung und die Haftung. Die Datenschutzseiten beschreiben die Verarbeitung durch CopyBridge und verlinken auf die Anbieterangaben von PoW24. Vor Start und Beitritt fragt die Weboberfläche nach einer Bestätigung, die für die geöffnete Seite gilt. Ein Beitritt per QR-Code wartet gegebenenfalls auf diese Bestätigung.

Die Startseite hält Nutzungsbedingungen, Datenschutzerklärung und Impressum in einer responsiven Fußzeile sichtbar. Die Hinweise zu Datenschutz und Installation sind dort aufklappbar. Die Datenschutzerklärung unterscheidet reguläre Weiterleitung, optionale Proxy-Protokolle außerhalb der Weiterleitung und separate Aufbewahrungsregeln beim Hosting-Dienstleister. Das Widerspruchsrecht ist in beiden Sprachfassungen gesondert hervorgehoben.

Für die Sitzungsgrenze verwendet der HTTPS-MVP Redis-Hash-Felder mit derselben individuellen Ablaufzeit wie der zugehörige Sitzungsdatensatz. Beim Beenden werden der Datensatz, der Indexeintrag und die verbleibenden Code-Zuordnungen entfernt. Die Compose-Dienste deaktivieren Swap und Core-Dumps. Redis protokolliert nur Warnungen und schwerere Meldungen, und Compose speichert keine Container-Ausgabe der beiden Dienste.

Lokale Prüfung mit Chromium, Node und Redis bestanden. Die Startseite blieb bei 320, 390, 412, 768 und 1280 Pixeln ohne horizontalen Überlauf. Hell-/Dunkelmodus, reduzierte Bewegung, Beitritt, Unicode-Texttransfer in beide Richtungen, Kopieraufruf und manueller Fallback bei simulierter Clipboard-API sowie das Sitzungsende wurden geprüft. Beide Compose-Konfigurationen waren gültig.

Der getrennte HTTPS-MVP unterstützt serverlesbaren Text und den einmaligen Beitritt per Tippcode. README dokumentiert Produktentscheidung, Start, Grenzen und Abbau. Die frühere E2EE-Arbeit bleibt in PR #1.

Der Workflow HTTPS MVP acceptance startet Docker und prüft getrennte Chromium-Kontexte über Loopback-TLS, Kopieren und Einfügen in beide Richtungen, den gruppierten Code und den QR-Beitrittslink. Er prüft außerdem konkurrierenden Codeverbrauch, die Empfängergrenze, Zugriffstrennung, Mengenlimits, Sitzungsende und die tatsächlichen Fristen für Einladung und Sitzung. Maßgeblich ist der Lauf am jeweiligen PR-Kopf.

Offen sind unabhängiges Review und erneute Geräteabnahme auf Windows, iPhone/Safari und Samsung/Android einschließlich manueller Zwischenablage und App-Wechsel. Der App-Branch wird für den freigegebenen HTTPS-Testbetrieb automatisch bereitgestellt.
