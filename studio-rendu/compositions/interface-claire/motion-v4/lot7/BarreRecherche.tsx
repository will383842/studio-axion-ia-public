import React from "react";
/**
 * D-09 · BARRE DE RECHERCHE (lot 7, éteint) : la question DITE se tape, mot après mot, dans une barre blanche. Rien d'autre : aucun
 * résultat inventé, aucun nom, couleur ni logo d'un moteur réel. La barre a sa taille finale dès la première image. Aucun son.
 */
import { useCurrentFrame } from "remotion";
import { Anim, BAS_M1, COULEURS, MONTSERRAT, RAYON, TRAIT, W, ombre } from "../lot1/commun-lot1";
import { CORPS_MAX, CORPS_MIN, LARGEUR_GABARIT, SIGNES_PAR_LIGNE, couperTitre, etatEntreeSortie } from "./TitreFixe";
import { police } from "../communs/mouvement";

const FPS = 30;
const SIGNES_PAR_SECONDE = 12;
/** 0,5 s immobile après la frappe, avant les 6 images de sortie. */
const IMAGES_CALME = 15;
const IMAGES_SORTIE = 6;
const DEMI_PERIODE_CURSEUR = 15;
const GROUPES_MAX = 6;
/** Chasse moyenne d'un bas de casse Montserrat Black, avec une marge. */
const CHASSE = 0.68;
const PAD_H = 28;
const PAD_V = 20;
const LOUPE = 52;
const ECART = 18;
const CURSEUR = 6;
const HORS_TEXTE = 2 * TRAIT.MOYEN + 2 * PAD_H + LOUPE + ECART + 2 * CURSEUR;

/**
 * Image d'apparition de chaque signe de la question (espaces comprises). `instants` : images locales des mots dits. Plus de six mots :
 * des groupes, chacun parti à son instant. Sans instants : 12 signes par seconde. Tout est tapé 0,5 s avant la sortie.
 */
export function imagesDeFrappe(question: string, instants: number[], duree: number): number[] {
  const mots = question.split(/\s+/).filter(Boolean);
  const dernier = Math.max(0, duree - IMAGES_SORTIE - IMAGES_CALME);
  // Plus vite que 12 signes par seconde s'il le faut, pour que rien ne surgisse d'un bloc à la fin.
  const pas = Math.min(FPS / SIGNES_PAR_SECONDE, dernier / Math.max(1, mots.join(" ").length));
  const groupes = Math.min(instants.length, GROUPES_MAX, mots.length);
  const parGroupe = groupes ? Math.ceil(mots.length / groupes) : mots.length;
  const images: number[] = [];
  let suivante = 0;
  mots.forEach((mot, k) => {
    if (groupes && k % parGroupe === 0) suivante = Math.max(suivante, instants[k / parGroupe] ?? suivante);
    for (let s = 0; s < mot.length + (k < mots.length - 1 ? 1 : 0); s++) {
      images.push(Math.min(dernier, Math.round(suivante)));
      suivante += pas;
    }
  });
  return images;
}

/** Dimensions de la barre, calculées sur la question ENTIÈRE : deux lignes si une seule passait sous 44 px. */
export function mesurerBarre(question: string) {
  const entiere = question.split(/\s+/).filter(Boolean).join(" ");
  const lignes = entiere.length > SIGNES_PAR_LIGNE ? couperTitre(entiere) : [entiere];
  const signes = Math.max(1, ...lignes.map((l) => l.length));
  const place = LARGEUR_GABARIT - HORS_TEXTE;
  const corps = Math.max(CORPS_MIN, Math.min(CORPS_MAX, Math.floor(place / (signes * CHASSE))));
  const naturelle = signes * corps * CHASSE;
  const texte = Math.ceil(Math.min(naturelle, place));
  const interligne = Math.round(1.2 * corps);
  const hauteur = lignes.length * interligne + 2 * PAD_V + 2 * TRAIT.MOYEN;
  return { lignes, corps, texte, interligne, largeur: texte + HORS_TEXTE, hauteur, haut: BAS_M1 - hauteur, serrage: texte / Math.max(texte, naturelle) };
}

export function BarreRecherche({ question, instants, duree }: { question: string; instants: number[]; duree: number }) {
  const i = useCurrentFrame();
  const { lignes, corps, texte, interligne, largeur, hauteur, haut, serrage } = mesurerBarre(question);
  if (!lignes[0]) return null;
  const images = imagesDeFrappe(question, instants, duree);
  const tapes = images.filter((k) => k <= i).length;
  const allume = Math.floor(i / DEMI_PERIODE_CURSEUR) % 2 === 0;
  // Début de chaque ligne dans la question : les lignes précédentes, une espace comprise après chacune.
  const vues = lignes.map((l, k) => {
    const debut = lignes.slice(0, k).reduce((n, avant) => n + avant.length + 1, 0);
    return { vue: l.slice(0, Math.max(0, tapes - debut)), commencee: tapes > debut };
  });
  const active = vues.reduce((a, v, k) => (v.commencee ? k : a), 0);
  return (
    <Anim etat={etatEntreeSortie(i, duree)} origine="50% 100%" style={{ position: "absolute", left: (W - largeur) / 2, top: haut, width: largeur, height: hauteur }}>
      <div data-barre="true" style={{ boxSizing: "border-box", display: "flex", alignItems: "center", gap: ECART, width: largeur, height: hauteur, padding: `${PAD_V}px ${PAD_H}px`, background: COULEURS.BLANC, color: COULEURS.ENCRE, border: `${TRAIT.MOYEN}px solid ${COULEURS.ENCRE}`, borderRadius: lignes.length > 1 ? RAYON.FENETRE * 2 : RAYON.PILULE, boxShadow: ombre("S") }}>
        <svg width={LOUPE} height={LOUPE} viewBox="0 0 52 52" style={{ flex: "none" }}>
          <circle cx="21" cy="21" r="15" fill="none" stroke={COULEURS.ENCRE} strokeWidth="6" />
          <path d="M32 32 L46 46" stroke={COULEURS.ENCRE} strokeWidth="7" strokeLinecap="round" />
        </svg>
        <div style={{ width: texte + 2 * CURSEUR, flex: "none", fontFamily: `${police(MONTSERRAT)}, sans-serif`, fontWeight: 900, fontSize: corps, lineHeight: `${interligne}px`, whiteSpace: "pre" }}>
          {vues.map(({ vue }, k) => (
            <div key={k} style={{ height: interligne, transformOrigin: "left center", transform: serrage < 1 ? `scaleX(${serrage.toFixed(4)})` : undefined }}>
              {vue}
              {k === active && allume ? <span data-curseur="on" style={{ display: "inline-block", width: CURSEUR, height: corps, verticalAlign: "middle", background: COULEURS.ENCRE }} /> : null}
            </div>
          ))}
        </div>
      </div>
    </Anim>
  );
}
