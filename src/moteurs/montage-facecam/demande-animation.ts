/**
 * La demande de rendu des animations sur la vidéo déjà montée (fiche A-09a). PUR : le réglage `facecam.renduSurPiste`
 * arrive en argument ; aucune clé ni adresse signée n'est fabriquée ici, l'appelant signe. Appelée par `animation.ts`.
 * Toujours muette (D-11) : les bruitages sont posés au mixage, sous la voix mesurée.
 */
import { DIMENSIONS_FACECAM, type RatioFacecam } from "@/briques/formats-facecam/ratios";
import type { Cadre01 } from "@/domaine/captures-facecam";
import { versTemps, type BlocAnimation } from "@/domaine/facecam-animation";
import { MODELE_SCENE, sceneAcceptee } from "@/domaine/scene-inventee";
import type { MotHorodate } from "@/domaine/types";

export interface EntreeDemandeAnimation {
  allume: boolean;
  bloc: BlocAnimation | null;
  mots: readonly MotHorodate[];
  pisteCle: string;
  dureeSec: number;
  cadence: 25 | 30;
  ratio: RatioFacecam;
  /** D-10 : les captures validées, si le rendu les sait ; absent : aucune plaquette de capture ne part. */
  captures?: readonly { id: string; cle: string; largeur: number; hauteur: number; zone?: Cadre01 }[];
}
export type DemandeAnimation = { operation: "facecam-animation"; file: "longue"; lectures: Record<string, string>; parametres: Record<string, unknown> };

export function demandeAnimation(e: EntreeDemandeAnimation): { demande: DemandeAnimation } | { rien: "eteint" | "sans-animation" | "cadence" | "format" } {
  if (!e.allume) return { rien: "eteint" };
  if (!e.bloc?.plaquettes.length) return { rien: "sans-animation" };
  if (e.cadence !== 30) return { rien: "cadence" };
  const taille = DIMENSIONS_FACECAM[e.ratio];
  if (!taille) return { rien: "format" };
  const lectures: Record<string, string> = {};
  let scene = false;
  const elementsV4 = versTemps(e.bloc, e.mots).flatMap((el) => {
    // D-16b : une scène ne part qu'avec le « oui » donné pour elle, une seule par vidéo ; l'accord reste ici.
    if (el.id === MODELE_SCENE) {
      const { accord, ...reste } = el as typeof el & { scene?: unknown; accord?: unknown };
      const acceptee = scene ? null : sceneAcceptee({ scene: reste.scene, accord });
      scene ||= acceptee !== null;
      return acceptee ? [{ ...reste, scene: acceptee }] : [];
    }
    if (el.id !== "capture-inclinee") return [el];
    const id = el.medias?.[0]?.replace(/^capture\//, "");
    const c = e.captures?.find((x) => x.id === id);
    const type = /\.(png|jpe?g)$/i.exec(c?.cle ?? "")?.[1]?.toLowerCase();
    // Nom tiré de l'identifiant, jamais du nom donné par la personne.
    if (!c || !type || !/^[A-Za-z0-9_-]{1,40}$/.test(c.id)) return [];
    const nom = `${c.id.toLowerCase()}.${type === "png" ? "png" : "jpg"}`;
    lectures[`capture:${nom}`] = c.cle;
    return [{ ...el, medias: [`capture-${nom}`], capture: { largeur: c.largeur, hauteur: c.hauteur, ...(c.zone ? { zone: c.zone } : {}) } }];
  });
  if (!elementsV4.length) return { rien: "sans-animation" };
  return {
    demande: {
      operation: "facecam-animation",
      file: "longue",
      lectures: { piste: e.pisteCle, ...lectures },
      parametres: { dureeSec: e.dureeSec, cadence: 30, largeur: taille.largeur, hauteur: taille.hauteur, plan: { elementsV4 } },
    },
  };
}
