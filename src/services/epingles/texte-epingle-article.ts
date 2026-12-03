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
  /** Secteur ou fonction visé, en clair (« les artisans du bâtiment ») ; à défaut, repéré dans le texte de l'article. */
  secteur?: string;
}

/** Réglages du site : domaine attendu par l'import, mention de contenu généré. */
export interface OptionsTexteEpingle {
  domaineSite: string;
  contenuIA: boolean;
  /** 1 (défaut) ou 2 : la seconde épingle d'un même article reçoit un texte alternatif d'une autre construction. */
  variante?: 1 | 2;
}

/** Secteurs et fonctions repérables dans un article (formes sans accent, minuscules) ; le premier qui correspond l'emporte. */
const SECTEURS: readonly { motif: RegExp; libelle: string }[] = [
  { motif: /\b(plombier|electricien|artisan|chantier|batiment|macon|couvreur|menuisier)/, libelle: "les artisans du bâtiment" },
  { motif: /\b(restaurant|restaurateur|traiteur|boulanger|boulangerie|hotel)/, libelle: "les restaurateurs et commerçants de bouche" },
  { motif: /\b(comptable|comptabilite|expert-comptable|facturation|tresorerie)/, libelle: "les cabinets comptables et services financiers" },
  { motif: /\b(immobilier|agent immobilier|agence immobiliere|syndic)/, libelle: "les agences immobilières" },
  { motif: /\b(avocat|notaire|juridique|cabinet d'avocats)/, libelle: "les professions juridiques" },
  { motif: /\b(recrutement|ressources humaines|rh|paie|salaries)/, libelle: "les responsables des ressources humaines" },
  { motif: /\b(e-commerce|boutique en ligne|commerce|magasin|vente en ligne)/, libelle: "les commerçants" },
  { motif: /\b(medecin|cabinet medical|kine|dentiste|sante)/, libelle: "les professionnels de santé" },
  { motif: /\b(transport|logistique|livraison|flotte)/, libelle: "les entreprises de transport et de logistique" },
];

const sansAccents = (t: string): string => [...t.normalize("NFD")].filter((c) => c.charCodeAt(0) < 0x300 || c.charCodeAt(0) > 0x36f).join("");

/** Secteur ou fonction de l'article : celui qui est donné, sinon le premier repéré dans le titre, la question ou la réponse. */
export function secteurDeLArticle(a: Pick<ArticlePourEpingle, "titre" | "question" | "reponse" | "secteur">): string | undefined {
  const donne = a.secteur?.replace(/\s+/g, " ").trim();
  if (donne) return donne;
  const texte = sansAccents(`${a.titre} ${a.question} ${a.reponse}`).toLowerCase();
  return SECTEURS.find((s) => s.motif.test(texte))?.libelle;
}

/** Texte alternatif propre à l'épingle : sujet, secteur quand il est connu, titre inscrit, adresse ; deux constructions distinctes. */
function texteAlternatifArticle(o: { titreImage: string; motCle: string; secteur?: string; domaine: string; variante: 1 | 2 }): string {
  const { titreImage, motCle, secteur, domaine } = o;
  if (o.variante === 2) {
    const pour = secteur ? `, à l'attention de ${secteur}` : "";
    return `Visuel vertical à lire sur mobile : le titre « ${titreImage} » ressort en grand sur un fond sobre, avec le thème ${motCle} mis en valeur${pour}, et l'adresse ${domaine} tout en bas.`;
  }
  const pour = secteur ? `, pensé pour ${secteur}` : "";
  return `Image verticale qui présente l'article sur ${motCle}${pour} : le titre « ${titreImage} » en grand au centre, puis l'adresse ${domaine} en pied de page.`;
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
  const texteAlternatif = texteAlternatifArticle({
    titreImage,
    motCle,
    secteur: secteurDeLArticle(a),
    domaine: o.domaineSite,
    variante: o.variante === 2 ? 2 : 1,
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
