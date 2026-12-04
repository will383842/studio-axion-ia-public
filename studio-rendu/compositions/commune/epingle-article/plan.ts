/**
 * IMAGE D'ÉPINGLE D'ARTICLE (S2s-1) : 1000 × 1500 (2:3), titre de l'article en gros, mot-clé souligné d'orange, pied en
 * petit. PUR, sans React, sans alias « @/ ». Couleurs, polices, tailles : charte-video/1. Déterministe.
 */
import { EPAISSEURS_VIDEO, TAILLES_VIDEO } from "../../../../src/briques/habillage/charte-video";
import { APPROCHE_EM, INTERLIGNE } from "../../../../src/briques/motion/jetons";
import { largeurEcrite, motsEcrits } from "../../../../src/briques/stylo/mesure-ecriture";
import { cleMot, compterMots, type RectPx } from "../miniature-serie/plan";
import { LOGO_AXION_EPINGLE } from "./logo-axion";

export const VERSION_EPINGLE_ARTICLE = "epingle-article/1";
export const DIMENSIONS_EPINGLE_ARTICLE = Object.freeze({ largeur: 1000, hauteur: 1500 });
export const MOTS_TITRE_MAX = 14;
export const SIGNES_TITRE_MAX = 100;
export const SIGNES_PIED_MAX = 40;
/** Largeur (px) du logo Axion-IA posé dans la marge du bas. Sa hauteur suit les proportions du logo. */
export const LARGEUR_LOGO_EPINGLE = 210;

export type ProprietesEpingleArticle = {
  version: typeof VERSION_EPINGLE_ARTICLE;
  /** Titre de l'article, en gros (14 mots, 100 signes au plus). */
  titre: string;
  /** Un mot du titre, mis en valeur (noir, souligné d'orange). */
  motCle: string;
  /** Petit texte du bas (ex. le nom du site), en petit. */
  pied: string;
};

/** Zone où poser le contenu : marges de 80 px sur les côtés, 120 px en haut, 120 px en bas. */
export function zoneEpingleArticle(): RectPx {
  return { x: 80, y: 120, largeur: 840, hauteur: 1260 };
}

/** Taille (px) du pied de l'épingle : la même que celle posée par le plan. */
function taillePiedEpingle(): number {
  return Math.round(TAILLES_VIDEO.legende * DIMENSIONS_EPINGLE_ARTICLE.hauteur);
}

/** Taille (px) minimale du titre : le plancher sous lequel le plan ne descend pas. */
function tailleTitreMiniEpingle(): number {
  return Math.round(TAILLES_VIDEO.corps * DIMENSIONS_EPINGLE_ARTICLE.hauteur);
}

/** Nombre de signes après espaces réduites (plusieurs espaces → une seule, bords coupés). */
const signes = (t: string): number => t.replace(/\s+/g, " ").trim().length;

/** Contrôle des textes : liste des problèmes (vide = valide). */
export function controlerEpingleArticle(p: ProprietesEpingleArticle): string[] {
  const pb: string[] = [];
  const nom = "Épingle d'article";
  if (p.version !== VERSION_EPINGLE_ARTICLE) pb.push(`${nom} · version « ${p.version} » inconnue (attendue : ${VERSION_EPINGLE_ARTICLE}).`);
  const n = compterMots(p.titre);
  if (n === 0) pb.push(`${nom} · le titre est vide.`);
  if (n > MOTS_TITRE_MAX) pb.push(`${nom} · le titre compte ${n} mots (${MOTS_TITRE_MAX} au plus) : raccourcissez-le.`);
  if (signes(p.titre) > SIGNES_TITRE_MAX) pb.push(`${nom} · le titre compte ${signes(p.titre)} signes (${SIGNES_TITRE_MAX} au plus) : raccourcissez-le.`);
  const mini = tailleTitreMiniEpingle();
  const motTropLong = p.titre.split(/\s+/).filter(Boolean).find((m) => largeurEcrite(m, "titre", mini, APPROCHE_EM.titre) > zoneEpingleArticle().largeur);
  if (motTropLong) pb.push(`${nom} · le mot « ${motTropLong} » est trop long pour l'épingle.`);
  if (!p.pied.trim()) pb.push(`${nom} · le pied est vide.`);
  if (signes(p.pied) > SIGNES_PIED_MAX) pb.push(`${nom} · le pied compte ${signes(p.pied)} signes (${SIGNES_PIED_MAX} au plus) : raccourcissez-le.`);
  if (largeurEcrite(p.pied.trim(), "texte", taillePiedEpingle()) > zoneEpingleArticle().largeur) pb.push(`${nom} · le pied est trop large pour l'épingle : raccourcissez-le.`);
  const cles = p.titre.split(/\s+/).map(cleMot).filter(Boolean);
  const cle = cleMot(p.motCle);
  if (!cle || !cles.includes(cle)) pb.push(`${nom} · le mot-clé « ${p.motCle} » n'est pas un mot du titre.`);
  return pb;
}

export interface MotEpingleArticle {
  texte: string;
  x: number;
  largeur: number;
  cle: boolean;
}

export interface LigneEpingleArticle {
  texte: string;
  px: RectPx;
  /** Mots de la ligne, avec leur position (px depuis le bord gauche de l'image) et leur rôle. */
  mots: MotEpingleArticle[];
}

