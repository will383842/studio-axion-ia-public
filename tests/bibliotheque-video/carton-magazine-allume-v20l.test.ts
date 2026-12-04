/**
 * FOND-FLOU-C10-04-b-v20l (Williams 21/11) : la face caméra ouvre le carton magazine, et lui seul.
 * `objet.etiquettes` est une famille (3 bulles, carton définition, carton magazine, pastille, étiquette, post-it) :
 * le filtre par pièce (`pieces-validees.ts`) n'en laisse passer aucune autre.
 * (a) profil ; (b) porte ; (c) famille fermée ; (d) réglage par défaut ; (e) vraie prise filmée : aucun flou.
 */
import { describe, expect, it } from "vitest";
import { ID } from "@/briques/bibliotheque-video/noms";
import { PROFILS_DU_CODE, profilNeutre } from "@/briques/bibliotheque-video/profils";
import { PROFIL_FACECAM } from "@/briques/bibliotheque-video/profils/facecam";
import { lireReglageBibliotheque } from "@/briques/bibliotheque-video/reglage";
import type { EntreeBibliotheque } from "@/briques/bibliotheque-video/types";
import { VERSION_BIBLIOTHEQUE } from "@/briques/bibliotheque-video/version";
import { parametresComposition } from "@/briques/composition";
import { piecesPermisesDesEntrees } from "@/briques/plan-scenes-objets/pieces-permises";
import type { PlanValide } from "@/briques/plan-scenes/schema";
import type { CommandeFabrication } from "@/domaine/types";
import { RECETTE_COMPOSITION_FACECAM } from "@/moteurs/montage-facecam/habillage";

const capacites = PROFIL_FACECAM.capacites as Record<string, { permis: boolean; decision?: string } | undefined>;
const DECISION = "FOND-FLOU-C10-04-b-v20l · Williams 21/11 (carton magazine seul, jamais sur un visage)";
const CARTON = "objet-carton-magazine";
const entree: EntreeBibliotheque = { version: VERSION_BIBLIOTHEQUE, profil: PROFIL_FACECAM, recents: [], graine: "G", figeeLe: "2026-11-21" };
/** Les 8 pièces de la famille `objet.etiquettes` au registre ; une seule est validée sur planche. */
const FAMILLE = ["objet-pastille-icone", "objet-etiquette-icone", "objet-carton-definition", CARTON, "objet-bulle-parole", "objet-bulle-pensee", "objet-bulle-notification", "objet-post-it"];
const AUTRES = FAMILLE.filter((id) => id !== CARTON);
const regle = capacites[ID.objetEtiquette];

describe("(a) profil facecam : le carton magazine, et rien d'autre de neuf", () => {
  it("objet.etiquettes : déclarée, permis true, decision nommée", () => {
    expect(regle?.permis).toBe(true);
    expect(JSON.stringify(regle)).toBe(JSON.stringify({ permis: true, decision: DECISION }));
  });

  it("les seules capacites permises : le zoom classique, la coupe, et le carton magazine", () => {
    expect(Object.entries(capacites).filter(([, r]) => r?.permis === true).map(([id]) => id).sort())
      .toEqual([ID.cadrageZoomClassique, ID.objetEtiquette, ID.transitionCoupe].sort());
  });

  it("les capacites d'avant sont inchangees", () => {
    expect(capacites[ID.objetTrait]?.permis).toBe(false);
    expect(capacites[ID.objetEmoji]?.permis).toBe(false);
  });
});

describe("(b) la porte ouvre le carton magazine, lui seul", () => {
  it("piecesPermisesDesEntrees(profil facecam) = EXACTEMENT [objet-carton-magazine]", () => {
    expect([...piecesPermisesDesEntrees({ bibliothequeVideo: entree })]).toEqual([CARTON]);
  });

  it("sans entree, ou avec un profil neutre : rien", () => {
    expect(piecesPermisesDesEntrees({})).toEqual([]);
    expect(piecesPermisesDesEntrees({ bibliothequeVideo: { ...entree, profil: profilNeutre("facecam") } })).toEqual([]);
  });
});

describe("(c) la famille `objet.etiquettes` reste fermee, sauf le carton magazine", () => {
  it("les 7 autres pieces de la famille ne sortent jamais, sur aucun profil du code", () => {
    for (const p of [...Object.values(PROFILS_DU_CODE), profilNeutre("podcast")]) {
      const permises = piecesPermisesDesEntrees({ bibliothequeVideo: { ...entree, profil: p } });
      for (const id of AUTRES) expect(permises, `${p.id} ${id}`).not.toContain(id);
    }
  });
});

describe("(d) base vide : le carton magazine allume par defaut", () => {
  it("facecam : actif, capacites = [objet.etiquette]", async () => {
    expect(await lireReglageBibliotheque("facecam", async () => undefined)).toEqual({ actif: true, capacites: [ID.objetEtiquette] });
  });
});

describe("(e) vraie prise filmée : le carton est pose, aucun flou (FOND-FLOU-C10-04-c)", () => {
  const c = { videoId: "v", formatId: "facecam", moteurId: "montage-facecam", ratios: ["9:16"], dureeCibleSec: 12, script: { blocs: [], texteComplet: "" }, distribution: [{ role: "Face caméra", source: "rush" }], briques: { etalonnage: true, "sous-titres": true, "mention-ia": false }, styles: { lut: null }, entrees: {}, reglages: {}, plans: [], prononciations: [], sousTitres: { base: "simple", intensite: "equilibre" } } as unknown as CommandeFabrication;
  const plans = [{ ordre: 1, debutSec: 0, finSec: 12, texte: "", segmentId: "facecam", sourceImage: "double", motsEnValeur: [], cadrage: { pointInteret: { x: 0.5, y: 0.4 }, zoom: 1, valeur: "large" }, transition: "coupe", angle: "face" }] as never;
  const base = { ratio: "9:16" as const, plans, segments: [], dureeSec: 12, audioCle: "m.mov", pistesDouble: { face: "m.mov" }, pistesDepuisLook: true };
  const planCarton = { version: "plan-scenes-1", format: { largeur: 1080, hauteur: 1920, fps: 25 }, facecam: true, dureeMs: 12000, habillage: { fond: "ivoire", accent: "terracotta" }, mots: [], scenes: [{ id: "b", version: 1, empreinte: "0123456789abcdef", mots: { premier: 0, dernier: 1 }, debutMs: 3000, finMs: 6000, niveau: 1, position: "centre", transition: { entree: "fondu", sortie: "fondu", dureeMs: 400 }, piece: CARTON, parametres: {} }] } as unknown as PlanValide;

  it("le plan garde la scene du carton et aucune fenetre de flou n'est posee", () => {
    const p = parametresComposition(c, { ...base, planScenes: planCarton }, RECETTE_COMPOSITION_FACECAM);
    expect(p.image.planScenes?.scenes.map((s) => s.piece)).toEqual([CARTON]);
    expect("fondFlouCartes" in p.image).toBe(false);
  });
});
