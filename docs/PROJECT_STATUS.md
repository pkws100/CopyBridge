# Reviewstand · 5. Dezember 2026

Der HTTPS-MVP liegt seit PR #2 auf `main`. Der VPS prüft `main` alle 45 Sekunden, baut den App-Container aus dem Git-Stand und prüft die Betriebsbereitschaft über `/health/ready`. Änderungen gehen nach Review und erfolgreicher Abnahme per Pull Request auf `main`.

Start, Beitritt und Texttransfer verwenden ein Mobile-First-Layout mit größeren Touch-Zielen, Systemdesign und reduzierbarer Bewegung. Browser-API, Anzeige, HTTP-Dateiliste und Redis-Zugriff liegen in separaten Modulen.

Das Design lässt sich oben zwischen System, Hell und Dunkel umschalten. Eine manuelle Auswahl bleibt lokal im Browser gespeichert und gilt auch für die CopyBridge-Rechtstexte. Das Systemdesign folgt dem Gerät.

Das zweisprachige Tutorial zeigt den Beitritt auf einem zweiten Gerät, einen mehrzeiligen Texttransfer in beide Richtungen und das Kopieren. Beide Fassungen haben eine eigene lokal eingebundene Aufnahme mit der passenden Oberfläche, Beispielsprache und Sprachausgabe. Die Hintergrundmusik wurde für das Tutorial erzeugt. Untertitel und eine sichtbare Anleitung in Textform sind verfügbar.

Die Oberfläche verwendet Deutsch oder Englisch anhand der Browsersprache und speichert eine ausdrücklich gewählte Sprache lokal. Ein Sprachwechsel erhält die laufende Sitzung. Der Datenschutzhinweis erklärt den serverseitigen Ablauf der Sitzungsinhalte nach zehn Minuten und das frühere Löschen beim Beenden. Ein lokaler Chromium-Test mit Node und Redis prüfte deutsche und englische Browserprofile, englische Vorauswahl für Französisch, Speicherung der Auswahl und Sprachwechsel während eines Texttransfers.

Der HTTPS-MVP zeigt Einmalcodes in zwei Vierergruppen und erzeugt QR-Codes für denselben Beitritt. Der Sitzungsstarter kann bis zu drei andere Geräte einzeln einladen. Zusätzliche Einladungen verfallen nach höchstens 60 Sekunden. Lokale Tests mit Node, Redis und Chromium prüften den gruppierten Code, konkurrierende Beitritte, vier Plätze, die unveränderte Sitzungsfrist, Texttransfer und Kopieren. Ein unabhängiger Decoder las beide QR-Codes aus dem Canvas. Ein weiterer Test bestätigte, dass bestehende Zwei-Geräte-Sitzungen mit ihrer ursprünglichen Frist weiterlaufen.

Das Web-App-Manifest, Startbildschirm-Icons und Favicon ermöglichen die Installation im Browser. Der Service Worker kann beim Start als Web-App freigegebene statische Dateien zwischenspeichern. Installationshilfe, CopyBridge-Datenschutzhinweis und Verweise auf PoW24 sind auf Deutsch und Englisch verfügbar. Der Web-Build stellt die installierbaren Web-Dateien für einen späteren Capacitor-Wrapper zusammen.

Die zweisprachigen Nutzungsbedingungen regeln die zulässige Nutzung und die Haftung. Die Datenschutzseiten beschreiben die Verarbeitung durch CopyBridge und verlinken auf die Anbieterangaben von PoW24. Vor Start und Beitritt fragt die Weboberfläche nach einer Bestätigung. Ein Beitritt per QR-Code wartet gegebenenfalls auf diese Bestätigung. Eine laufende Sitzung wird ohne erneute Bestätigung wiederaufgenommen.

Die Startseite hält Nutzungsbedingungen, Datenschutzerklärung und Impressum in einer responsiven Fußzeile sichtbar. Die Hinweise zu Datenschutz und Installation sind dort aufklappbar. Die Datenschutzerklärung unterscheidet reguläre Weiterleitung, optionale Proxy-Protokolle außerhalb der Weiterleitung und separate Aufbewahrungsregeln beim Hosting-Dienstleister. Das Widerspruchsrecht ist in beiden Sprachfassungen gesondert hervorgehoben.

