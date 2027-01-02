/**
 * EFFETS INTERDITS EN FACE CAMÉRA (fiche D-22). PUR, importable partout.
 *
 * Liste UNIQUE, lue deux fois : par le chat avant tout appel à Claude (`interditDemande`, `trierDemande`), puis avant la
 * pose de chaque opération (`interditOperation`, dans `disponibiliteOperation`). Aucun réglage : un interdit ne
 * s'allume pas. En cas de doute sur une phrase, l'interdit ne se déclenche pas : le second contrôle rattrape ce qui
 * coûterait.
 */
import { estDemandeEffetRealiste } from "@/briques/effet-realiste/demande";
import type { OperationFacecam } from "./operations";
import { decouperDemande, morceauxEt, normaliserFrappe } from "./regles-simples";

export type IdInterdit =
  | "zoom-progressif"
  | "bandeau-nom"
  | "fond-modifie"
  | "decor-ia"
  | "ecran-vert"
  | "musique"
  | "avatar"
  | "image-inventee"
  | "effet-realiste"
  | "logo-recolore"
  | "couleurs-film"
  | "suivi-visage"
  | "calques-exploses"
  | "orbite"
  | "modele-absent";

export interface Interdit {
  id: IdInterdit;
  /** S'applique au texte passé par `normaliserFrappe`. */
  mots: RegExp;
  phrase: string;
  remplacement: string | null;
}

const MOTS: Record<IdInterdit, RegExp> = {
  "zoom-progressif": /\bzoom\w*\b.*\b(lent|lente|lentement|progressi\w*|doucement|petit a petit|flou|floue)\b|\b(lent|lente|progressif|progressivement|doucement)\b.*\bzoom\w*\b/,
  "bandeau-nom": /\b(bandeau|banniere|etiquette|synthe)\b.*\b(nom|prenom|fonction)\b|\b(affiche\w*|ecri\w*|mets?|ajoute\w*)\b.{0,20}\bmon (nom|prenom)\b|^(?:et |puis )?(?:avec )?mon (nom|prenom)(?: et (?:ma )?fonction)? en bas\b/,
  "fond-modifie": /\b(flout\w*|floue?|chang\w*|remplac\w*|enlev\w*|retir\w*|supprim\w*|efface\w*|modifi\w*)\b.{0,25}(?<!musique de )(?<!bruit de )(?<!bruits de )\b(fond|arriere plan)\b(?! (sonore|musical|vert|de musique|(de (la|cette|ma) |d une |des )cartes?\b))/,
  "decor-ia": /\b(chang\w*|remplac\w*|invent\w*|autre|nouveau|mets? moi dans)\b.{0,30}\bdecors?\b|\bdecor (par )?(l )?ia\b|\bmets? moi dans (un|une) (bureau|studio|bibliotheque|salon|ville|plage|foret)\b/,
  "ecran-vert": /\b(fond|ecran) verts?\b|\bincrust\w*\b.{0,25}\b(fond|decor|ecran)\b/,
  musique: /\b(mets?|mettre|mettez|ajoute\w*|rajoute\w*|pose\w*|change\w*|veux|voudrais|faut|avec|fais|lance\w*)\b.{0,40}\b(musiques?|musicale?s?|chansons?|melodies?)\b|^(une? |de la )?(musique|chanson|melodie)\b/,
  avatar: /\bavatars?\b|\bclon\w*\b|\bdouble (numerique|virtuel)\b|\bpersonnage (virtuel|numerique)\b/,
  "image-inventee": /\b(images?|photos?|videos?|illustrations?)\b.{0,25}\b(generee?s?|inventee?s?|creee?s?|fabriquee?s?|faites?) par (l |une )?(ia|intelligence artificielle)\b|\b(gener\w*|invent\w*)\b.{0,25}\b(images?|photos?|videos?)\b|\b(images?|photos?|videos?) (par )?(l )?ia\b/,
  "effet-realiste": /\beffets? (tres )?realistes?\b|\ben realiste\b/,
  "logo-recolore": /\b(chang\w*|recolor\w*|colori\w*|modifi\w*)\b.{0,30}\b(couleurs?|teinte)\b.{0,20}\blogos?\b|\brecolor\w*\b.{0,20}\blogos?\b|\b(mets?|passe\w*|fais)\b.{0,20}\blogos?\b.{0,10}\ben (noir|blanc|orange|rouge|bleu|vert|jaune|gris|rose|violet)\b/,
  "couleurs-film": /\b(couleurs?|look|effet|rendu|ambiance) (de |du |d un |d une )?(films?|cinema|cinematographique|cine)\b|\bluts?\b|\betalonn\w*\b/,
  "suivi-visage": /\b(suis|suive|suivre|suit|suivi|suivez|track\w*)\b.{0,25}\b(visage|tete|yeux)\b/,
  "calques-exploses": /\b(calques?|couches?)\b.{0,25}\b(eclat\w*|explos\w*|separ\w*)\b|\b(eclat\w*|explos\w*|separ\w*)\b.{0,25}\b(calques?|couches?)\b|\bvue eclatee\b/,
  orbite: /\borbite\w*\b|\btourne\w*\b.{0,20}\bautour de (moi|nous|ma tete)\b|\bcamera (qui )?tourne\w*\b|\b360( degres)?\b/,
  "modele-absent": /\b(logooutil|friseetapes|filetape|avisetoiles|pagewebdefile|fenetrepleincadre|bandevideo|cercleepaule|element barre pictos|appel final pile|panneau fin)\b/,
};

