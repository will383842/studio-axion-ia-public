/**
 * FICHE 12 (effets V4) : DESSIN DU PLEIN CADRE — icône animée de la bibliothèque + mots en pastilles (#3).
 *
 * Composant PUR de présentation, NON BRANCHÉ (l'interrupteur `PLEIN_ECRAN_ICONE_ACTIF` reste éteint) : l'image, la
 * cadence et la toile arrivent en propriétés, comme pour les autres pièces de `commune/`. Aucune horloge, aucun
 * hasard, aucune mesure.
 *
 * Tout le placement et toute l'animation viennent de `plein-ecran-icone` (module pur) ; ce fichier ne fait que
 * traduire l'état en éléments de la charte. Couleurs : `PALETTE` via `couleursPleinEcran` uniquement, aucun
 * hexadécimal en dur, aucun bleu. La police Manrope est déjà chargée par le rendu (`FAMILLE_CSS`).
 */
import type { CSSProperties, JSX } from "react";
import { FAMILLE_CSS, GRAISSES } from "../../../../src/briques/charte/axion-2026";
import { IconeAnimee, type AnimationIcone } from "../../../../src/briques/motion/bibliotheque-icones/IconeAnimee";
import type { NomIconeBibliotheque } from "../../../../src/briques/motion/bibliotheque-icones";
import { ICONES_OBJETS, iconeObjet } from "../../../../src/briques/motion/petits-objets/icones-objets";
import {
  FOND_PLEIN_ECRAN,
  MOTS_PLEIN_ECRAN_MAX,
  MOTS_PLEIN_ECRAN_MIN,
  couleursPleinEcran,
  geometriePleinEcran,
  pleinEcranAuTemps,
  type FondPleinEcran,
} from "../../../../src/briques/motion/ecrans-couverture/plein-ecran-icone";

export type ProprietesPleinEcranIcone = {
  /** 1 à 3 mots : le plein cadre est refusé au-delà. */
  mots: readonly string[];
  /** Image absolue du début de chaque mot, dans l'ordre des mots (1 à 3 valeurs). */
  debutsMotsImages: readonly number[];
  /** Image courante, reçue en propriété (aucune lecture du temps Remotion). */
  image: number;
  /** Cadence en images par seconde. */
  ips: number;
  largeur: number;
  hauteur: number;
  /** Fin de tenue, en images absolues : la sortie occupe ses 6 dernières images. */
  finImage?: number;
  /** Fond de la charte : noir (défaut) ou terracotta. */
  fond?: FondPleinEcran;
  /** Rôle d'icône de `icones-objets` (défaut « etoile »). Un rôle inconnu retombe sur l'étoile. */
  roleIcone?: string;
  /** Geste de `IconeAnimee` (défaut « trace »). */
  animationIcone?: AnimationIcone;
};

/** Nom de la bibliothèque pour un rôle : rôle inconnu ou icône absente → l'étoile (jamais dessinée à la main). */
function nomIcone(role: string | undefined): NomIconeBibliotheque {
  const cle = typeof role === "string" && role.trim() !== "" ? role : "etoile";
  const nom = iconeObjet(cle) ? ICONES_OBJETS[cle] : null;
  return (nom ?? ICONES_OBJETS.etoile ?? "lucide:etoile") as NomIconeBibliotheque;
}

/** Taille de la lettre : bornée par la hauteur de la pastille et approchée pour que le mot tienne en largeur. */
function tailleTexte(texte: string, largeur: number, hauteur: number): number {
  const longueur = Math.max(1, [...texte].length);
  return Math.max(1, Math.min(hauteur * 0.46, largeur / (longueur * 0.62)));
}

/**
 * Plein cadre : l'icône (dans sa boîte carrée) puis les pastilles, chacune au début de son mot. `null` de
 * `geometriePleinEcran` ou de `pleinEcranAuTemps` (4 mots, débuts illisibles…) → rien n'est dessiné.
 */
export function PleinEcranIcone({
  mots,
  debutsMotsImages,
  image,
  ips,
  largeur,
  hauteur,
  finImage,
  fond = FOND_PLEIN_ECRAN,
  roleIcone,
  animationIcone = "trace",
}: ProprietesPleinEcranIcone): JSX.Element | null {
  if (!Array.isArray(mots) || mots.length < MOTS_PLEIN_ECRAN_MIN || mots.length > MOTS_PLEIN_ECRAN_MAX) return null;
  // Un début par mot, exactement : une liste trop courte laisserait des trous, trop longue produirait des vides.
  if (!Array.isArray(debutsMotsImages) || debutsMotsImages.length !== mots.length) return null;
  const geo = geometriePleinEcran({ largeur, hauteur, mots: mots.length });
  if (!geo) return null;
  const etat = pleinEcranAuTemps(image, ips, debutsMotsImages, finImage);
  if (!etat) return null;

  const couleurs = couleursPleinEcran(fond);
  const nom = nomIcone(roleIcone);
  const cote = geo.icone.cote;
  const pas = cadenceLisible(ips);

  const cadre: CSSProperties = {
    position: "absolute",
    inset: 0,
    background: couleurs.fond,
    fontFamily: FAMILLE_CSS,
    overflow: "hidden",
    pointerEvents: "none",
  };

  return (
    <div data-plein-ecran-icone="" style={cadre}>
      {etat.icone.echos.map((echo, i) => (
        <div
          key={`icone-${i}`}
          data-icone-plein-ecran=""
          style={{
            position: "absolute",
            left: geo.icone.x,
            top: geo.icone.y,
            width: cote,
            height: cote,
            opacity: etat.icone.opacite * echo.opacite,
            transform: `translate(${echo.dx}px, ${echo.dy}px) translateY(${(etat.icone.decalageYPct / 100) * cote}px) scale(${etat.icone.echelle})`,
            transformOrigin: "50% 50%",
          }}
        >
          <IconeAnimee nom={nom} image={image} fps={pas} animation={animationIcone} ton="neutre" fond="noir" taille={cote} />
        </div>
      ))}

      {etat.pastilles.map((p, i) => {
        const place = geo.pastilles[i];
        const texte = mots[i];
        if (!place || typeof texte !== "string") return null;
        // Une copie par écho, comme l'icône : le flou de sortie traverse aussi les pastilles.
        return p.echos.map((echo, k) => (
          <div
            key={`mot-${i}-${k}`}
            data-pastille-plein-ecran={i}
            data-pastille-echo={k}
            style={{
              position: "absolute",
              left: place.x,
              top: place.y,
              width: place.largeur,
              height: place.hauteur,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxSizing: "border-box",
              borderRadius: place.rayon,
              background: couleurs.pastille,
              border: couleurs.filet === "transparent" ? undefined : `1px solid ${couleurs.filet}`,
              color: couleurs.texte,
              fontFamily: FAMILLE_CSS,
              fontWeight: GRAISSES.gras,
              fontStyle: "normal",
              fontSize: tailleTexte(texte, place.largeur, place.hauteur),
              lineHeight: 1,
              whiteSpace: "nowrap",
              overflow: "hidden",
              opacity: p.opacite * echo.opacite,
              transform: `translate(${echo.dx}px, ${echo.dy}px) translateY(${(p.decalageYPct / 100) * place.hauteur}px) scale(${p.echelle})`,
              transformOrigin: "50% 50%",
            }}
          >
            {texte}
          </div>
        ));
      })}
    </div>
  );
}

/** Cadence lisible pour `IconeAnimee` (même repli que le module pur : 25 i/s). */
function cadenceLisible(ips: number): number {
  return Number.isFinite(ips) && ips > 0 ? ips : 25;
}