Für die Sitzungsgrenze verwendet der HTTPS-MVP Redis-Hash-Felder mit derselben individuellen Ablaufzeit wie der zugehörige Sitzungsdatensatz. Beim Beenden werden der Datensatz, der Indexeintrag und die verbleibenden Code-Zuordnungen entfernt. Die Compose-Dienste deaktivieren Swap und Core-Dumps. Redis protokolliert nur Warnungen und schwerere Meldungen, und Compose speichert keine Container-Ausgabe der beiden Dienste.

Beim Neuladen im selben Tab stellt die App die Verbindung bis zur ursprünglichen Zehn-Minuten-Frist wieder her und lädt den letzten empfangenen Text aus der laufenden Sitzung. Der Tab speichert dazu in `sessionStorage` ausschließlich Sitzungskennung, Teilnehmertoken und Ablaufzeit. Entwürfe, Texte und Einladungen gehören nicht zum Wiederaufnahme-Eintrag. Jedes teilnehmende Gerät kann die Sitzung nach Bestätigung für alle löschen. Die App entfernt die lokalen Sitzungsdaten, wenn sie das bestätigte Löschen oder den Ablauf erkennt.

Lokale Prüfung mit Chromium, Node und Redis bestanden. Die Startseite blieb bei 320, 390, 412, 768 und 1280 Pixeln ohne horizontalen Überlauf. Hell-/Dunkelmodus, reduzierte Bewegung, Beitritt, Unicode-Texttransfer in beide Richtungen, Kopieraufruf und manueller Fallback bei simulierter Clipboard-API sowie das Sitzungsende wurden geprüft. Beide Compose-Konfigurationen waren gültig.

Die Kapazität liegt bei 1000 gleichzeitigen Sitzungen. Pro Minute gelten global 360000 Anfragen, 2000 Sitzungsstarts und 1600 Beitrittsversuche. Je TCP-Gegenstelle gelten 30 Sitzungsstarts und 60 Beitrittsversuche. Redis hat ein Datenlimit von 768 MiB. App und Redis sind auf je zwei CPUs sowie 512 MiB beziehungsweise 1 GiB Container-Speicher begrenzt. HTML- und API-Antworten tragen `no-store`. Die Anfragelimit-Prüfung in CI liest den Grenzwert aus der Lua-Implementierung.

Ein lokaler Lasttest mit 1000 gepaarten Sitzungen und 2000 Geräten erreichte 4823 Anfragen je Sekunde ohne Fehler, bei p50 6 ms, p95 54 ms und p99 100 ms. Die Messwerte stammen aus der lokalen Testumgebung.

Der HTTPS-MVP unterstützt serverlesbaren Text und den einmaligen Beitritt per Tippcode. README dokumentiert Produktentscheidung, Start, Grenzen und Abbau. PR #1 dokumentiert die frühere E2EE-Arbeit.

Der Workflow HTTPS MVP acceptance startet Docker und prüft getrennte Chromium-Kontexte über Loopback-TLS, Kopieren und Einfügen in beide Richtungen, den gruppierten Code und den QR-Beitrittslink. Er prüft außerdem konkurrierenden Codeverbrauch, die Empfängergrenze, Zugriffstrennung, Mengenlimits, Wiederaufnahme, bestätigtes Löschen sowie die tatsächlichen Fristen für Einladung und Sitzung. Für das Review zählt der Lauf am jeweiligen PR-Kopf. Nach einem Push wird auch der automatisch bereitgestellte Stand auf `main` geprüft.

