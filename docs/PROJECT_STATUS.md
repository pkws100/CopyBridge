# Reviewstand · 5. Dezember 2026

Start, Beitritt und Texttransfer verwenden ein Mobile-First-Layout mit größeren Touch-Zielen, Systemdesign und reduzierbarer Bewegung. Browser-API, Anzeige, HTTP-Dateiliste und Redis-Zugriff liegen in separaten Modulen.

Lokale Prüfung mit Chromium, Node und Redis bestanden. Die Startseite blieb bei 320, 390, 412, 768 und 1280 Pixeln ohne horizontalen Überlauf. Hell-/Dunkelmodus, reduzierte Bewegung, Beitritt, Unicode-Texttransfer in beide Richtungen, Kopieraufruf und manueller Fallback bei simulierter Clipboard-API sowie das Sitzungsende wurden geprüft. Beide Compose-Konfigurationen waren gültig.

Der getrennte HTTPS-MVP unterstützt serverlesbaren Text und den einmaligen Beitritt per Tippcode. README dokumentiert Produktentscheidung, Start, Grenzen und Abbau. Die frühere E2EE-Arbeit bleibt in PR #1.

Der Workflow HTTPS MVP acceptance startet Docker und prüft getrennte Chromium-Kontexte über Loopback-TLS, Kopieren und Einfügen in beide Richtungen, konkurrierenden Codeverbrauch, Zugriffstrennung, Mengenlimits, explizites Ende und die tatsächliche Frist von 600 Sekunden einschließlich später Aktivität. Maßgeblich ist der Lauf am jeweiligen PR-Kopf.

Offen sind unabhängiges Review und reale Geräteabnahme auf Windows, iPhone/Safari und Samsung/Android einschließlich manueller Zwischenablage und App-Wechsel. VPS-Betrieb und öffentlich vertrauenswürdiges Serverzertifikat bedürfen einer separaten Entscheidung.
