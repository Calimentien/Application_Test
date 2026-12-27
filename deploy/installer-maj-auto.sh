#!/usr/bin/env bash
# À lancer une seule fois sur le VPS : programme la mise à jour automatique.
set -euo pipefail
dossier=$(cd "$(dirname "$0")/.." && pwd)

for outil in git docker flock crontab; do
  command -v "$outil" >/dev/null || { echo "Outil manquant : $outil"; exit 1; }
done
docker info >/dev/null 2>&1 || { echo "Cet utilisateur ne peut pas utiliser Docker (relancez avec sudo)."; exit 1; }

ligne="*/5 * * * * /usr/bin/env bash '$dossier/deploy/maj.sh' >> '$dossier/maj.log' 2>&1"
# Remplace une éventuelle ligne précédente, garde le reste de la table cron.
{ crontab -l 2>/dev/null | grep -vF "$dossier/deploy/maj.sh" || true; echo "$ligne"; } | crontab -

echo "Mise à jour automatique installée. Journal : $dossier/maj.log"
