# CB-001 · Review-Stand 0.1.0 · 4. Dezember 2026

Die Reservierung ist implementiert. Texttransfer, QR-Link und manuelles authentifiziertes Pairing sind offen. Die Sicherheitsspezifikation beschreibt Rollen, Grundbausteine und die erforderlichen Nachweise. Ein referenzierbares vollständiges Wire-Profil mit interoperablen Testvektoren für genau diesen Handshake fehlt. Eine eigene Kombination von ECDH, HMAC und Nutzerbestätigung würde ein neues Protokoll definieren. Daher endet die Implementierung bei PENDING. Es gibt keinen Schalter zur Aktivierung des Transports.

Lokaler Integrationstest mit Node 24.22.3, Redis 8.2.3 ohne Persistenz und zwei isolierten Chromium-Kontexten bestanden. Geprüft wurden Erstellen, Reservieren, Abweisung eines dritten Beitritts, fremdes Token, Sperre beider Sender und Beenden durch den Gast. Die Manifest-Digests wurden im Image-Registry geprüft. Compose v2.39.4 konnte die Konfiguration lesen. Der lokale Containerstart scheiterte am gesperrten Docker-Socket.

Offen bleiben funktionale Übertragung, physische Geräte, Clipboard, Last, VPS, Kryptotestvektoren und unabhängige Sicherheitsprüfung. Keine Pilot- oder Produktionsfreigabe.
