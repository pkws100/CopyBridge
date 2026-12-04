# Reviewstand · 4. Dezember 2026

Der getrennte HTTPS-MVP unterstützt serverlesbaren Text und den einmaligen Beitritt per Tippcode. README dokumentiert Produktentscheidung, Start, Grenzen und Abbau. Die frühere E2EE-Arbeit bleibt in PR #1.

Der Workflow HTTPS MVP acceptance startet Docker und prüft getrennte Chromium-Kontexte über Loopback-TLS, Kopieren und Einfügen in beide Richtungen, konkurrierenden Codeverbrauch, Zugriffstrennung, Mengenlimits, explizites Ende und die tatsächliche Frist von 600 Sekunden einschließlich später Aktivität. Maßgeblich ist der Lauf am jeweiligen PR-Kopf.

Offen sind unabhängiges Review und reale Geräteabnahme auf Windows, iPhone/Safari und Samsung/Android einschließlich manueller Zwischenablage und App-Wechsel. VPS-Betrieb und öffentlich vertrauenswürdiges Serverzertifikat bedürfen einer separaten Entscheidung.
