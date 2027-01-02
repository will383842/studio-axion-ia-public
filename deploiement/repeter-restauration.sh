#!/usr/bin/env bash
# RÉPÉTITION DE RESTAURATION (X-40) : prouve qu'une sauvegarde se recharge, SANS toucher à la base en service.
#   bash /opt/studio-axion-ia/source/deploiement/repeter-restauration.sh <sauvegarde .sql.gz>
# Crée un Postgres JETABLE (nom unique, aucun port, aucun volume gardé, aucun réseau), y recharge la sauvegarde, compte
# les documents et les vidéos, chronomètre, puis retire CE conteneur, même en cas d'échec. Ne lit aucun secret.
set -euo pipefail

FICHIER="${1:-}"
if [ -z "$FICHIER" ] || [ ! -f "$FICHIER" ]; then
  echo "Usage : repeter-restauration.sh <sauvegarde .sql.gz> (fichier introuvable : « $FICHIER »)." >&2
  exit 2
fi
if ! gunzip -t "$FICHIER" 2>/dev/null || ! gunzip -c "$FICHIER" | tail -n 5 | grep -q "PostgreSQL database dump complete"; then
  echo "ÉCHEC : $FICHIER n'est pas une sauvegarde complète (gunzip -t ou fin de dump)." >&2
  exit 1
fi

# Même version majeure que la base en service.
IMAGE="${STUDIO_IMAGE_BASE:-postgres:16-alpine}"
NOM="${STUDIO_NOM_ESSAI:-studio-essai-restauration-$(date +%Y%m%d%H%M%S)-$$}"
if ! noms="$(docker ps -a --format '{{.Names}}')"; then
  echo "ÉCHEC : docker ne répond pas. Rien n'a été créé." >&2
  exit 1
fi
if grep -qxF "$NOM" <<<"$noms"; then
  echo "REFUSÉ : un conteneur « $NOM » existe déjà. Rien n'a été créé ni retiré." >&2
  exit 1
fi

# Posé AVANT la création : un échec ou un Ctrl-C au milieu retire quand même ce conteneur, et lui seul.
# Un retrait qui échoue se dit : la copie de la base resterait sur le serveur.
retirer() {
  docker rm -f -v "$NOM" >/dev/null 2>&1 && return 0
  # Rien à retirer (création jamais faite) : seulement si docker répond ET ne le liste pas.
  local restants
  if restants="$(docker ps -a --format '{{.Names}}')" && ! grep -qxF "$NOM" <<<"$restants"; then return 0; fi
  echo "ÉCHEC : le conteneur « $NOM » n'a pas été retiré, la copie de la base y est peut-être encore. À la main : docker rm -f -v $NOM" >&2
  return 1
}
trap 'code=$?; retirer || code=1; exit "$code"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP
debut=$(date +%s)
# `--tmpfs` masque le volume déclaré par l'image : les données restent dans la couche du conteneur, retirée avec lui.
# Mot de passe sans objet : le conteneur n'a aucun réseau.
docker run -d --name "$NOM" --network none --memory 1g \
  --tmpfs /var/lib/postgresql/data -e PGDATA=/var/lib/essai-restauration \
  -e POSTGRES_USER=studio -e POSTGRES_DB=studio -e POSTGRES_HOST_AUTH_METHOD=trust "$IMAGE" >/dev/null

# `-h 127.0.0.1` : pendant l'initialisation, le serveur n'écoute que la prise locale ; attendre le serveur définitif.
pret=0
for _ in $(seq 1 60); do
  if docker exec "$NOM" pg_isready -h 127.0.0.1 -U studio -d studio >/dev/null 2>&1; then
    pret=1
    break
  fi
  sleep 1
done
if [ "$pret" != 1 ]; then
  echo "ÉCHEC : la base jetable n'a pas démarré en 60 s." >&2
  exit 1
fi

if ! gunzip -c "$FICHIER" | docker exec -i "$NOM" psql -X -v ON_ERROR_STOP=1 -q -U studio -d studio >/dev/null; then
  echo "ÉCHEC : la sauvegarde ne se recharge pas." >&2
  exit 1
fi
compte="$(docker exec "$NOM" psql -X -v ON_ERROR_STOP=1 -At -U studio -d studio -c "SELECT count(*), count(*) FILTER (WHERE collection = 'videos') FROM documents")"
IFS='|' read -r documents videos <<<"$compte"
if ! [[ "$documents" =~ ^[0-9]+$ ]] || [ "$documents" -eq 0 ]; then
  echo "ÉCHEC : la base rechargée ne contient aucun document." >&2
  exit 1
fi
# « Réussie » seulement une fois la copie retirée.
trap - EXIT
retirer || exit 1
echo "Restauration réussie : $documents document(s), dont $videos vidéo(s), en $(($(date +%s) - debut)) s."
