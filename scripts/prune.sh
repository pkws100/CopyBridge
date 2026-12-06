#!/bin/sh
# Begrenzt den Platzbedarf von Docker auf dem Server. Gedacht fuer einen
# woechentlichen Aufruf, etwa aus einem systemd-Timer; siehe README.
#
#   sh scripts/prune.sh
#   COPYBRIDGE_DRY_RUN=1 sh scripts/prune.sh    zeigt nur, was es tun wuerde
#
# Warum ueberhaupt: jede Bereitstellung baut ein Image und hinterlaesst
# Build-Cache. Beides wird von Docker nie von selbst aufgeraeumt und waechst
# daher mit jeder Aenderung weiter.
#
# Behalten wird bewusst nach Anzahl, nicht nach Alter: eine Altersregel laesst
# in einer arbeitsreichen Woche beliebig viele Images zusammenkommen, eine
# Anzahl begrenzt den Platzbedarf wirklich. Ein Image, das ein Container
# benutzt, kann nicht entfernt werden, weil der Aufruf ohne --force arbeitet
# und Docker in diesem Fall ablehnt. Zusaetzlich bleibt das Image der
# Bereitstellung unberuehrt, falls die Zustandsdatei angegeben ist.
#
# Einstellbar ueber die Umgebung:
#   COPYBRIDGE_IMAGE_REPO   Repository der Images (Standard: copybridge-live)
#   COPYBRIDGE_KEEP_IMAGES  Anzahl der neuesten Images (Standard: 5)
#   COPYBRIDGE_CACHE_LIMIT  Obergrenze des Build-Cache (Standard: 2GB)
#   COPYBRIDGE_STATE_FILE   Datei mit COPYBRIDGE_IMAGE= der Bereitstellung
#   COPYBRIDGE_DRY_RUN      gesetzt: nichts entfernen, nur berichten
set -eu

repo=${COPYBRIDGE_IMAGE_REPO:-copybridge-live}
keep=${COPYBRIDGE_KEEP_IMAGES:-5}
limit=${COPYBRIDGE_CACHE_LIMIT:-2GB}
state=${COPYBRIDGE_STATE_FILE:-}
dry=${COPYBRIDGE_DRY_RUN:-}

say() { printf 'CopyBridge prune: %s\n' "$*"; }

case $keep in ''|*[!0-9]*) say "COPYBRIDGE_KEEP_IMAGES muss eine Zahl sein"; exit 2 ;; esac
[ "$keep" -ge 2 ] || { say "COPYBRIDGE_KEEP_IMAGES unter 2 waere fahrlaessig"; exit 2; }

# Das Image der Bereitstellung bleibt in jedem Fall stehen, auch wenn gerade
# kein Container darauf laeuft.
protected=
if [ -n "$state" ] && [ -r "$state" ]; then
  protected=$(sed -n 's/^COPYBRIDGE_IMAGE=//p' "$state" | head -n 1)
  [ -n "$protected" ] && say "geschuetzt: $protected"
fi

# docker images gibt das neueste zuerst aus. Die ersten $keep bleiben.
docker images "$repo" --format '{{.Repository}}:{{.Tag}}' | tail -n +"$((keep + 1))" |
while IFS= read -r image; do
  [ -n "$image" ] || continue
  if [ "$image" = "$protected" ]; then
    say "behalten (Bereitstellung): $image"
    continue
  fi
  if [ -n "$dry" ]; then
    say "wuerde entfernen: $image"
  elif docker image rm "$image" >/dev/null 2>&1; then
    say "entfernt: $image"
  else
    # Ohne --force lehnt Docker ab, solange ein Container das Image benutzt.
    say "behalten (in Benutzung oder nicht entfernbar): $image"
  fi
done

if [ -n "$dry" ]; then
  say "Build-Cache jetzt: $(docker system df --format '{{.Type}} {{.Size}}' | sed -n 's/^Build Cache //p')"
  say "wuerde den Build-Cache auf $limit begrenzen und unbenutzte Image-Schichten entfernen"
  exit 0
fi

# Unbenutzte, unbenannte Schichten. Ohne -a bleiben alle benannten Images.
docker image prune --force >/dev/null 2>&1 || say "docker image prune hat nichts getan"

# Der Name der Option hat sich geaendert; beide Schreibweisen bedienen.
if docker builder prune --help 2>&1 | grep -q -- --max-used-space; then
  docker builder prune --force --max-used-space "$limit" >/dev/null
else
  docker builder prune --force --keep-storage "$limit" >/dev/null
fi

say "Build-Cache auf $limit begrenzt, $(docker images "$repo" -q | wc -l | tr -d ' ') Images von $repo behalten"
