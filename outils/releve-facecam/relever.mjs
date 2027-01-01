/**
 * RELEVÉ PAR VIDÉO du face caméra (X-40). Lit deux extractions de la base, écrit sur la sortie seulement, une ligne JSON
 * par version de vidéo. Jamais de titre, de texte dit, de détail libre ni d'adresse : seuls les champs nommés ici sortent.
 *
 *   node outils/releve-facecam/relever.mjs --travaux <travaux.json> --versions <versions.json>
 *
 * Chaque fichier : un tableau des documents (ou de lignes { data }), extrait par la session de mise en ligne, HORS dépôt.
 * Champ absent : « non mesuré », jamais 0.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const NON = "non mesuré";

export function documents(chemin) {
  const brut = JSON.parse(readFileSync(chemin, "utf8"));
  if (!Array.isArray(brut)) throw new Error(`${chemin} : un tableau JSON est attendu`);
  return brut.map((d) => d?.data ?? d);
}

/** Identifiant, clé d'étape ou étiquette de version : jamais une phrase ni une adresse. */
const jeton = (v) => (typeof v === "string" && /^[A-Za-z0-9._:-]{1,80}$/.test(v) ? v : NON);
const nombre = (v) => (Number.isFinite(v) ? v : NON);

function essaisParEtape(travail) {
  const etapes = Object.entries(travail?.parametres?.chaine?.travaux ?? {}).filter(([nom, s]) => jeton(nom) !== NON && Number.isFinite(s?.essais));
  return etapes.length ? Object.fromEntries(etapes.map(([nom, s]) => [nom, s.essais])) : NON;
}

/** X-09 : `resultat.calcul` de chaque étape (même lecture que `tempsParEtape`) : calcul et attente, toujours à part. */
function calculs(travail) {
  return Object.entries(travail?.parametres?.chaine?.travaux ?? {}).flatMap(([nom, s]) => (jeton(nom) !== NON && s?.resultat?.calcul ? [[nom, s.resultat.calcul]] : []));
}

function dureesParEtape(travail) {
  const etapes = calculs(travail).filter(([, c]) => Number.isFinite(c.dureeSec));
  return etapes.length ? Object.fromEntries(etapes.map(([nom, c]) => [nom, { calculSec: c.dureeSec, attenteSec: nombre(c.attenteSec) }])) : NON;
}

function picMemoire(travail) {
  const pics = calculs(travail).map(([, c]) => c.picMo).filter((x) => Number.isFinite(x));
  return pics.length ? Math.max(...pics) : NON;
}

function controles(bilan) {
  if (!Array.isArray(bilan?.lignes)) return NON;
  const comptes = { reussi: 0, averti: 0, rate: 0, "non-fait": 0 };
  for (const l of bilan.lignes) if (Object.hasOwn(comptes, l?.etat)) comptes[l.etat]++;
  return comptes;
}

function duree(travail) {
  const s = Math.round((Date.parse(travail?.termineLe) - Date.parse(travail?.debuteLe ?? travail?.creeLe)) / 1000);
  return Number.isFinite(s) && s >= 0 ? s : NON;
}

export function relever(travaux, versions) {
  return versions
    .filter((v) => v?.commande?.formatId === "facecam")
    .map((v) => {
      // Le dernier travail de fabrication de cette version fait foi.
      const travail = travaux
        .filter((t) => t?.versionId === v.id && (t.type === "fabrication" || t.type === "retouche"))
        .sort((a, b) => String(a.creeLe).localeCompare(String(b.creeLe)))
        .at(-1);
      const montage = v.projetMontage;
      const cout = v.coutReel;
      return {
        video: jeton(v.videoId),
        version: jeton(v.id),
        numero: nombre(v.numero),
        dureeSec: duree(travail),
        essais: essaisParEtape(travail),
        // « non mesuré » tant que le travail ne porte pas de `calcul`.
        dureeParEtape: dureesParEtape(travail),
        picMemoire: picMemoire(travail),
        controles: controles(montage?.controleFin),
        style: nombre(montage?.styleNumero),
        chaine: jeton(montage?.chaine),
        versionCode: jeton(montage?.versionCode),
        cout: Number.isFinite(cout?.centimes) ? { centimes: cout.centimes, devise: jeton(cout.devise) } : NON,
      };
    });
}

function principal() {
  const args = process.argv.slice(2);
  const option = (nom) => {
    const i = args.indexOf(nom);
    return i === -1 ? undefined : args[i + 1];
  };
  const fichierTravaux = option("--travaux");
  const fichierVersions = option("--versions");
  if (!fichierTravaux || !fichierVersions) {
    console.error("usage : node relever.mjs --travaux <fichier.json> --versions <fichier.json>");
    process.exit(2);
  }
  try {
    for (const ligne of relever(documents(fichierTravaux), documents(fichierVersions))) console.log(JSON.stringify(ligne));
  } catch (e) {
    // Jamais le contenu du fichier (texte dit possible) : seulement la nature de l'erreur.
    console.error(`ÉCHEC : fichier illisible (${e?.code ?? e?.name ?? "erreur"})`);
    process.exit(1);
  }
}

// Lancé directement seulement : `recette.mjs` importe `relever` sans lancer la commande.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) principal();
