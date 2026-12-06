#!/bin/sh
# Ausfalluberwachung fuer CopyBridge. Ein Durchlauf prueft die Container und
# startet einen haengenden Dienst neu. Gedacht fuer einen Aufruf je Minute,
# etwa aus einem systemd-Timer; siehe docs/DEPLOYMENT.md.
#
#   sh scripts/watchdog.sh
#
# Warum ueberhaupt: Docker startet einen Container nur neu, wenn der Prozess
# endet. Haengt die App, bleibt der Container laufen und wird lediglich als
# unhealthy gefuehrt. Genau diesen Fall behandelt dieses Skript.
#
# Das Skript liest nur Container-Zustaende, niemals Inhalte. Es gibt daher auch
# keine Nutzdaten aus; die Meldungen nennen Dienst und Zustand.
#
# Einstellbar ueber die Umgebung:
#   COPYBRIDGE_PROJECT   Compose-Projekt (Standard: copybridge)
#   COPYBRIDGE_SERVICES  zu pruefende Dienste (Standard: "redis app")
#   COPYBRIDGE_COOLDOWN  Sekunden zwischen zwei Neustarts (Standard: 600)
#   COPYBRIDGE_STATE     Verzeichnis fuer die Neustart-Zeitstempel
set -eu

project=${COPYBRIDGE_PROJECT:-copybridge}
services=${COPYBRIDGE_SERVICES:-redis app}
cooldown=${COPYBRIDGE_COOLDOWN:-600}
state=${COPYBRIDGE_STATE:-/var/lib/copybridge-watchdog}

say() { printf 'CopyBridge watchdog: %s\n' "$*"; }
now=$(date +%s)
restarted=

for service in $services; do
  # Ein bereits neu gestarteter Dienst zieht die anderen mit. In diesem
  # Durchlauf wird daher nicht weiter eingegriffen.
  if [ -n "$restarted" ]; then
    say "skipping $service after restarting $restarted"
    continue
  fi

  id=$(docker ps --quiet --no-trunc \
    --filter "label=com.docker.compose.project=$project" \
    --filter "label=com.docker.compose.service=$service" | head -n 1)
  if [ -z "$id" ]; then
    # Hier hilft nur die Bereitstellung, nicht ein Neustart.
    say "no running container for $service"
    continue
  fi

  health=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$id")
  case $health in
    healthy|starting) continue ;;
    none) say "$service has no healthcheck; not watched"; continue ;;
  esac

  stamp=$state/$project.$service.restart
  last=0
  [ -r "$stamp" ] && last=$(cat "$stamp")
  case $last in ''|*[!0-9]*) last=0 ;; esac
  if [ "$((now - last))" -lt "$cooldown" ]; then
    # Ein Neustart hat nicht geholfen. Wiederholtes Neustarten macht es nicht
    # besser, also bleibt es bei der Meldung.
    say "$service still $health, last restart $((now - last))s ago, waiting"
    continue
  fi

  if docker restart --time 10 "$id" >/dev/null; then
    # Die Abkuehlzeit beginnt erst bei einem Neustart, der wirklich erfolgte.
    # Sonst sperrt ein fehlgeschlagener Versuch, etwa gleichzeitig mit einer
    # Bereitstellung, die naechsten zehn Minuten.
    mkdir -p "$state"
    printf '%s\n' "$now" > "$stamp"
    say "restarted $service after $health"
    restarted=$service
  else
    say "restart of $service failed while $health"
  fi
done