const interdit = (id: IdInterdit, phrase: string, remplacement: string | null = null): Interdit => ({ id, mots: MOTS[id], phrase, remplacement });

export const INTERDITS_FACECAM: readonly Interdit[] = Object.freeze([
  interdit("zoom-progressif", "Pas de zoom progressif dans vos vidéos.", "Je pose un plan serré net à la place."),
  interdit("bandeau-nom", "Pas de bandeau avec un nom dans vos vidéos.", "Je peux écrire un mot clé à l'écran à la place."),
  interdit("fond-modifie", "Le fond de vos vidéos n'est jamais modifié."),
  interdit("decor-ia", "Votre vrai décor est gardé : pas de décor inventé."),
  interdit("ecran-vert", "Pas de fond vert dans vos vidéos."),
  interdit("musique", "Pas de musique dans vos vidéos.", "Je peux ajouter un bruitage court à la place."),
  interdit("avatar", "Pas d'avatar : c'est toujours vous à l'écran."),
  interdit("image-inventee", "Pas d'image inventée par une IA dans vos vidéos.", "Je peux montrer une carte animée à la place."),
  interdit("effet-realiste", "Pas d'effet réaliste fabriqué par une IA dans vos vidéos.", "Je peux poser l'objet en 3D à la place."),
  interdit("logo-recolore", "Un logo garde toujours ses couleurs d'origine."),
  interdit("couleurs-film", "Pas de couleurs de film dans vos vidéos.", "Je peux rendre l'image un peu plus chaude ou plus lumineuse."),
  interdit("suivi-visage", "Le cadre ne suit pas votre visage.", "Je peux poser un plan serré net."),
  interdit("calques-exploses", "Pas de calques éclatés dans vos vidéos."),
  interdit("orbite", "La caméra ne tourne pas autour de vous.", "Je peux changer de cadre à la place."),
  interdit("modele-absent", "Ce modèle n'est pas proposé.", "Je peux choisir une autre carte animée."),
]);

/** Modèles de cartes jamais proposés (en coulisse du catalogue animé, hors texte derrière la tête). */
export const MODELES_ABSENTS: readonly string[] = Object.freeze([
  "LogoOutil",
  "Equation",
  "FriseEtapes",
  "FilEtape",
  "AvisEtoiles",
  "PageWebDefile",
  "FenetrePleinCadre",
  "BandeVideo",
  "CercleEpaule",
  "element-barre-pictos",
  "appel-final-pile",
  "panneau-fin",
]);

