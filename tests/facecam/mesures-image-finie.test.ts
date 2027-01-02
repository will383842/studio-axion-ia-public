/** D-15b, seconde partie : la face caméra demande la mesure de la vidéo finie et s'en sert. Données inventées. */
import { describe, expect, it } from "vitest";
import { parametresComposition } from "@/briques/composition/parametres";
import type { CommandeFabrication, SegmentSousTitres } from "@/domaine/types";
import { decorsCatalogue } from "@/donnees/decors-catalogue";
import { ACCESSOIRE_MICRO, HABILLAGE_AVOCAT, PROFIL_SON_AVOCAT, STYLE_SOUS_TITRES_AVOCAT } from "@/donnees/elements-avocat";
import { formatAvocat, RECETTE_MONTAGE_AVOCAT } from "@/formats/avocat";
import type { EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { RECETTE_COMPOSITION_FACECAM } from "@/moteurs/montage-facecam/habillage";
import { mesurer } from "@/moteurs/montage-facecam/mesures-relecture";
import { conclurePasse, juger, type ElementRelu } from "@/moteurs/montage-facecam/relecture-deux-passes";

const MAINTENANT = "2026-11-17T08:00:00.000Z";
const n1 = decorsCatalogue(MAINTENANT).find((d) => d.id === "decor-n1-halo-orange")!;

function commande(entrees: Record<string, unknown>): CommandeFabrication {
  return {
    versionContrat: 2, moteurId: "montage-avocat", videoId: "v-test", formatId: "avocat", versionFormat: 2, profilRenduVersion: 1,
    dureeCibleSec: 12, ratios: ["9:16"],
    script: { blocs: [{ id: "b", blocRecette: "accroche", segments: [{ id: "s1", texte: "30 clients 45 jours" }] }], texteComplet: "30 clients 45 jours" },
    distribution: [{ role: "Face caméra", source: "double", modeAngles: "un-angle", visagesResolus: { "trois-quarts": { visageId: "vis-1" } } }],
    styles: {
      lut: null,
      sousTitres: { id: "st-avocat-v1", nom: "Avocat", valeur: STYLE_SOUS_TITRES_AVOCAT },
      habillage: { id: "hab-avocat-v1", nom: "Avocat", valeur: HABILLAGE_AVOCAT },
      profilSon: { id: "ps-avocat-v1", nom: "Avocat", valeur: PROFIL_SON_AVOCAT },
      musique: null,
      decor: { id: n1.id, nom: n1.nom, valeur: n1.valeur as never },
    },
    briques: { "sous-titres": true, etalonnage: true, illustrations: true, son: true, habillage: true, "texte-ecran": true, "mention-ia": false },
    entrees, reglages: {}, plans: [], prononciations: [], mentionIA: { active: false } as never, budgetMax: { centimes: 15000, devise: "EUR" },
    accessoires: [{ id: "acc-micro-podcast", nom: "Micro", valeur: ACCESSOIRE_MICRO }],
    profilRealisme: formatAvocat.profilRendu?.realisme, profilRendu: formatAvocat.profilRendu, recetteMontage: RECETTE_MONTAGE_AVOCAT,
    construiteLe: MAINTENANT, sousTitres: { base: "karaoke", intensite: "equilibre" },
    medias: { "decor-n1-halo-orange": { cle: "/demo/decors/fond-1-halo-orange.jpg", mime: "image/jpeg" }, "illu-essai": { cle: "/demo/illustrations/essai.jpg", mime: "image/jpeg" } },
  } as CommandeFabrication;
}

const mot = (m: string, d: number) => ({ mot: m, debutSec: d, finSec: d + 0.3 });
const segments = (n: number): SegmentSousTitres[] => Array.from({ length: n }, (_, i) => ({ id: `g${i}`, debutSec: i, finSec: i + 0.8, style: "impact" as const, mots: [mot("essai", i + 0.1)] }));
const PLANS = [{ ordre: 1, debutSec: 0, finSec: 40, texte: "t", segmentId: "s1", sourceImage: "double" as const, motsEnValeur: [], cadrage: { pointInteret: { x: 0.5, y: 0.38 }, zoom: 1, valeur: "large" as const }, transition: "coupe" as const, angle: "trois-quarts" as const }];
const composer = (entrees: Record<string, unknown>, ratio: "9:16" | "1:1" = "9:16", recette = RECETTE_COMPOSITION_FACECAM) =>
  parametresComposition(commande(entrees), { ratio, plans: PLANS, segments: segments(40), dureeSec: 40, positionSousTitresPct: 64 }, recette);
const MARQUE = { facecamRelecture: { passes: 2 } };

describe("D-15b · la demande", () => {
  it("sans la marque, ou hors 9:16, ou pour une autre recette : la demande ne porte rien et reste identique", () => {
    for (const p of [composer({}), composer(MARQUE, "1:1"), composer(MARQUE, "9:16", { ...RECETTE_COMPOSITION_FACECAM, exportFinie: undefined })]) expect("mesurerFinie" in p.export).toBe(false);
    const { exportFinie: _sans, ...dAvant } = RECETTE_COMPOSITION_FACECAM;
    void _sans;
    expect(JSON.stringify(composer({}))).toBe(JSON.stringify(composer({}, "9:16", dAvant)));
  });

  it("avec la marque : 24 zones au plus, réparties sur toute la durée, à la hauteur des sous-titres", () => {
    const zones = composer(MARQUE).export.mesurerFinie!.zonesTexte;
    expect(zones).toHaveLength(24);
    expect(zones[0].t).toBeLessThan(2);
    expect(zones.at(-1)!.t).toBeGreaterThan(38);
    for (const z of zones) expect(z.y + z.hauteur / 2).toBeCloseTo(0.64, 5);
  });
});

const carte = (id: string, debutSec: number, finSec: number): ElementRelu => ({ id, sorte: "carte", debutSec, finSec, textes: ["Trois idées"], pleinEcran: true });
const sur = (finie: Record<string, number>, elements = [carte("a", 2, 6), carte("b", 8, 12)]) => mesurer({ elements, visageCache: [], format: null, finie });

describe("D-15b · le jugement", () => {
  it("un passage vise l'élément avec lequel il se recouvre le plus ; aucun : signalé sans élément", () => {
    expect(sur({ clignotements: 1, clignotement1Debut: 5, clignotement1Fin: 10, noirs: 1, noir1Debut: 20, noir1Fin: 21 })).toEqual([
      { elementId: "b", defaut: "clignote", instantSec: 7.5 },
      { elementId: null, defaut: "noir", instantSec: 20.5 },
    ]);
  });

  it("peu lisible : plus d'un fond sur quatre trop clair pour l'ivoire ; jamais fautif", () => {
    expect(sur({ fondTexte1: 0.9, fondTexte2: 0.2, fondTexte3: 0.2, fondTexte4: 0.2 })).toEqual([]);
    const m = sur({ fondTexte1: 0.9, fondTexte2: 0.9, fondTexte3: 0.2, fondTexte4: 0.2 });
    expect(m).toEqual([{ elementId: null, defaut: "peu-lisible", instantSec: 0 }]);
    expect(juger({ instants: [], lecture: null, mesures: m, textesPermis: [] }).fautifs).toEqual([]);
  });

  it("mesures absentes (ancien conteneur) : aucun défaut", () => {
    expect(sur({})).toEqual([]);
    expect(mesurer({ elements: [carte("a", 2, 6)], visageCache: [], format: null })).toEqual([]);
  });

  it("l'élément qui clignote est retiré, et lui seul ; la mesure vient de l'export de l'habillage", () => {
    const passages = ["a", "b"].map((id, i) => ({ id, type: "carte", debutSec: 2 + 6 * i, finSec: 6 + 6 * i, texte: "Trois idées", modele: "liste", origine: "demande" }));
    const etat = {
      relecture: { statut: "images", passe: 1, regard: [] },
      habillage: { cartes: [], base: { supplements: { cartesPleinEcran: passages.map((p) => ({ carteCle: p.id, debutSec: p.debutSec, finSec: p.finSec })) } }, sortie: { mesures: { clignotements: 1, clignotement1Debut: 9, clignotement1Fin: 10 } } },
      monteur: { cartes: [] },
    } as unknown as EtatChaine;
    const r = conclurePasse({ etat, entrees: { facecam: { passages } }, format: null, dureePriseSec: 40, nouvelId: (p) => `${p}-1` });
    expect(r.relecture.bilan?.retires).toBe(1);
    expect(r.relecture.defauts?.map((d) => [d.elementId, d.defaut])).toEqual([["b", "clignote"]]);
  });
});
