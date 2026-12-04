# Sourced only by root-owned scripts running with set -eu.
round_file=/etc/copybridge-round/round-id
test -f "$round_file" && test ! -L "$round_file" || exit 1
test "$(stat -c %u "$round_file")" = 0
round=$(cat "$round_file")
case "$round" in *[!0-9a-f]*|'') exit 1 ;; esac
test "${#round}" = 32
project=copybridge-round-$round
unit=$project.service

empty_project(){
  # Keep command status separate from the empty-output test: failed inventory is a veto.
  filter="label=com.docker.compose.project=$project"
  swarm=$(docker info --format '{{.Swarm.LocalNodeState}}') || return 1
  test "$swarm" = inactive || return 1
  for resource in container network volume image; do
    case "$resource" in container|image) set -- --all ;; *) set -- ;; esac
    ids=$(docker "$resource" ls "$@" --quiet --filter "$filter") || return 1
    test -z "$ids" || return 1
  done
  names=$(docker network ls --format '{{.Name}}') || return 1
  case "
$names
" in *"
${project}_storage
"*) return 1 ;; esac
  return 0
}

unused_unit(){
  # Filtering an empty unit-file list by name can itself exit nonzero.
  loaded=$(systemctl list-units --all --no-legend --plain --full) || return 1
  files=$(systemctl list-unit-files --no-legend --full) || return 1
  printf '%s\n%s\n' "$loaded" "$files" | awk -v unit="$1" '$1 == unit { found=1 } END { exit found ? 1 : 0 }'
}

vacant(){
  empty_project && unused_unit "$unit" && unused_unit copybridge-round.service
}
