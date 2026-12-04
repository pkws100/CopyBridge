# Geräteprobe am Windows-PC

Zwei getrennte Runden: **Windows + iPhone**, danach **Windows + Samsung**. Jede Runde erhält eine neue CA, neue Schlüssel für Server, PC und genau ein Telefon, einen frischen Redis und eine neue Sitzung. Der Listener endet nach 20 Minuten, eine Sitzung nach zehn. Die Einrichtung erfolgt erst nach Reviewfreigabe und mit Zustimmung des Gerätehalters.

### 1. Auf Windows zunächst nur den Status prüfen

In PowerShell:

```powershell
wsl --list --verbose
docker version
docker compose version
Get-NetIPConfiguration
Get-NetConnectionProfile
```

Erforderlich sind eine WSL-2-Linuxdistribution und ein laufender Docker-Server mit Linux-Containern und Compose v2. In Docker Desktop muss die WSL-Integration für die gewählte Distribution aktiv sein. Bei fehlender Serverantwort, gesperrter Geräteverwaltung oder fehlendem Docker den Befund festhalten und hier stoppen. Die Anleitung installiert nichts automatisch. [Docker Desktop und WSL](https://docs.docker.com/desktop/features/wsl/)

In der WSL-Shell prüfen: `docker info --format '{{.OSType}}'` muss `linux` ergeben. `command -v openssl python3 git docker`, `openssl version` und `id -u` prüfen (OpenSSL 3, regulärer Benutzer). Das Repo im WSL-Linux-Dateisystem auschecken und den freigegebenen PR-Commit mit `git rev-parse HEAD` abgleichen. Die folgenden Befehle laufen ab Repo-Wurzel in **derselben WSL-Shell**. Die Schlüssel gehören in das private WSL-Dateisystem. Windows-Laufwerksmounts und synchronisierte Ordner sind dafür ungeeignet.

### 2. Erste Runde vorbereiten, ohne Listener

Den PC und ausschließlich das aktuelle Telefon in ein isoliertes Test-WLAN nehmen. In PowerShell die IPv4-Adresse des **Windows-WLAN-Adapters** ermitteln. Die WSL-, VPN- oder Docker-Adresse ist hierfür ungeeignet. Die Windows-/Netzwerk-Firewall muss TCP 8443 ausschließlich auf dem privaten Testadapter vom aktuellen Telefon zulassen. Vorhandene Regeln und das Profil durch den Gerätehalter prüfen lassen. Ohne diesen Nachweis kein Start. Es sind weder Routerweiterleitung noch Tunnel vorgesehen.

```sh
read -r -p 'Private IPv4 des Windows-Testadapters: ' PILOT_BIND_IP
export PILOT_BIND_IP
ROUND=$(sh tests/device-pilot/issue-round.sh iphone) && export PILOT_IDENTITY_DIR="$ROUND/server"
docker compose -f tests/device-pilot/compose.yaml config --quiet
docker compose -f tests/device-pilot/compose.yaml build pilot
sh tests/device-pilot/preflight-key.sh
```

Jeder Befehl muss erfolgreich enden. Der Build kann für die festgelegten Images und Abhängigkeiten Internetzugang benötigen; er kann vor dem Wechsel ins isolierte WLAN erfolgen. Der Preflight verwendet das lokal gebaute Image unter dessen regulärem Containerbenutzer, schreibgeschützt und ohne Netzwerk. Er prüft fünf gemountete Dateien, Schlüsselrechte, Server-IP, Server-Schlüsselpaar und zwei verschiedene Clientzertifikate. Bei EACCES oder abweichendem Dateimodus stoppen. Den Serverschlüssel nicht für Gruppe oder alle Benutzer lesbar machen. Typischerweise entspricht der erste WSL-Benutzer dem Containerbenutzer mit UID 1000. Abweichende UID, Docker-Kontext oder Mount-Abbildung müssen vor Ort geklärt werden.

### 3. Vertrauen und Identitäten nur für die laufende Runde

Der Aussteller schreibt je Runde in ein neues privates Verzeichnis unter WSL-/tmp. Sein CA-Schlüssel und die unverschlüsselten Client-Schlüssel werden nach Ausstellung entfernt. Nur `server/` wird gemountet. Unter `import/` liegen die öffentliche `round-ca.cer`, die verschlüsselte Windows-Identität `laptop.p12` und die verschlüsselte Telefonidentität `phone.p12`. Die separaten Einmalpasswörter stehen lokal unter `passwords/`. Nicht ins Repo, in Chat, E-Mail, Cloud-Speicher oder Terminalprotokolle kopieren. Als lokaler Zugriff auf die Importdateien kann der Gerätehalter in WSL `explorer.exe "$(wslpath -w "$ROUND/import")"` verwenden.

- **Windows:** Über `certmgr.msc` für **Aktueller Benutzer** die Runden-CA nach „Vertrauenswürdige Stammzertifizierungsstellen“ importieren, `laptop.p12` nach „Eigene Zertifikate“. Den privaten Schlüssel beim Import als nicht exportierbar belassen. Den eindeutigen Rundennamen und Fingerabdruck für den Rückbau lokal notieren. Edge für die Probe verwenden.
- **iPhone, Runde 1:** CA und `phone.p12` über einen lokal kontrollierten Übertragungsweg importieren. Das aktuelle Rundenprofil in den Einstellungen installieren und für die manuell installierte CA das volle Vertrauen unter „Allgemein → Info → Zertifikatsvertrauenseinstellungen“ einschalten. In Safari die Clientidentität dieser Runde auswählen, sofern gefragt. [Apple-Zertifikatsvertrauen](https://support.apple.com/de-de/102390)
- **Samsung, Runde 2:** CA und die **neu ausgestellte** `phone.p12` lokal übertragen. In den One-UI-Einstellungen nach „Zertifikat installieren“ suchen. Die CA als CA-Zertifikat und die PKCS#12-Identität für **VPN und Apps** im persönlichen Benutzerprofil importieren. Eine Displaysperre kann erforderlich sein. In Chrome oder Samsung Internet die neue Telefonidentität auswählen. Menüpfade hängen von One UI und Verwaltung ab. [Samsung zu Vertrauensankern und Zertifikatspeichern](https://docs.samsungknox.com/dev/knox-sdk/features/mdm-providers/security/trust-anchors/)

CAs ausschließlich anhand des aktuellen Rundennamens und Fingerabdrucks akzeptieren. Wenn der lokale Transfer, die Identitätsauswahl oder der Vertrauensnachweis scheitert, stoppen. Keine Zertifikatswarnung übergehen.

### 4. Abnahme, Abbau und zweite Runde

Erst nach sämtlichen Vorprüfungen `sh tests/device-pilot/run.sh` in WSL im Vordergrund starten. Die private HTTPS-Adresse auf Windows und dem aktuellen Telefon aufrufen und den [dreizeiligen Editor-/Notizen-Ablauf](README.md#ablauf-erst-nach-freigabe) durchführen. Das Telefon ist jeweils Host, Windows der Gast. Auch auf Samsung den vorgegebenen **synthetischen** Wortlaut „Grüße vom iPhone“ verwenden: Die Fixture akzeptiert genau diesen Ausgangstext und die Rückfassung „Grüße vom Laptop“. Auf Samsung in eine lokale, nicht synchronisierte Testnotiz einfügen. Serverfrist vor/nach App-Wechsel vergleichen.

1. Sitzung beenden, Listener mit Ctrl-C beenden oder Zeitlimit abwarten. In derselben WSL-Shell muss `docker compose -f tests/device-pilot/compose.yaml ps -aq` leer sein. Nach Unterbrechung nötigenfalls nur das dedizierte Testprojekt mit `docker compose -f tests/device-pilot/compose.yaml down --volumes` abbauen. Die temporäre Windows-Firewallfreigabe entfernen.
2. Windows: In `certmgr.msc` das persönliche Clientzertifikat und die Runden-CA in den beiden oben genannten Speichern gezielt entfernen. Browser schließen. Auf iOS das volle Vertrauen ausschalten und die zugehörigen Testprofile für CA und Identität unter „Allgemein → VPN und Geräteverwaltung“ entfernen.
3. Samsung: Unter den Sicherheitseinstellungen in „Benutzeranmeldedaten“ die persönliche **Clientidentität** dieser Runde entfernen; unter „Vertrauenswürdige Anmeldedaten → Benutzer“ die **Runden-CA** entfernen. Beide Einträge anschließend kontrollieren. Keine globale Funktion „Anmeldedaten löschen“ benutzen. Bei abweichender One-UI-Version nach „Benutzerzertifikate“ suchen; bei MDM-Sperre die Entfernung durch den Gerätehalter bzw. Administrator bestätigen lassen.
4. Nur das anhand des Namens bestätigte Rundenverzeichnis und lokale Übertragungskopien, Passwortdateien, Testnotiz und Editorinhalt entfernen. Zwischenablagen überschreiben. Dann die Schritte 2–4 für Samsung wiederholen: beim Aussteller `samsung` statt `iphone` angeben. Damit werden **auch die Windows-Identität und beide Pins ersetzt**. Runde 1 muss vorher abgebaut sein.

**Validierungsgrenze:** Ausstellung, Zertifikatszwecke, IP-SAN, passwortgeschützte PKCS#12-Dateien, private POSIX-Rechte und Zurückweisung der vorherigen Runde wurden auf Linux offline geprüft. Docker Desktop auf diesem PC, Windows-Zertifikatimport, Windows-Firewall, Safari und die konkrete Samsung-/One-UI-Version sowie der vollständige Gerätetransfer sind offen.
