/**
 * TEXTE PINTEREST D'UN ARTICLE (Q1b) : titre avec le mot-clé, description = la question du dirigeant puis la réponse (limite de Pinterest, coupée en fin de phrase), texte alternatif qui décrit l'image, texte de l'image. Contrôlé par les règles de l'import (format-lot, qualite-texte) et du gabarit d'image. PUR, aucun appel.
 */
import "server-only";
import { schemaEpingle } from "@/domaine/epingles/format-lot";
import { motsSignificatifs, raisonsQualiteEpingle } from "@/domaine/epingles/qualite-texte";
import { DESCRIPTION_EPINGLE_MAX } from "@/fournisseurs/publication/epingle-limites";
import { controlerImageArticle, type EntreeImageArticle } from "@/services/epingles/rendu-image-article";

/** Article reçu du site (fiche S1s) : tout ce qu'il faut pour fabriquer le texte et l'image d'une épingle. */
export interface ArticlePourEpingle {
  titre: string;
  motCle: string;
  question: string;
  reponse: string;
  url: string;
  /** Titre Pinterest voulu ; par défaut le titre de l'article. */
  titrePinterest?: string;
  /** Titre de l'image voulu ; par défaut le titre retenu pour l'épingle. */
  titreImage?: string;
  /** Secteur ou fonction visé, en clair (« les artisans du bâtiment ») ; à défaut, absent du texte : il n'est jamais deviné. */
  secteur?: string;
}

/** Réglages du site : domaine attendu par l'import, mention de contenu généré. */
export interface OptionsTexteEpingle {
  domaineSite: string;
  contenuIA: boolean;
}