Die Abnahme für den zuvor ausgelieferten Commit `5ebd5ae` auf `main` war erfolgreich. Der Lauf für den älteren Stand `a538716` scheiterte am damals noch auf die vorige Schwelle gesetzten Test des globalen Anfragelimits. [Bestandene Abnahme](https://github.com/pkws100/CopyBridge/actions/runs/47544223640) · [Früherer Testlauf](https://github.com/pkws100/CopyBridge/actions/runs/47543049009)

Christian hat den Betrieb am 5. Dezember 2026 auf eigenen Geräten erprobt: zwischen iPhone und Samsung sowie zwischen iPhone und einem Windows-PC. Die Übertragung lief in beide Richtungen zügig und wie vorgesehen. Diese Erprobung ist der Bericht des Betreibers, kein Protokoll aus der automatisierten Abnahme.

Die Formulierungen zum Gerätespeicher wurden präzisiert. Der Satz zum Web-App-Zwischenspeicher nennt jetzt ausdrücklich diesen Zwischenspeicher, weil er neben dem Absatz zur Wiederaufnahme wie ein Widerspruch zu lesen war. Datenschutzerklärung und Fußzeile halten in beiden Sprachen fest, dass der Browser den Eintrag für die Wiederherstellung des Tabs aufbewahren kann.

Die Einladung zeigt den Einmalcode in einem eigenen markierbaren Feld und bietet einen deutsch und englisch beschrifteten Kopierbutton. Der QR-Code steht mittig in seinem Bereich. Die Oberfläche nutzt den Platz auf schmalen und niedrigen Displays und richtet Start, Beitritt und Texttransfer an den sichtbaren Bereichen eines Foldables aus, wenn der Browser die Displaysegmente meldet.

Die Repository-Darstellung wurde für die Bekanntmachung hergerichtet. README nennt jetzt zuerst Zweck, Geräteunabhängigkeit und Grenzen, zeigt das vorhandene Tutorial-Vorschaubild und fasst dasselbe auf Englisch zusammen. Die serverlesbare Übertragung und das fehlende unabhängige Sicherheitsreview stehen im ersten Abschnitt, nicht erst unter den Grenzen. SECURITY.md beschreibt den Meldeweg über die private Schwachstellenmeldung von GitHub und die Kontaktangaben im Impressum und bittet darum, Prüfungen gegen eine lokale Instanz statt gegen den öffentlichen Dienst zu fahren.

Die Startseite trägt jetzt eine Kurzbeschreibung und Open-Graph-Angaben, damit ein geteilter Link in Messengern, Foren und Suchergebnissen Titel, Beschreibung und Vorschaubild zeigt. Der Bildpfad bleibt relativ, damit eine selbst betriebene Instanz auf ihre eigene Datei verweist und nicht auf cc.pow24.org. Ein Teil der Vorschaudienste erwartet eine absolute Adresse und zeigt dann kein Bild.


Der Dienst führt seit dieser Änderung Tagessummen. Je UTC-Tag zählt Redis Aufrufe der Startseite, gestartete Sitzungen, beigetretene Geräte, gesendete Texte und vorzeitig gelöschte Sitzungen. Die Zähler liegen in fünf Schlüsseln je Tag mit 90 Tagen Ablauffrist, enthalten keine Adressen, Kennungen oder Inhalte und erlauben keine Wiedererkennung; der Speicherbedarf wächst damit nicht mit der Zahl der Nutzer. Seitenaufrufe haben eine eigene Obergrenze, damit sie das Anfragekontingent der Sitzungen nicht aufbrauchen, und werden bestenfalls gezählt: ein nicht erreichbares Redis verzögert die Auslieferung der Seite nicht. Gelesen werden die Summen nur auf dem Server über scripts/stats.sh; es gibt keinen HTTP-Endpunkt dafür. Die Abnahme prüft, dass alle fünf Kennzahlen steigen, dass die Ablauffrist gesetzt ist und dass im Namensraum stat: nichts anderes liegt als ein Schlüssel je Kennzahl und Tag. Datenschutzerklärung und Fußzeile beschreiben die Summen in beiden Sprachen. Die Formulierung der Rechtstexte ist eine technische Beschreibung und wurde nicht juristisch geprüft.

Offen sind ein unabhängiges Sicherheitsreview, eine Ausfallüberwachung des Dienstes und eine protokollierte Geräteabnahme einschließlich manueller Zwischenablage, App-Wechsel und Wiederaufnahme nach Neuladen.
