/**
 * D-24c : « relis la vidéo », les logos, le seuil d'alerte et l'avant / après, dits au chat. PUR : aucun appel, aucun
 * dépôt. La phrase ENTIÈRE, sinon `null`. Rien n'est appliqué ni borné ici. Aucun appelant tant que le chat n'est pas
 * branché.
 */
export type OrdreVersion =
  | { sorte: "relire" }
  | { sorte: "logos"; geste: "aucun" | "remettre" }
  | { sorte: "logo"; nom: string; geste: "enlever" | "ajouter" }
  | { sorte: "seuil"; centimes: number }
  | { sorte: "avant-apres" };

/** Mêmes règles de lecture que les ordres de montage (D-24). */
const normaliser = (t: string) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’]/g, " ").replace(/(?<=[a-z])-(?=[a-z])/g, " ").replace(/[.!?]+\s*$/g, "").replace(/\s+/g, " ").trim();

const REGLES: readonly [RegExp, (m: RegExpExecArray) => OrdreVersion][] = [
  [/^(?:relis|reverifie) (?:la |ma |cette )?video$/, () => ({ sorte: "relire" })],
  [/^(?:aucun logo|sans logos?|pas de logos?|(?:enleve|retire|supprime) (?:tous )?les logos)$/, () => ({ sorte: "logos", geste: "aucun" })],
  [/^(?:remets|reprends) (?:tous )?les logos$/, () => ({ sorte: "logos", geste: "remettre" })],
  [/^(?:alerte|previens) moi (?:a partir de|au dela de|des|a) ([-−]?\d[\d ]*(?:[.,]\d+)?) ?(centimes?|euros?|€)$/, (m) => {
    const valeur = Number(m[1].replace("−", "-").replace(/ /g, "").replace(",", "."));
    return { sorte: "seuil", centimes: Math.round(m[2].startsWith("centime") ? valeur : valeur * 100) };
  }],
  [/^(?:montre(?: moi)?|fais(?: moi)? voir|je veux voir) (?:l |les images )?avant ?(?:\/|et)? ?apres$/, () => ({ sorte: "avant-apres" })],
];

/** Le nom se lit sur la phrase telle qu'écrite : ses majuscules et ses accents sont gardés. */
const UN_LOGO = /^(enl[eè]ve|retire|supprime|ajoute|mets) le logo (?:de |d['’])(.+?)\s*[.!]*$/iu;
/** « le logo de la fin » ne nomme aucune marque ; un nom de plus de trois mots est une autre phrase. */
const PAS_UNE_MARQUE = /^(?:la|le|les|l['’]|mon|ma|mes|notre|votre|ce|cette|fin|debut|début|gauche|droite|haut|bas|en|côté|cote)(?:\s|$)/iu;

export function ordreVersion(demande: string): OrdreVersion | null {
  const brut = demande.replace(/\s+/g, " ").trim();
  // Une question n'est jamais un ordre.
  if (brut.endsWith("?")) return null;
  const un = UN_LOGO.exec(brut);
  if (un) {
    const nom = un[2].trim();
    if (PAS_UNE_MARQUE.test(nom) || nom.split(" ").length > 3) return null;
    return { sorte: "logo", nom, geste: /^(?:ajoute|mets)$/i.test(un[1]) ? "ajouter" : "enlever" };
  }
  const lu = normaliser(brut);
  for (const [regle, ordre] of REGLES) {
    const m = regle.exec(lu);
    if (m) return ordre(m);
  }
  return null;
}

/**
 * Les entrées d'une version sans logos, ou avec les logos permis. « remettre » garde la clé `facecamLogos` vide : absente,
 * la retouche reprendrait le choix figé « aucun » et rien ne reviendrait.
 */
export function entreesPourLogos(entrees: Record<string, unknown>, geste: "aucun" | "remettre"): Record<string, unknown> {
  return { ...entrees, facecamLogos: geste === "aucun" ? { choix: "aucun" } : {} };
}
