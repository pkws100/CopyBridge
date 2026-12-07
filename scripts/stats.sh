#!/bin/sh
# Tagessummen von CopyBridge. Die Zahlen enthalten keine Adressen, Kennungen
# oder Inhalte, nur Summen je Tag. Aufruf im Verzeichnis der Compose-Datei,
# aus einer Arbeitskopie des Repositorys:
#   sh scripts/stats.sh [Tage]           (Standard: 14)
# Ohne Arbeitskopie laesst sich das Skript aus dem Git-Stand in die Shell leiten.
# Redis laeuft ohne RDB und AOF. Ein Neustart von Redis setzt die Zahlen auf
# null; eine Auslieferung der App laesst sie stehen. Die Schluessel laufen nach
# 90 Tagen ab.
set -eu

days=${1:-14}
case $days in
  ''|*[!0-9]*|0) echo "Nutzung: sh scripts/stats.sh [Tage]" >&2; exit 2 ;;
esac

day_at() {
  date -u -d "-$1 day" +%F 2>/dev/null || date -u -v-"$1"d +%F
}

dates=""
keys=""
i=0
while [ "$i" -lt "$days" ]; do
  d=$(day_at "$i")
  dates="$dates $d"
  for name in views sessions joins messages files deleted; do
    keys="$keys stat:$d:$name"
  done
  i=$((i + 1))
done

# shellcheck disable=SC2086
docker compose exec -T redis redis-cli --raw MGET $keys |
  tr -d '\r' |
  awk -v dates="$dates" '
    BEGIN {
      n = split(dates, day, " ")
      printf "%-12s %8s %10s %10s %7s %8s %10s\n", "Datum", "Aufrufe", "Sitzungen", "Beitritte", "Texte", "Dateien", "Geloescht"
    }
    { v[NR] = ($0 == "" ? 0 : $0) }
    END {
      for (k = 1; k <= n; k++) {
        o = (k - 1) * 6
        printf "%-12s %8d %10d %10d %7d %8d %10d\n", day[k], v[o+1], v[o+2], v[o+3], v[o+4], v[o+5], v[o+6]
      }
    }
  '
