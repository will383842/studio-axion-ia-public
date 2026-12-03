/**
 * Contrôle PUR d'un créneau avant validation automatique (Pinterest d'abord).
 * Rien n'est écrit ici : le service `validerAutomatiquementCreneaux` s'en sert, puis valide par la voie manuelle.
 *
 * Un créneau n'est « complet et conforme » que si :
 *  - le texte de chaque réseau prévu est présent, non vide et n'est pas un texte d'exemple ;
 *  - il porte un visuel (`visuelId`) ;
 *  - pour Pinterest, il a un lien de destination ;
 *  - aucun texte ne contient de prix (symbole €, « euros », « HT », « TTC »…) ;
 *  - aucun mot interdit n'y figure (« Grenoble », « Aucun gain garanti », « OÜ », « Estonie ») ;
 *  - il n'est ni déjà validé, ni retiré, ni refusé.
 */
import { contientPrix } from "@/domaine/epingles/prix";
import type { IdReseau } from "@/domaine/types";
import type { CreneauEditorial } from "./types";

/**
 * Ce que le contrôle lit d'un créneau. Le lien de destination d'une épingle n'est pas rangé sur le créneau mais sur son
 * visuel : l'appelant le passe à côté (champ `lien`), ce qui garde la fonction pure.
 */
export type CreneauAControlerAuto = Pick<
  CreneauEditorial,
  "statut" | "textes" | "heuresParReseau" | "visuelId" | "valideeLe" | "refuseLe" | "retireLe"
> & {
  /** Lien de destination de l'épingle (visuel), requis pour Pinterest. */
  lien?: string;
};

export type ControleValidationAuto = { ok: true } | { ok: false; raisons: string[] };

const NOMS_RESEAU: Readonly<Record<string, string>> = {
  pinterest: "Pinterest",
  linkedin: "LinkedIn",
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  youtube: "YouTube",
  "youtube-shorts": "YouTube Shorts",
};

const nomReseau = (reseau: string): string => NOMS_RESEAU[reseau] ?? reseau;

/** Minuscules sans accents : « Grenoble », « GRENOBLE » et « Grenoblè » se lisent pareil. */
const minusculeSansAccents = (texte: string): string =>
  texte
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

/** « OÜ » (suffixe estonien) : le tréma compte, sinon le mot français « ou » serait refusé partout. */
const O_U_DIAERESE = /oü/u;

const MOTS_INTERDITS: readonly { libelle: string; motif: RegExp }[] = [
  { libelle: "Grenoble", motif: /grenoble/ },
  { libelle: "« Aucun gain garanti »", motif: /aucun\s+gain\s+garanti/ },
  { libelle: "Estonie", motif: /estonie/ },
];

/** « Gabarit » et « à compléter » : refusés seulement si la légende ENTIÈRE est ce marqueur (ou le COMMENCE suivi de ponctuation/espace). */
const MARQUEURS_DEBUT: readonly string[] = [
  "gabarit",
  "a completer",
];

const TEXTES_EXEMPLE_DEBUT: readonly string[] = [
  "texte d'exemple",
  "texte exemple",
  "exemple de texte",
  "texte de demonstration",
  "votre texte ici",
  "texte a completer",
];

/** Normalise : sans accents, minuscules, apostrophe ’ en ', espaces réduits. */
const normaliser = (texte: string): string =>
  minusculeSansAccents(texte).replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();

const estTexteExemple = (texte: string): boolean => {
  const n = normaliser(texte);
  if (/\{\{.*?\}\}/.test(n)) return true;
  if (/^\[[^\]]*\]$/.test(n) || /^<[^<>]*>$/.test(n)) return true;
  if (/^x{3,}$/.test(n)) return true;
  // « Lorem ipsum » et les textes d'exemple connus : refusés dès qu'ils COMMENCENT la légende (comportement d'origine).
  if (n.startsWith("lorem ipsum") || TEXTES_EXEMPLE_DEBUT.some((e) => n.startsWith(e))) return true;
  return MARQUEURS_DEBUT.some((m) => n.startsWith(m) && /^[\s\p{P}]*$/u.test(n.slice(m.length)));
};

/** Vrai si tout est complet et conforme. Sinon, une phrase simple par raison, dans l'ordre des règles. */
export function controlerValidationAuto(creneau: CreneauAControlerAuto): ControleValidationAuto {
  const raisons = new Set<string>();
  const ajouter = (raison: string) => raisons.add(raison);

  const reseaux = [
    ...new Set([...Object.keys(creneau.heuresParReseau ?? {}), ...Object.keys(creneau.textes ?? {})]),
  ] as IdReseau[];

  // 1. Le texte de chaque réseau prévu : présent, non vide, jamais un texte d'exemple.
  if (reseaux.length === 0) ajouter("Aucun texte de réseau.");
  for (const reseau of reseaux) {
    const texte = creneau.textes?.[reseau]?.texte ?? "";
    if (!texte.trim()) ajouter(`Texte du réseau ${nomReseau(reseau)} absent.`);
    else if (estTexteExemple(texte)) ajouter(`Texte du réseau ${nomReseau(reseau)} : c'est encore un texte d'exemple.`);
  }

  // 2. Le visuel.
  if (!creneau.visuelId?.trim()) ajouter("Visuel absent.");

  // 3. Pinterest : le lien de destination de l'épingle.
  if (reseaux.includes("pinterest") && !creneau.lien?.trim()) ajouter("Lien de destination absent pour Pinterest.");

  // 4. Aucun prix, 5. aucun mot interdit : sur le texte, le premier commentaire et le lien.
  const contenus = reseaux.flatMap((reseau) => {
    const texte = creneau.textes?.[reseau];
    return texte ? [texte.texte ?? "", texte.premierCommentaire ?? ""] : [];
  });
  const lien = creneau.lien?.trim();
  if (lien) contenus.push(lien);

  if (contenus.some((contenu) => contientPrix(contenu))) ajouter("Un prix ne doit pas figurer dans la publication.");
  for (const { libelle, motif } of MOTS_INTERDITS) {
    if (contenus.some((contenu) => motif.test(minusculeSansAccents(contenu)))) ajouter(`Mot interdit : ${libelle}.`);
  }
  if (contenus.some((contenu) => O_U_DIAERESE.test(contenu.normalize("NFC").toLowerCase()))) ajouter("Mot interdit : « OÜ ».");

  // 6. Ni déjà validé, ni retiré, ni refusé.
  if (creneau.refuseLe) ajouter("Refusé : il ne se valide pas seul.");
  if (creneau.retireLe) ajouter("Retiré du calendrier : il ne se valide pas seul.");
  if (creneau.statut === "archive" && !creneau.refuseLe && !creneau.retireLe) ajouter("Archivé : il ne se valide pas seul.");
  if (
    creneau.valideeLe ||
    creneau.statut === "valide" ||
    creneau.statut === "programme" ||
    creneau.statut === "publie" ||
    creneau.statut === "echec"
  ) {
    ajouter("Déjà validé : la validation automatique ne le refait pas.");
  }

  return raisons.size > 0 ? { ok: false, raisons: [...raisons] } : { ok: true };
}
