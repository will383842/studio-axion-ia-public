/**
 * D-26 : jeu d'essai des images comparées. Tout est inventé : la « personne filmée » est un dessin, aucun texte ne
 * vient d'une vraie vidéo. PUR. Ajouté à ce jeu, jamais au banc `outils/banc-facecam` (ses prises sont comptées).
 *
 * @typedef {{ texte: string, debut: number, fin: number }} Mot
 * @typedef {"court" | "moyen" | "long"} NomTexte
 * @typedef {{ yeux: number, hauteur: number, suivi?: false }} Visage fractions de la hauteur de la prise
 * @typedef {"normal" | "bas" | "gros" | "absent"} NomVisage
 * @typedef {{ id: string, texte: NomTexte, visage: NomVisage, taille: 100 | 115 | 130, ratio: "9:16" | "4:5" | "1:1" | "16:9", fond: "moyen" | "blanc" | "sombre", carte?: "moitie-haute", images: number[] }} Cas
 */

/** Images par seconde des numéros d'image de `CAS`. */
export const FPS = 25;
export const DUREES_SEC = { court: 30, moyen: 60, long: 90 };
/** Carte posée sur le haut de l'image dans le cas `carte-haute` (s). */
export const CARTE_HAUTE = { debutSec: 6, finSec: 12 };

const DUREE_MOT = 0.3;
const PAS_MOT = 0.34;
const ms = (x) => Math.round(x * 1000) / 1000;

const TOURS = ["Ensuite", "Aussi", "Puis", "Enfin", "Ailleurs", "Demain", "Souvent", "Parfois", "Surtout"];
const PHRASES = [
  ["Voici", "un", "texte", "inventé", "pour", "l'essai."],
  ["Axion-IA", "prépare", "un", "accompagnement", "sur", "mesure."],
  ["La", "distance", "d'exemple", "est", "de", "12 000 km", "environ."],
  ["Chaque", "atelier", "range", "ses", "outils", "le", "soir."],
  ["Une", "lampe", "bien", "placée", "change", "la", "lecture."],
  ["Vient", "alors", "le", "réglage", "du", "micro."],
  ["Les", "yeux", "restent", "dans", "le", "tiers", "haut."],
  ["Un", "boulanger", "pétrit", "sa", "pâte", "avant", "l'aube."],
  ["La", "mesure", "peut", "commencer", "dès", "maintenant."],
];

/**
 * Les phrases reprises en boucle jusqu'à la durée, presque sans pause : aucun silence à couper, le temps du montage
 * reste celui du texte. Chaque tour commence par un mot différent, pour ne pas ressembler à une phrase redite.
 * @returns {Mot[]}
 */
function texteDe(duree) {
  const mots = [];
  for (let n = 0, depart = 0.2; ; n++) {
    const tour = Math.floor(n / PHRASES.length);
    const phrase = tour ? [TOURS[tour - 1], ...PHRASES[n % PHRASES.length]] : PHRASES[n % PHRASES.length];
    if (depart + phrase.length * PAS_MOT > duree) return mots;
    phrase.forEach((texte, i) => mots.push({ texte, debut: ms(depart + i * PAS_MOT), fin: ms(depart + i * PAS_MOT + DUREE_MOT) }));
    depart += phrase.length * PAS_MOT + 0.1;
  }
}

/** @type {Record<NomTexte, Mot[]>} */
export const TEXTES = { court: texteDe(DUREES_SEC.court), moyen: texteDe(DUREES_SEC.moyen), long: texteDe(DUREES_SEC.long) };

/** @type {Record<NomVisage, Visage>} Yeux et hauteur de l'ovale ; menton = yeux + 0,58 × hauteur. */
export const VISAGES = {
  normal: { yeux: 0.34, hauteur: 0.27 },
  bas: { yeux: 0.38, hauteur: 0.27 },
  gros: { yeux: 0.34, hauteur: 0.4 },
  // La personne est là, mais son visage n'est pas suivi : aucune piste.
  absent: { yeux: 0.34, hauteur: 0.27, suivi: false },
};

const SOURCE = { largeur: 3840, hauteur: 2160 };

/**
 * La piste du visage que l'aligneur aurait rendue pour ce dessin (forme `PisteVisage`) ; visage non suivi : `null`.
 * @param {Visage} visage
 * @param {number} dureeSec
 * @returns {import("../../src/briques/realisation/piste").PisteVisage | null}
 */
export function pisteDessinee(visage, dureeSec) {
  if (visage.suivi === false) return null;
  const h = visage.hauteur;
  const l = (h * 0.76 * SOURCE.hauteur) / SOURCE.largeur;
  /** @type {[number, number, number, number]} */
  const boite = [0.5 - l / 2, visage.yeux - 0.42 * h, l, h];
  const echantillons = Array.from({ length: Math.ceil(dureeSec * 2) + 1 }, (_, i) => ({ t: i / 2, yeuxX: 0.5, yeuxY: visage.yeux, boite, bouche: 0.3, confiance: 1 }));
  return { version: 1, largeurSource: SOURCE.largeur, hauteurSource: SOURCE.hauteur, imagesParSec: FPS, echantillons, visageTrouvePct: 100 };
}

/** Numéros d'image au milieu de `n` mots répartis dans le texte (ou dans la fenêtre donnée) : un sous-titre est à l'écran. */
function imagesAux(texte, n, fenetre) {
  const mots = TEXTES[texte].filter((m) => !fenetre || (m.debut >= fenetre.debutSec + 0.5 && m.fin <= fenetre.finSec - 0.5));
  return Array.from({ length: n }, (_, k) => {
    const m = mots[Math.floor(((k + 0.5) * mots.length) / n)];
    return Math.round(((m.debut + m.fin) / 2) * FPS);
  });
}

const TOUS = /** @type {const} */ (["court", "moyen", "long"]);

/** @param {string} id @param {Partial<Cas>} [extra] @returns {Cas} */
const particulier = (id, extra = {}) => ({ id, texte: "court", visage: "normal", taille: 100, ratio: "9:16", fond: "moyen", images: imagesAux("court", 2), ...extra });

/** @type {Cas[]} */
export const CAS = [
  ...TOUS.flatMap((texte) =>
    /** @type {const} */ (["9:16", "4:5", "1:1", "16:9"]).map((ratio) => ({
      id: `${texte}-${ratio.replace(":", "x")}`,
      texte,
      visage: /** @type {const} */ ("normal"),
      taille: /** @type {const} */ (100),
      ratio,
      fond: /** @type {const} */ ("moyen"),
      images: imagesAux(texte, ratio === "9:16" ? 12 : 3),
    })),
  ),
  particulier("visage-bas", { visage: "bas" }),
  particulier("gros-visage", { visage: "gros", taille: 115 }),
  particulier("plan-130", { taille: 130 }),
  particulier("visage-absent", { visage: "absent" }),
  particulier("fond-blanc", { fond: "blanc" }),
  particulier("fond-sombre", { fond: "sombre" }),
  particulier("carte-haute", { carte: "moitie-haute", images: imagesAux("court", 2, CARTE_HAUTE) }),
];
