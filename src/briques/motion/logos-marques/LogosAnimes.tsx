/**
 * LOGOS ANIMÉS (LOGOS-ANIMATIONS-v1) — composition Remotion prête à l'emploi, mais PURE :
 * l'image et la cadence arrivent en propriétés (`image`, `fps`), comme dans `IconeAnimee`.
 * Aucun hook, aucune horloge, aucun import `@/` : le rendu image par image peut monter ce composant
 * à n'importe quelle image sans effet de bord. Rien n'est branché dans les générateurs.
 *
 * Lit `LOGOS_MARQUES` et dessine le tracé `d` de chaque marque dans sa couleur, ou en blanc / noir
 * selon `teinte`. Les positions viennent du module pur `animations` (pourcentages de la vue).
 */
import type { JSX } from "react";
import { etatLogo, valeurPreset, type OptionsAnimation } from "./animations";
import { LOGOS_MARQUES } from "./donnees";

/** Teinte du tracé : couleur officielle de la marque, ou aplat blanc / noir. */
export type TeinteLogos = "marque" | "blanc" | "noir";

export interface ProprietesLogosAnimes {
  /** Identifiant du preset (voir `listerPresets`). Inconnu → preset par défaut. */
  preset: string;
  /** Image courante depuis le début du passage. */
  image: number;
  /** Cadence de rendu, en images par seconde. */
  fps: number;
  /** Sous-ensemble de logos (ids de `LOGOS_MARQUES`) ; absent → tout le catalogue, `[]` → aucun. */
  ids?: readonly string[];
  /** Nombre de logos à garder (préfixe de la liste) ; absent → toute la liste, 0 → aucun. */
  total?: number;
  /** Couleur du tracé ; `marque` par défaut. */
  teinte?: TeinteLogos;
  /** Durée et rythme facultatifs, transmis à `etatLogo`. */
  options?: OptionsAnimation;
  /** Côté de base d'un logo, en pourcentage de la largeur de la vue. */
  taille?: number;
  /** Fond de la composition ; transparent par défaut (à poser sur le décor). */
  fond?: string;
}

const COULEUR_BLANC = "#FFFFFF";
const COULEUR_NOIR = "#000000";
const TAILLE_DEFAUT = 22;

function couleurDuLogo(couleurMarque: string, teinte: TeinteLogos): string {
  if (teinte === "blanc") return COULEUR_BLANC;
  if (teinte === "noir") return COULEUR_NOIR;
  return typeof couleurMarque === "string" && couleurMarque.trim() !== "" ? couleurMarque : COULEUR_BLANC;
}

/**
 * Liste effective des logos. `ids` ABSENT → tout le catalogue ; `ids` fourni (même vide) →
 * uniquement les identifiants valides demandés. Une liste vide affiche donc zéro logo.
 */
function listeDesLogos(ids: readonly string[] | undefined): string[] {
  if (ids === undefined) return Object.keys(LOGOS_MARQUES);
  if (!Array.isArray(ids)) return [];
  const vus = new Set<string>();
  const gardes: string[] = [];
  for (const id of ids) {
    if (typeof id !== "string" || vus.has(id)) continue;
    if (!Object.prototype.hasOwnProperty.call(LOGOS_MARQUES, id)) continue;
    vus.add(id);
    gardes.push(id);
  }
  return gardes;
}

function tailleLisible(taille: number): number {
  if (!Number.isFinite(taille) || taille <= 0) return TAILLE_DEFAUT;
  return Math.min(60, Math.max(2, taille));
}

/**
 * Composition : une image complète. Chaque logo visible est un SVG autonome positionné en
 * pourcentage, avec opacité, échelle, rotation et flou calculés par `etatLogo`.
 */
export function LogosAnimes({
  preset,
  image,
  fps,
  ids,
  total: totalDemande,
  teinte = "marque",
  options,
  taille = TAILLE_DEFAUT,
  fond = "transparent",
}: ProprietesLogosAnimes): JSX.Element {
  const completes = listeDesLogos(ids);
  // `total` facultatif : absent → toute la liste ; fourni → borné à [0, taille de la liste].
  const total =
    typeof totalDemande === "number" && Number.isFinite(totalDemande)
      ? Math.max(0, Math.min(completes.length, Math.floor(totalDemande)))
      : completes.length;
  const liste = completes.slice(0, total);
  const definition = valeurPreset(preset);
  const reglages: OptionsAnimation = {
    ...options,
    boucle: options?.boucle ?? definition.boucle === true,
  };
  const cote = tailleLisible(taille);
  const teinteSure: TeinteLogos = teinte === "blanc" || teinte === "noir" ? teinte : "marque";

  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", background: fond }}>
      {liste.map((id, indice) => {
        const logo = LOGOS_MARQUES[id];
        if (!logo || typeof logo.d !== "string" || logo.d.trim() === "") return null;
        const etat = etatLogo(definition, indice, total, image, fps, reglages);
        if (etat.opacite <= 0.002) return null;
        const vue = Array.isArray(logo.vue) && logo.vue.length === 4 ? logo.vue : ([0, 0, 24, 24] as const);
        const [vx, vy, vl, vh] = vue;
        const cadre = `${vx} ${vy} ${vl > 0 ? vl : 24} ${vh > 0 ? vh : 24}`;
        const filtre = etat.flou > 0.05 ? `blur(${etat.flou.toFixed(2)}px)` : undefined;
        return (
          <div
            key={id}
            style={{
              position: "absolute",
              left: `${etat.x}%`,
              top: `${etat.y}%`,
              width: `${cote}%`,
              aspectRatio: "1 / 1",
              transform: `translate(-50%, -50%) rotate(${etat.rotation.toFixed(2)}deg) scale(${etat.echelle.toFixed(4)})`,
              transformOrigin: "50% 50%",
              opacity: etat.opacite,
              filter: filtre,
              willChange: "transform, opacity",
            }}
          >
            <svg viewBox={cadre} width="100%" height="100%" role="img" aria-label={logo.nom} preserveAspectRatio="xMidYMid meet">
              <path d={logo.d} fill={couleurDuLogo(logo.couleur, teinteSure)} />
            </svg>
          </div>
        );
      })}
    </div>
  );
}
