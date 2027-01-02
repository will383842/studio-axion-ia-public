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

/**
 * D-15 : défauts semés, à PART de `CAS` (les images comparées de D-26 ne changent pas). Dessinés, sans personne réelle.
 * `qui` : « code » = les mesures seules doivent le trouver (`attendu`) ; « claude » = il faut regarder l'image ;
 * « personne » = image saine, aucun défaut à annoncer.
 */
const PLAN_SAIN = { debutSec: 0, finSec: 10, ratio: "9:16", yeuxLargeur: 0.5, yeuxHauteur: 0.34, visage: [0.3, 0.23, 0.4, 0.27], agrandissement: 1 };
const carteSemee = (textes, dureeSec = 4) => ({ id: "semee", sorte: "carte", debutSec: 2, finSec: 2 + dureeSec, textes, pleinEcran: false });
const seme = (id, dessin, qui, { centrePct = 65, elements = [], visageCache = [], attendu } = {}) => ({
  id,
  dessin,
  qui,
  ...(attendu ? { attendu } : {}),
  format: { ratio: "9:16", plans: [PLAN_SAIN], sousTitres: { centrePct } },
  elements,
  visageCache,
});

export const DEFAUTS_SEMES = [
  seme("carte-sur-visage", "Une carte posée sur le visage.", "code", { elements: [carteSemee(["Exemple"])], visageCache: [{ elementId: "semee" }], attendu: "visage-couvert" }),
  seme("sous-titre-sur-bouche", "Le sous-titre posé sur la bouche.", "code", { centrePct: 43, attendu: "sous-titres-sur-visage" }),
  seme("texte-hors-cadre", "Le sous-titre sous le bas de l'image.", "code", { centrePct: 97, attendu: "hors-cadre" }),
  seme("titre-trop-court", "Un titre de dix mots montré une seconde.", "code", { elements: [carteSemee(["un deux trois quatre cinq six sept huit neuf dix"], 1)], attendu: "lecture-trop-courte" }),
  seme("texte-coupe", "Un texte coupé à droite.", "claude", { elements: [carteSemee(["Exemple"])] }),
  seme("page-vide", "Une carte sans rien dedans.", "claude", { elements: [carteSemee([])] }),
  seme("image-noire", "Une image entièrement noire.", "claude"),
  seme("texte-jamais-dit", "Un texte que personne n'a dit ni choisi.", "claude", { elements: [carteSemee(["Inventé"])] }),
  seme("sous-titre-en-retard", "Un sous-titre affiché trois secondes après les mots.", "claude"),
  seme("plaquette-a-demi-sortie", "Une plaquette à moitié hors de l'écran.", "claude", { elements: [carteSemee(["Exemple"])] }),
  seme("sain-seul", "La personne et son sous-titre.", "personne"),
  seme("sain-carte", "Une carte lisible, loin du visage.", "personne", { elements: [carteSemee(["Exemple"])] }),
  seme("sain-titre", "Un titre de dix mots montré quatre secondes.", "personne", { elements: [carteSemee(["un deux trois quatre cinq six sept huit neuf dix"])] }),
];

/**
 * D-15, étape 6 : l'image de chaque défaut semé, en SVG de 1 080 × 1 920. La personne est un dessin, aucun fichier n'est
 * lu. Les défauts « à l'œil » restent à montrer à Claude (appel payant, jamais fait ici). PUR.
 */
const L = 1080;
const H = 1920;
const texteSvg = (t, x, y, corps, couleur, ancre = "middle") => `<text x="${x}" y="${y}" font-family="sans-serif" font-size="${corps}" font-weight="700" text-anchor="${ancre}" fill="${couleur}">${t}</text>`;

export function dessinDeDefaut(d) {
  const ouvre = `<svg xmlns="http://www.w3.org/2000/svg" width="${L}" height="${H}" viewBox="0 0 ${L} ${H}">`;
  if (d.id === "image-noire") return `${ouvre}<rect width="${L}" height="${H}" fill="#000000"/></svg>`;
  const morceaux = [`<rect width="${L}" height="${H}" fill="#8a8f96"/>`];
  const [x, y, l, h] = PLAN_SAIN.visage;
  const cx = (x + l / 2) * L;
  const cy = (y + h / 2) * H;
  morceaux.push(
    `<rect x="${cx - 330}" y="${(y + h) * H - 20}" width="660" height="${H}" rx="200" fill="#2f4858"/>`,
    `<ellipse cx="${cx}" cy="${cy}" rx="${(l * L) / 2}" ry="${(h * H) / 2}" fill="#d9a67e"/>`,
    `<circle cx="${cx - 75}" cy="${cy - 45}" r="18" fill="#222222"/><circle cx="${cx + 75}" cy="${cy - 45}" r="18" fill="#222222"/>`,
    `<path d="M ${cx - 80} ${cy + 110} Q ${cx} ${cy + 170} ${cx + 80} ${cy + 110}" stroke="#7a3b2e" stroke-width="16" fill="none"/>`,
  );
  if (d.id === "page-vide") morceaux.push(`<rect data-objet="page" x="0" y="0" width="${L}" height="${H}" fill="#f5efe2"/>`);
  else if (d.elements.length) {
    const place = {
      "carte-sur-visage": { x: 140, y: cy - 190 },
      "texte-coupe": { x: 560, y: 1500 },
      "plaquette-a-demi-sortie": { x: -400, y: 1500 },
    }[d.id] ?? { x: 140, y: 1500 };
    const textes = d.id === "texte-coupe" ? ["Exemple de texte coupé"] : d.elements[0].textes;
    // Deux mots par ligne : un titre long reste lisible dans sa carte.
    const mots = textes.join(" ").split(" ").filter(Boolean);
    const lignes = d.id === "texte-coupe" ? [textes[0]] : Array.from({ length: Math.ceil(mots.length / 4) }, (_, i) => mots.slice(i * 4, i * 4 + 4).join(" "));
    morceaux.push(`<rect data-objet="carte" x="${place.x}" y="${place.y}" width="800" height="340" rx="36" fill="#f5efe2"/>`, ...lignes.map((t, i) => texteSvg(t, place.x + 400, place.y + 190 + (i - (lignes.length - 1) / 2) * 80, 64, "#1b1b1b")));
  }
  const sousTitre = d.id === "sous-titre-en-retard" ? "il y a trois secondes" : "voici un exemple";
  const ligne = Math.round((d.format.sousTitres.centrePct / 100) * H);
  // La page vide n'a rien d'écrit : ni carte ni sous-titre.
  if (d.id !== "page-vide") morceaux.push(`<g data-objet="sous-titre" y="${ligne}" stroke="#000000" stroke-width="3">${texteSvg(sousTitre, L / 2, ligne + 24, 72, "#ffffff")}</g>`);
  // Le son n'est pas dans l'image : le retard se voit au repère des mots dits à cet instant.
  if (d.id === "sous-titre-en-retard") morceaux.push(texteSvg("[on entend : la suite de la phrase]", L / 2, H - 120, 44, "#ffffff"));
  return `${ouvre}${morceaux.join("")}</svg>`;
}