const parId = (id: IdInterdit): Interdit => INTERDITS_FACECAM.find((i) => i.id === id)!;

/** Textes cités et repères de moment : ils désignent la parole ou un texte à écrire, pas l'effet demandé. */
const CITATIONS = /«[^»]*»|"[^"]*"|“[^”]*”/g;
const REPERES = /\b(quand|lorsque|au moment où|là où) (je|on) (parle|dis|dit|cite|évoque)\b[^,;.]*/gi;
/** Domaines traités ailleurs. */
const AUTRE_DOMAINE = /\b(sous titr\w*|renomm\w*|couverture|titre de la video)\b/;
const RETRAIT = /\b(enlev\w*|retir\w*|supprim\w*|efface\w*|arret\w*|coupe\w*|sans|pas de|plus de|moins)\b/;
/** « floute le fond », « enlève le décor » : ces verbes de retrait sont eux-mêmes la modification interdite. */
const REFUSES_MEME_EN_RETRAIT = new Set<IdInterdit>(["fond-modifie", "decor-ia"]);

/** Un seul point de demande → l'interdit reconnu, ou null. */
export function interditDemande(texte: string): Interdit | null {
  const t = normaliserFrappe(texte.replace(CITATIONS, " ").replace(REPERES, " "));
  if (AUTRE_DOMAINE.test(t)) return null;
  const retrait = RETRAIT.test(t);
  return (
    INTERDITS_FACECAM.find((i) => {
      if (retrait && !REFUSES_MEME_EN_RETRAIT.has(i.id)) return false;
      return i.mots.test(t) || (i.id === "effet-realiste" && estDemandeEffetRealiste(texte));
    }) ?? null
  );
}

/** Contrôle avant la pose. Le zoom n'est pas refusé : il est converti en plan serré net à la pose. */
export function interditOperation(op: OperationFacecam): Interdit | null {
  if (op.type === "effetRealisteIA") return parId("effet-realiste");
  if (op.type === "son" && op.action === "musique") return parId("musique");
  if ((op.type === "ajouterCarte" || op.type === "modifierCarte") && op.modele && MODELES_ABSENTS.includes(op.modele)) return parId("modele-absent");
  return null;
}

export function reponseInterdit(i: Interdit): string {
  return i.remplacement ? `${i.phrase} ${i.remplacement}` : i.phrase;
}

export interface TriDemande {
  /** Points refusés : ils sortent de la demande. */
  refus: Interdit[];
  /** Points gardés mais faits autrement (zoom progressif → plan serré net). */
  ajustes: Interdit[];
  /** Ce qui reste à faire ; null : plus rien. */
  permis: string | null;
}

const VERBE_ACTION = /^(zoom|met|ajout|rajout|enlev|retir|coup|montr|fai|pose|rend|affich)\w*\b/;

/** Demande entière, à plusieurs points. */
export function trierDemande(texte: string): TriDemande {
  const decoupes = decouperDemande(texte);
  const points = (decoupes.length ? decoupes : [texte]).flatMap((p) => {
    const morceaux = morceauxEt(p);
    return morceaux.length > 1 && morceaux.every((m) => VERBE_ACTION.test(normaliserFrappe(m))) ? morceaux : [p];
  });
  const refus: Interdit[] = [];
  const ajustes: Interdit[] = [];
  const permis: string[] = [];
  const noter = (liste: Interdit[], i: Interdit) => {
    if (!liste.some((x) => x.id === i.id)) liste.push(i);
  };
  for (const point of points) {
    const i = interditDemande(point);
    if (i && i.id !== "zoom-progressif") {
      noter(refus, i);
      continue;
    }
    if (i) noter(ajustes, i);
    permis.push(point);
  }
  return { refus, ajustes, permis: refus.length ? permis.join(". ") || null : texte };
}
