/**
 * Mots refusés à l'ENVOI vers Buffer (règle éditoriale permanente : ces mots ne sont jamais publiés) : chacun, seul,
 * suffit à refuser le texte du post comme le premier commentaire. Insensible à la casse, aux accents, aux caractères
 * invisibles (y compris toute la catégorie Cf) et aux mots collés en camelCase (#MotMot). Les mots voisins légitimes
 * restent autorisés.
 * Fichier à part : il ne touche pas aux règles d'interdits du studio.
 */
const J = (...p: string[]) => p.join("");
const FAMILLE = J("cert", "ifi");
const NOM_QUALITE = J("quali", "opi");

const RACINES: readonly { libelle: string; motif: RegExp }[] = [
  // Famille du participe : la racine sans frontière de gauche (préfixes, mots collés, #mot-dièse) ; seule la série
  // « -cat » est exclue (certificat, certificateur…), sauf si elle devient « -cation » (le nom du processus, refusé).
  { libelle: J("cert", "ifié"), motif: new RegExp(`${FAMILLE}(?!cat(?!ion))`) },
  // Nom du label qualité : la racine seule, sans aucune frontière (aucun mot légitime ne la contient).
  { libelle: J("Quali", "opi"), motif: new RegExp(NOM_QUALITE) },
];

// Caractères invisibles écrits en séquences d'échappement : trait d'union conditionnel, espaces sans largeur,
// joint de mot, marques de formatage (U+180E, U+200B-U+200F, U+2028-U+202E, U+2060-U+206F), BOM, tout le reste de Cf.
const INVISIBLES = /[\u00AD\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]|\p{Cf}/gu;
// Espaces étroites ou insécables : gardées comme espace, ou supprimées pour couper un mot en deux.
const ESPACES_INSECABLES = /[\u00A0\u2007\u2009\u200A\u202F]/g;
// Marques combinantes (accents) retirées après NFKD.
const ACCENTS = /[\u0300-\u036F]/g;

/** Texte à plat : compatibilité (ligature fi…), sans invisibles ni accents, minuscules ; mots collés séparés si demandé. */
function aplatir(t: string, insecableSupprimee: boolean, separerCamel: boolean): string {
  const sansCamel = t
    .replace(ESPACES_INSECABLES, insecableSupprimee ? "" : " ") // avant NFKD, qui les convertirait en espace
    .normalize("NFKD")
    .replace(INVISIBLES, "")
    .replace(ACCENTS, "");
  return (separerCamel ? sansCamel.replace(/([a-z])([A-Z])/g, "$1 $2") : sansCamel).toLowerCase();
}

/** Les mots interdits présents dans ce texte (libellés, sans doublon). PUR. */
export function motsInterditsEnvoi(texte: string): string[] {
  // Lectures : espace insécable gardée puis supprimée (coupe au milieu d'un mot) ; camelCase coupé ou non (nom collé).
  const lectures = [aplatir(texte, false, true), aplatir(texte, true, true), aplatir(texte, true, false)];
  return RACINES.filter((r) => lectures.some((n) => r.motif.test(n))).map((r) => r.libelle);
}

// Interdits supplémentaires de l'ENVOI ZERNIO (STU-D1). Buffer, lui, les refuse déjà par ses « interdits communs » (messages
// distincts, testés) : la liste partagée ci-dessus reste donc inchangée pour ne pas altérer ces messages.
const RACINES_ZERNIO: readonly { libelle: string; motif: RegExp }[] = [
  // Ville interdite : la racine, sans frontière (mots collés, #mot-dièse).
  { libelle: J("Gre", "noble"), motif: new RegExp(J("gre", "noble")) },
  // Promesse de gain : l'expression entière, espaces multiples tolérés (le texte est mis à plat avant la recherche).
  { libelle: J("Aucun gain ", "garanti"), motif: new RegExp(J("aucun\\s+gain\\s+", "garanti")) },
];

/** Mots interdits à l'envoi Zernio : ceux de la liste partagée + la ville interdite + la promesse de gain. PUR. */
export function motsInterditsEnvoiZernio(texte: string): string[] {
  const lectures = [aplatir(texte, false, true), aplatir(texte, true, true), aplatir(texte, true, false)];
  const extra = RACINES_ZERNIO.filter((r) => lectures.some((n) => r.motif.test(n))).map((r) => r.libelle);
  return [...motsInterditsEnvoi(texte), ...extra];
}

// ─── Liste partagée des textes interdits SUR LE SITE (plan « infographies sur pages », § 2.7) ───────────────────────────
// Elle ne s'applique qu'à l'ÉLIGIBILITÉ d'une épingle à sa page du site (St-1), jamais à l'envoi Zernio ni Buffer : ces
// deux listes restent inchangées pour ne refuser aucune épingle saine. Mots entiers, insensible à la casse et aux accents.
// Le site en garde une copie identique, testée sur le même fichier d'exemples (docs/epingles/contrat/textes-interdits.exemples.json).

/** Pages qui peuvent nommer Grenoble (page Grenoble des implantations, décision D13 : à renseigner quand son chemin est arrêté). */
export const CHEMINS_GRENOBLE_AUTORISES: readonly string[] = [];

const BORD_G = "(?<![a-z0-9])";
const BORD_D = "(?![a-z0-9])";
const mot = (corps: string) => new RegExp(`${BORD_G}(?:${corps})${BORD_D}`);

const TEXTES_SITE: readonly { libelle: string; motif: RegExp }[] = [
  { libelle: "Williams seul", motif: mot("williams\\s+seul") },
  { libelle: "son équipe", motif: mot("son\\s+equipe") },
  { libelle: "lui-même", motif: mot("lui[-\\s]?meme") },
  { libelle: "Estonie", motif: mot("estonie") },
  { libelle: "générée par IA", motif: mot("gener(?:e|ee|es|ees)\\s+(?:par|avec)\\s+(?:l['’]\\s*|une?\\s+)?(?:ia|intelligence\\s+artificielle)|generated\\s+(?:by|with)\\s+(?:an?\\s+)?(?:ai|artificial\\s+intelligence)") },
  { libelle: "Aucun gain garanti", motif: mot("aucun\\s+gain\\s+garanti") },
  { libelle: "frais de déplacement", motif: mot("frais\\s+de\\s+deplacements?") },
];
// « OÜ » (forme légale estonienne) : le tréma compte, sinon « ou » (le mot français) serait refusé partout.
const FORME_OU = /(?<![\p{L}\p{N}])O(?:Ü|Ü)(?![\p{L}\p{N}])/iu;
const GRENOBLE = mot("grenoble");

/** Textes interdits sur le site dans ce texte (libellés, sans doublon) : liste partagée du Studio + § 2.7. `chemin` : page visée. PUR. */
export function motsInterditsSite(texte: string, chemin?: string): string[] {
  const lectures = [aplatir(texte, false, false), aplatir(texte, true, false)];
  const trouves = [...motsInterditsEnvoi(texte), ...TEXTES_SITE.filter((r) => lectures.some((n) => r.motif.test(n))).map((r) => r.libelle)];
  const brut = texte.normalize("NFC").replace(INVISIBLES, "");
  if (FORME_OU.test(brut) || FORME_OU.test(brut.normalize("NFD"))) trouves.push("OÜ");
  if (lectures.some((n) => GRENOBLE.test(n)) && !(chemin !== undefined && CHEMINS_GRENOBLE_AUTORISES.includes(chemin))) trouves.push("Grenoble");
  return [...new Set(trouves)];
}
