#!/usr/bin/env node
/**
 * X-18a : relevé des anciens restes `facecam/<vidéo>/` dont la vidéo n'existe plus. LECTURE SEULE : deux fichiers
 * texte en entrée, un compte en sortie ; aucune connexion, aucun effacement.
 *
 *   node outils/restes-facecam/relever.mjs --cles cles.txt --videos videos.txt
 *
 * `--cles` : une clé du stockage par ligne. `--videos` : un identifiant de vidéo existante par ligne.
 * Sortie : « identifiant <tabulation> nombre de fichiers », à garder hors du dépôt.
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** `facecam/cartes/` est un ancien dossier partagé entre vidéos : ce n'est pas un identifiant de vidéo. */
const CLE_DE_VIDEO = /^facecam\/([A-Za-z0-9_-]+)\/./;

/**
 * @param {string[]} cles
 * @param {string[]} videos
 * @returns {Record<string, number>} par identifiant absent de `videos`, le nombre de fichiers
 */
export function restesFacecam(cles, videos) {
  const connues = new Set(videos);
  const restes = {};
  for (const cle of cles) {
    const id = CLE_DE_VIDEO.exec(cle)?.[1];
    if (!id || id === "cartes" || connues.has(id)) continue;
    restes[id] = (restes[id] ?? 0) + 1;
  }
  return restes;
}

function lignes(nom) {
  const i = process.argv.indexOf(nom);
  const chemin = i < 0 ? undefined : process.argv[i + 1];
  if (!chemin) throw new Error("Usage : relever.mjs --cles <fichier> --videos <fichier>");
  return readFileSync(chemin, "utf8").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [id, nombre] of Object.entries(restesFacecam(lignes("--cles"), lignes("--videos")))) process.stdout.write(`${id}\t${nombre}\n`);
}