export interface PlanEpingleArticle {
  largeur: number;
  hauteur: number;
  zone: RectPx;
  taille: number;
  lignes: LigneEpingleArticle[];
  /** Soulignements d'orange (un par mot-clé), px de l'image. */
  traits: RectPx[];
  pied: { texte: string; px: RectPx; taille: number };
  /** Logo Axion-IA, posé dans la marge du bas, sans chevaucher le pied, les lignes ni les traits. */
  logo: { px: RectPx };
}

/** Rectangle du logo Axion-IA : largeur fixe, hauteur au prorata, centré dans la marge du bas. */
function rectLogoEpingle(): RectPx {
  const { largeur, hauteur } = DIMENSIONS_EPINGLE_ARTICLE;
  const zone = zoneEpingleArticle();
  const logoLargeur = LARGEUR_LOGO_EPINGLE;
  const logoHauteur = Math.round((logoLargeur * LOGO_AXION_EPINGLE.hauteur) / LOGO_AXION_EPINGLE.largeur);
  const margeBas = hauteur - (zone.y + zone.hauteur);
  return {
    x: Math.round((largeur - logoLargeur) / 2),
    y: zone.y + zone.hauteur + Math.round((margeBas - logoHauteur) / 2),
    largeur: logoLargeur,
    hauteur: logoHauteur,
  };
}

/** Coupe en lignes qui tiennent dans `largeur` (glouton) ; null si un mot seul déborde. */
function couper(mots: string[], taille: number, largeur: number): string[] | null {
  const lignes: string[] = [];
  let courante = "";
  for (const m of mots) {
    // Un mot plus large que la zone ne peut jamais tenir : refus net, même au milieu d'une ligne.
    if (largeurEcrite(m, "titre", taille, APPROCHE_EM.titre) > largeur) return null;
    const essai = courante ? `${courante} ${m}` : m;
    if (largeurEcrite(essai, "titre", taille, APPROCHE_EM.titre) <= largeur) courante = essai;
    else {
      lignes.push(courante);
      courante = m;
    }
  }
  if (courante) lignes.push(courante);
  return lignes;
}

/** Clé React d'une ligne du titre : l'index la rend unique même si deux lignes ont le même texte. */
export function cleLigneEpingleArticle(index: number, texte: string): string {
  return `${index}-${texte}`;
}

/** Plan de l'épingle d'article. Lève une erreur claire si les textes sont refusés ou ne tiennent pas. */
export function planifierEpingleArticle(p: ProprietesEpingleArticle): PlanEpingleArticle {
  const pb = controlerEpingleArticle(p);
  if (pb.length) throw new Error(pb.join(" "));
  const { largeur, hauteur } = DIMENSIONS_EPINGLE_ARTICLE;
  const zone = zoneEpingleArticle();
  const taillePied = taillePiedEpingle();
  const hauteurPied = Math.round(taillePied * INTERLIGNE.legende);
  const espace = Math.round(hauteur * 0.04);
  const espaceTexte = zone.hauteur - hauteurPied - espace;
  const mots = p.titre.split(/\s+/).filter(Boolean);
  const maxi = Math.round(0.075 * hauteur);
  const mini = tailleTitreMiniEpingle();
  let taille = maxi;
  let lignes: string[] | null = null;
  for (; taille >= mini; taille -= 2) {
    const l = couper(mots, taille, zone.largeur);
    if (l && l.length * Math.round(taille * INTERLIGNE.titre) <= espaceTexte) {
      lignes = l;
      break;
    }
  }
  if (!lignes) throw new Error(`Épingle d'article · le titre « ${p.titre} » ne tient pas dans l'épingle 1000 × 1500.`);
  const pas = Math.round(taille * INTERLIGNE.titre);
  const haut = zone.y + Math.round((espaceTexte - lignes.length * pas) / 2);
  const cle = cleMot(p.motCle);
  const epaisseur = Math.max(2, Math.round(EPAISSEURS_VIDEO.soulignement * largeur));
  const traits: RectPx[] = [];
  const posees: LigneEpingleArticle[] = lignes.map((texte, i) => {
    const y = haut + i * pas;
    const mm = motsEcrits(texte, "titre", taille, APPROCHE_EM.titre).map((m) => ({ texte: m.texte, x: zone.x + m.x, largeur: m.largeur, cle: cleMot(m.texte) === cle }));
    for (const m of mm) if (m.cle) traits.push({ x: m.x, y: Math.round(y + pas * 1.04 - epaisseur / 2), largeur: Math.round(m.largeur), hauteur: epaisseur });
    return { texte, px: { x: zone.x, y, largeur: Math.ceil(largeurEcrite(texte, "titre", taille, APPROCHE_EM.titre)), hauteur: pas }, mots: mm };
  });
  return {
    largeur,
    hauteur,
    zone,
    taille,
    lignes: posees,
    traits,
    pied: { texte: p.pied.trim(), px: { x: zone.x, y: zone.y + zone.hauteur - hauteurPied, largeur: zone.largeur, hauteur: hauteurPied }, taille: taillePied },
    logo: { px: rectLogoEpingle() },
  };
}