/** Empreinte stable (FNV-1a) d'un texte : choisit la tournure du texte alternatif d'après le slug de l'article. */
function empreinte(texte: string): number {
  let h = 2166136261;
  for (let i = 0; i < texte.length; i++) h = Math.imul(h ^ texte.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Dernier segment de l'adresse (le slug de l'article) ; à défaut, l'adresse entière. */
const slugDeLUrl = (url: string): string => url.split(/[?#]/)[0].split("/").filter(Boolean).pop() ?? url;

interface EntreeAlt {
  /** Titre inscrit sur l'image, entre guillemets français, suivi du titre Pinterest quand il diffère (règle 7 : l'un ou l'autre peut être contrôlé). */
  citation: string;
  motCle: string;
  /** Secteur fourni par l'appelant ; jamais deviné. */
  secteur?: string;
  domaine: string;
  /** Vrai seulement si l'image souligne bien un mot du titre. */
  souligne: boolean;
}

/** Tournures du texte alternatif ; chacune décrit l'image réelle : titre en grand, adresse en pied, mot souligné d'orange si c'est vrai. */
const TOURNURES: readonly ((e: EntreeAlt) => string)[] = [
  (e) => `Image verticale qui présente l'article sur ${e.motCle}${e.secteur ? `, pensé pour ${e.secteur}` : ""} : ${e.citation} en grand${e.souligne ? ", un mot du titre souligné d'orange," : ""} puis l'adresse ${e.domaine} en pied de page.`,
  (e) => `Visuel à lire sur mobile, sur ${e.motCle} : ${e.citation} s'affiche en grand sur un fond sobre${e.souligne ? ", un mot du titre souligné d'orange" : ""}, et l'adresse ${e.domaine} tout en bas${e.secteur ? ", à l'attention de " + e.secteur : ""}.`,
  (e) => `Sur le thème ${e.motCle}, une affiche verticale où figure ${e.citation}${e.secteur ? ` pour ${e.secteur}` : ""}${e.souligne ? ", avec un mot du titre souligné d'orange" : ""} ; l'adresse ${e.domaine} est inscrite en bas de l'image.`,
  (e) => `${e.citation} : voilà ce que l'on lit en grand sur cette image verticale${e.souligne ? ", un mot du titre souligné d'orange" : ""}. Elle porte sur ${e.motCle}${e.secteur ? ` et s'adresse à ${e.secteur}` : ""}, avec ${e.domaine} en pied de page.`,
  (e) => `Une image au format vertical, facile à lire sur un téléphone, pour l'article ${e.motCle}${e.secteur ? ` destiné à ${e.secteur}` : ""} : le titre ${e.citation} occupe le centre${e.souligne ? ", un mot du titre souligné d'orange" : ""}, l'adresse ${e.domaine} ferme la page.`,
  (e) => `En pied de page, l'adresse ${e.domaine} ; au centre, ${e.citation} en grand${e.souligne ? " avec un mot du titre souligné d'orange" : ""}. Une image verticale sur ${e.motCle}${e.secteur ? `, écrite pour ${e.secteur}` : ""}.`,
  (e) => `Pour qui s'intéresse à ${e.motCle}${e.secteur ? `, et plus encore pour ${e.secteur}` : ""} : une image verticale qui met ${e.citation} en grand${e.souligne ? ", un mot du titre souligné d'orange," : ""} et rappelle l'adresse ${e.domaine} en bas.`,
];

/** Texte alternatif propre à l'épingle : tournure choisie par l'empreinte du slug ; sujet, titre(s) inscrit(s), adresse. */
function texteAlternatifArticle(slug: string, e: EntreeAlt): string {
  return TOURNURES[empreinte(slug) % TOURNURES.length](e);
}

/** Texte complet et image d'une épingle d'article, ou toutes les raisons du refus (aucune pièce partielle). */
export type TexteEpingleArticle =
  | {
      ok: true;
      texte: { titre: string; description: string; texteAlternatif: string; url: string; motCle: string; contenuIA: boolean };
      image: EntreeImageArticle;
    }
  | { ok: false; raisons: string[] };

const norm = (texte: string): string => texte.replace(/\s+/g, " ").trim();

/** Mots d'un texte (porteurs d'une lettre ou d'un chiffre), séparés par des espaces. */
const compterMots = (texte: string): number => texte.split(/\s+/).filter((mot) => /[\p{L}\p{N}]/u.test(mot)).length;

/** Positions juste après « . », « ! » ou « ? » suivis d'une espace ou de la fin du texte. */
function finsDePhrase(texte: string): number[] {
  const positions: number[] = [];
  for (let i = 0; i < texte.length; i++) {
    const signe = texte[i];
    if ((signe === "." || signe === "!" || signe === "?") && (i + 1 === texte.length || texte[i + 1] === " ")) positions.push(i + 1);
  }
  return positions;
}

/**
 * Mot du titre de l'image à mettre en valeur : le plus long dont la forme normalisée est un mot significatif du mot-clé.
 * Absent si aucun mot du titre ne vient du mot-clé. À longueur égale, le premier mot du titre l'emporte.
 */
function motCleDeImage(titreImage: string, motCle: string): string | undefined {
  const motsDuMotCle = new Set(motsSignificatifs(motCle));
  const candidats = titreImage
    .split(/\s+/)
    .filter((mot) => /[\p{L}\p{N}]/u.test(mot))
    .map((mot) => {
      const vientDuMotCle = motsSignificatifs(mot).some((forme) => motsDuMotCle.has(forme));
      const propre = mot.replace(/[^\p{L}\p{N}'’-]/gu, "");
      return vientDuMotCle && propre.length > 0 ? propre : undefined;
    })
    .filter((mot): mot is string => mot !== undefined);
  return [...candidats].sort((a, b) => b.length - a.length)[0];
}

/**
 * Pour A1 : la ligne de lot = { ...ligneLotDepuisTheme(...) ou ligneLotImageArticle(...), motCle: texte.motCle } ;
 * sans motCle, les contrôles stricts de Q1a ne s'appliquent pas.
 */
export function texteEpingleArticle(a: ArticlePourEpingle, o: OptionsTexteEpingle): TexteEpingleArticle {
  const raisons: string[] = [];
  const titre = norm(a.titrePinterest ?? a.titre);
  const question = norm(a.question);
  const reponse = norm(a.reponse);
  const motCle = norm(a.motCle);

  // 2. La question du dirigeant : une vraie question, assez longue.
  if (!question.endsWith("?")) raisons.push("question : elle doit finir par « ? »");
  if (compterMots(question) < 5) raisons.push("question : trop courte pour une vraie question de dirigeant");

  // 3. Description : la question puis la réponse, coupée en fin de phrase à la limite de Pinterest.
  let description = `${question} ${reponse}`.trim();
  if (description.length > DESCRIPTION_EPINGLE_MAX) {
    const coupe = finsDePhrase(description)
      .filter((position) => position <= DESCRIPTION_EPINGLE_MAX && position > question.length)
      .pop();
    if (coupe === undefined) raisons.push(`description : réponse trop longue sans fin de phrase avant ${DESCRIPTION_EPINGLE_MAX} signes`);
    else description = description.slice(0, coupe);
  }

  // 4. Image : titre et pied, mot-clé pris dans le titre ; les règles du gabarit s'appliquent.
  const titreImage = norm(a.titreImage ?? titre);
  const pied = o.domaineSite;
  const motCleImage = motCleDeImage(titreImage, a.motCle);
  const image: EntreeImageArticle = motCleImage === undefined ? { titre: titreImage, pied } : { titre: titreImage, pied, motCle: motCleImage };
  raisons.push(...controlerImageArticle(image));

  // 5. Texte alternatif : propre à l'épingle, il décrit l'image (80 signes au moins, seuil de l'affichage sur le site, plan 2.4), titre cité.
  // Une seule épingle par article : la tournure ne dépend que du slug. Si le titre Pinterest diffère du titre de l'image, les deux sont cités.
  const citation = titre === titreImage ? `« ${titreImage} »` : `« ${titreImage} » (titre de l'épingle : « ${titre} »)`;
  const secteur = a.secteur ? norm(a.secteur) : "";
  const texteAlternatif = texteAlternatifArticle(slugDeLUrl(a.url), {
    citation,
    motCle,
    secteur: secteur || undefined,
    domaine: o.domaineSite,
    souligne: motCleImage !== undefined,
  });

  // 6. Contrôles de l'import et de la qualité, sans recopier aucune règle.
  const parse = schemaEpingle(o.domaineSite).safeParse({
    titre,
    description,
    url: a.url,
    tableau: "controle",
    texteAlternatif,
    contenuIA: o.contenuIA,
    image: "controle.png",
    motCle: a.motCle,
  });
  if (!parse.success) raisons.push(...parse.error.issues.map((issue) => issue.message));
  raisons.push(...raisonsQualiteEpingle({ titre, description, texteAlternatif, url: a.url, motCle: a.motCle }));

  if (raisons.length > 0) return { ok: false, raisons };

  // 7. Tout est conforme : le texte et l'image sont rendus ensemble.
  return { ok: true, texte: { titre, description, texteAlternatif, url: a.url, motCle, contenuIA: o.contenuIA }, image };
}
