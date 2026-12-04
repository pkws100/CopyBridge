# Private Geräteabnahme nach Reviewentscheidung

**Vorbereitet, nicht gestartet.** Der separate Compose-Stack verwendet einen eigenen flüchtigen Redis-Container, exakt zwei freigegebene Clientzertifikate und einen auf zwanzig Minuten begrenzten HTTPS-Prozess. Das reguläre Image erhält weder die Fixture noch eine öffentliche Freischaltung. Der DEV-Profilcode wird für die Probe schreibgeschützt eingebunden. CI prüft ausschließlich die Compose-Konfiguration, die Zugriffssperre am Loopback und den bestehenden Loopback-Relay. Der vollständige private LAN-Pfad ist erst auf den echten Geräten abnehmbar.

## Voraussetzungen vor Ort

Erforderlich sind die ausdrückliche Reviewentscheidung, ein Laptop mit Docker Compose und Editor, das iPhone mit Safari und Notizen sowie ein isoliertes WLAN ohne WAN-Portweiterleitung, öffentliche DNS-Eintragung, Tunnel oder Freigabedienst. Der Laptop braucht eine private IPv4-Adresse auf diesem Netz. Die Host-Firewall muss Zugriffe auf den Testport aus anderen Netzen unterbinden. Der DEV-Adapter hat keine für öffentlichen Betrieb geprüfte Join-Abwehr.

Eine kurzlebige, nur für den Test verwendete CA stellt ein Serverzertifikat mit der privaten IP im SAN und serverAuth sowie zwei getrennte clientAuth-Zertifikate für iPhone und Laptop aus. Die Testgeräte müssen dem Serverzertifikat vertrauen und ihre jeweilige Clientidentität für Safari bzw. den Laptopbrowser verwenden können. Den CA-Schlüssel und die privaten Clientschlüssel außerhalb des Servers halten. Auf das iPhone ausschließlich lokal über ein vom Gerätehalter kontrolliertes Verfahren übertragen. Falls die Geräteverwaltung kein privates Vertrauen oder keine Clientidentität erlaubt, ist die Geräteprobe blockiert. Keine Zertifikatswarnung übergehen.

Das außerhalb des Repositorys liegende Serververzeichnis enthält genau server.pem, server.key, clients-ca.pem und die beiden öffentlichen Blätter phone.pem und laptop.pem. Nur der Containerprozess und der Gerätehalter dürfen auf den Serverschlüssel zugreifen. Der Server verlangt TLS 1.3 und prüft CA, Client-Zertifikatspin, Host und Origin. Ein drittes, durch dieselbe CA signiertes Zertifikat erhält 403. Ein Client ohne Zertifikat erhält keine Seite. Der Host veröffentlicht nur den Testport auf der ausdrücklich gesetzten privaten Adresse. Die Redis-Instanz erhält keinen Hostport. Den dedizierten Compose-Projektnamen nicht mit anderen Projekten teilen.

## Ablauf erst nach Freigabe

1. Gerätehalter setzt PILOT_BIND_IP und PILOT_IDENTITY_DIR lokal. Aus dem Repository mit `sh tests/device-pilot/run.sh` im Vordergrund starten. Die Adresse besteht aus HTTPS, dieser privaten IP, Port 8443 und Pfad /peer.html. Beide Browser müssen ihre jeweils eigene Identität verwenden. Keine Adresse oder Zertifikate an Dritte weitergeben.
2. Am iPhone Testsitzung anlegen. Auf dem Laptop den angezeigten Code eintippen. Beide Nutzer vergleichen alle 16 Fingerprintgruppen direkt nebeneinander, tragen den vollständigen Gegenwert ein und bestätigen jeweils bewusst. Auf beiden Geräten „Gegenfreigabe prüfen“ wählen. Ursprüngliche Serverfrist in UTC notieren.
3. Am iPhone genau diese drei Zeilen ohne abschließenden Zeilenumbruch in das Textfeld eingeben und senden:

       Geräteprobe 🌱
       Zeile 2: Grüße vom iPhone
       Ende ✓

4. Auf dem Laptop „Empfangen“ und „Empfangenen Text kopieren“ wählen. In einem echten lokalen Editor einfügen. Bei Clipboard-Verweigerung den markierten Text über das Systemmenü kopieren. Ausschließlich das Wort iPhone durch Laptop ersetzen. Den gesamten bearbeiteten Text über das Systemmenü aus dem Editor in das Browser-Textfeld einfügen und zurücksenden. Die Fixture lässt für die Geräterunde nur diese beiden Fassungen zu.
5. Auf dem iPhone empfangen, kopieren und in eine lokale Testnotiz einfügen. Mit der Editorfassung vergleichen, anschließend zurück zu Safari wechseln und die unveränderte UTC-Frist kontrollieren. Nach der Frist erneut aufrufen und die Sperre sowie geleerte Inhalte prüfen. Beobachten, ob Safari während des Wechsels die Seite neu geladen hat; der Schlüsselverlust erfordert dann eine neue Sitzung und ist gesondert zu protokollieren.
6. Beim Abbruch oder Abschluss den Vordergrundprozess mit Ctrl-C beenden. Nach spätestens zwanzig Minuten beendet sich der Listener; Compose baut beim regulären Skriptende den dedizierten Stack ab. Nach Hostabsturz das dedizierte Projekt kontrollieren und ggf. mit denselben Parametern `docker compose -f tests/device-pilot/compose.yaml down --volumes` entfernen. Temporäre lokale Zertifikate, CA-Vertrauen, Geräteprofile, Testnotiz und Editorinhalt anschließend entfernen; Zwischenablagen lokal überschreiben.

Protokollieren: getesteter Commit, Geräte/OS/Browser, erfolgreiche Zertifikatsauswahl, Vollvergleich, beide Textrichtungen, Editor/Notizen, Clipboard oder Fallback, notierte Frist vor/nach App-Wechsel, Ablauf und Abbau. Keine Codes, Tokens, Schlüssel, Clipboard-Inhalte oder privaten IP-Adressen ins Repository schreiben. Die Geräteabnahme und ein etwaiger VPS-Pilot sind separate Entscheidungen.

Für die zwei kontrollierten Runden mit Windows als Docker-Host gilt die [Windows-Anleitung](WINDOWS.md).

Die separate, reviewpflichtige Option mit TCP-Reverse-Proxy ist im [Debian-Handoff](edge/README.md) beschrieben.
