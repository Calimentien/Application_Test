#!/usr/bin/env bash
# Met à jour l'application si la branche valide (main après contrôles réussis) a changé. Lancé par cron toutes les 5 minutes.
set -euo pipefail

main() {
  cd "$(dirname "$0")/.."
  # Une seule mise à jour à la fois (la construction peut durer plus de 5 minutes).
  exec 9>.maj.lock
  flock -n 9 || exit 0
  git fetch -q origin valide
  local cible
  cible=$(git rev-parse origin/valide)
  # .deployee n'est écrit qu'après un succès : une mise à jour ratée est retentée au passage suivant.
  [ "$cible" = "$(cat .deployee 2>/dev/null || true)" ] && exit 0
  echo "$(date '+%F %T') mise à jour vers ${cible:0:7}"
  git merge -q --ff-only "$cible"
  VERSION_DATE=$(git log -1 --format=%cI "$cible") docker compose up -d --build
  echo "$cible" > .deployee
  docker image prune -f >/dev/null
  echo "$(date '+%F %T') terminé"
}

# Tout est lu avant exécution : git peut remplacer ce fichier pendant qu'il tourne.
main "$@"; exit
