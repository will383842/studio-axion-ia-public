/** D-04, étapes 4 à 7 : la hauteur des sous-titres branchée sur l'habillage, les quatre formats, la composition et le contrôle. */
import { describe, expect, it } from "vitest";
import { contrasteWcag } from "@/briques/charte/axion-2026";
import { CHARTE_2027 } from "@/briques/charte/charte-2027";
import { parametresComposition } from "@/briques/composition/parametres";
import { controlerFormat, DIMENSIONS_FACECAM, hauteurLettrePx, plansDuFormat, type PlanFormat, type RatioFacecam } from "@/briques/formats-facecam";
import { lignesParPlan } from "@/briques/formats-facecam/placer-sous-titres";
import { carteDepuisTextes } from "@/briques/motion";
import type { PisteVisage, PlanCamera } from "@/briques/realisation";
import { MODELE_FACE_CAMERA_2027 } from "@/briques/sous-titres/face-camera-2027";
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import { habillageFacecamRatio, preparerHabillagesFormats } from "@/moteurs/montage-facecam/declinaisons";
import { habillageFacecam, RECETTE_COMPOSITION_FACECAM, type EntreeHabillageFacecam } from "@/moteurs/montage-facecam/habillage";
import { placementDeLaCommande } from "@/moteurs/montage-facecam/placement-sous-titres";
import type { EtatChaine } from "@/moteurs/montage-facecam/chaine";
import type { OutilsMontage } from "@/briques/composition/montage";

const SOURCE = { largeur: 3840, hauteur: 2160 };
const RATIOS: RatioFacecam[] = ["9:16", "4:5", "1:1", "16:9"];

const commande = (marques: { modele?: boolean; zone?: boolean; position?: "bas" | "milieu" } = {}): CommandeFabrication =>
  ({
    videoId: "v-d04",
    formatId: "facecam",
    ratios: ["9:16"],
    script: { blocs: [], texteComplet: "un deux trois" },
    distribution: [],
    briques: { "sous-titres": true },
    entrees: marques.zone ? { facecamZoneTexte: 1 } : {},
    reglages: {},
    plans: [],
    sousTitres: { base: "simple", intensite: "equilibre" },
    styles: { lut: null, ...(marques.modele ? { styleVerrouille: { sousTitres: { modeleId: MODELE_FACE_CAMERA_2027, motsParGroupe: 3, position: marques.position ?? "bas" } } } : {}) },
  }) as unknown as CommandeFabrication;

const plan = (debutSec: number, finSec: number, taille: 100 | 115 | 130 = 100): PlanCamera => ({
  debutSec, finSec, priseDebutSec: debutSec, priseFinSec: finSec, taille,
  cadre: { x: 1312, y: 0, largeur: 1214, hauteur: 2160 }, ouverture: debutSec === 0 ? "debut" : "coupe", yeuxHauteur: 0.34,
});

/** Visage gros : menton à 60 % de l'image, la ligne d'aujourd'hui (62 %) le touche. */
const grosPlan = (debutSec: number, finSec: number): PlanFormat => ({ ...plan(debutSec, finSec, 115), ratio: "9:16", yeuxLargeur: 0.5, visage: [0.25, 0.18, 0.5, 0.45], agrandissement: 1 });

const piste: PisteVisage = { version: 1, largeurSource: 3840, hauteurSource: 2160, imagesParSec: 25, visageTrouvePct: 100, echantillons: Array.from({ length: 50 }, (_, i) => ({ t: i * 0.2, yeuxX: 0.5, yeuxY: 0.36, boite: [0.445, 0.245, 0.11, 0.27] as [number, number, number, number], bouche: 0.2, confiance: 1 })) };
const etat = (cle?: string) => ({ plans: [plan(0, 4), plan(4, 8, 115)], travaux: { visages: { statut: "termine", resultat: cle ? { pisteVisageCle: cle } : {} } } }) as unknown as EtatChaine;

const mots: MotHorodate[] = Array.from({ length: 16 }, (_, i) => ({ mot: "et", debutSec: i * 0.5, finSec: i * 0.5 + 0.4 }));
const entree = (x: Partial<EntreeHabillageFacecam> = {}): EntreeHabillageFacecam => ({ pisteMonteeCle: "m.mov", dureeSec: 8, mots, prefixeCartes: "c", ...x });
const placement = { plans: [grosPlan(0, 8)], position: "bas" as const };
const demiPct = (ratio: RatioFacecam) => (0.6 * hauteurLettrePx(ratio) * 100) / DIMENSIONS_FACECAM[ratio].hauteur;

describe("D-04 · allumage : les deux marques figées", () => {
  const lire = async () => piste;
  it("aucune marque, ou une seule : rien", async () => {
    for (const m of [{}, { modele: true }, { zone: true }]) expect(await placementDeLaCommande(commande(m), etat("p"), lire)).toEqual({});
  });
  it("les deux : les plans du 9:16 avec le visage, et la position du style", async () => {
    const r = await placementDeLaCommande(commande({ modele: true, zone: true, position: "milieu" }), etat("p"), lire);
    expect(r.placement?.position).toBe("milieu");
    expect(r.placement?.plans.map((p) => [p.ratio, p.debutSec, p.visage.length])).toEqual([["9:16", 0, 4], ["9:16", 4, 4]]);
  });
  it("piste absente ou illisible, ou multicaméra : la position d'aujourd'hui", async () => {
    const c = commande({ modele: true, zone: true });
    expect(await placementDeLaCommande(c, etat(), lire)).toEqual({});
    expect(await placementDeLaCommande(c, etat("p"), async () => { throw new Error("panne"); })).toEqual({});
    expect(await placementDeLaCommande(c, etat("p"), undefined)).toEqual({});
    expect(await placementDeLaCommande(c, { ...etat("p"), multicamera: { piste: {} } } as unknown as EtatChaine, lire)).toEqual({});
  });
});

describe("D-04 · habillage 9:16", () => {
  it("éteint : entrée inchangée, sans clé nouvelle", () => {
    const avant = habillageFacecam(entree()).entree;
    expect(avant).not.toHaveProperty("lignesSousTitres");
    expect(habillageFacecam(entree({ placement: undefined })).entree).toEqual(avant);
  });

  it("gros visage : la ligne descend, sous la bouche et au-dessus de 65 %", () => {
    const { lignesSousTitres } = habillageFacecam(entree({ placement })).entree;
    expect(lignesSousTitres!.length).toBeGreaterThan(0);
    const bouche = (0.34 + 0.36 * 0.45) * 100;
    for (const l of lignesSousTitres!) {
      expect(l.centrePct).not.toBe(62);
      expect(l.centrePct - demiPct("9:16")).toBeGreaterThanOrEqual(bouche);
      expect(l.centrePct + demiPct("9:16")).toBeLessThanOrEqual(65);
      expect(Object.keys(l).sort()).toEqual(["centrePct", "debutSec", "finSec"]);
    }
  });

  it("écran partagé : la ligne juste sous la carte, plus sous les boutons des réseaux", () => {
    const cartes = [{ id: "c1", debutSec: 2, finSec: 5, disposition: "moitie-haute" as const, carte: carteDepuisTextes("liste", ["Trois raisons", "Gagner du temps", "Former l'équipe"])! }];
    const avant = habillageFacecam(entree({ cartes })).entree.ecransPartages![0];
    const apres = habillageFacecam(entree({ cartes, placement })).entree.ecransPartages![0];
    expect(avant.ligne!.centrePct).toBeGreaterThan(80);
    expect(apres.ligne!.centrePct).toBe(52.6);
    expect(apres.sourceY).toBeLessThan(avant.sourceY);
  });

  it("lettre à 85 % : jamais sous 48 px, la taille demandée comptée", () => {
    const serre: PlanFormat = { ...grosPlan(0, 4), visage: [0.25, 0.16, 0.5, 0.4138] };
    const groupes = [{ debutSec: 0, finSec: 4 }];
    expect(lignesParPlan("9:16", [serre], groupes, "bas")[0].echelle).toBe(0.85);
    expect(lignesParPlan("9:16", [serre], groupes, "bas", 0.75)[0].echelle).toBe(1);
  });
});

describe("D-04 · les autres formats", () => {
  const plans916 = [plan(0, 8, 115)];
  for (const ratio of RATIOS.slice(1)) {
    it(`${ratio} : éteint inchangé ; allumé, une ligne dans l'image, sous la bouche`, () => {
      const plansFormat = plansDuFormat(ratio, plans916, SOURCE, piste);
      const avant = habillageFacecamRatio({ ...entree(), plansFormat }, ratio);
      expect(avant.entree).not.toHaveProperty("lignesSousTitres");
      const apres = habillageFacecamRatio({ ...entree({ placement }), plansFormat }, ratio);
      const lignes = apres.entree.lignesSousTitres!;
      expect(lignes.length).toBeGreaterThan(0);
      for (const l of lignes) expect(l.centrePct + demiPct(ratio)).toBeLessThanOrEqual(100);
      expect(apres.controle?.alertes.filter((a) => a.code === "debordement-sous-titres")).toEqual([]);
    });
  }

  it("la base gardée pour la composition du format porte les lignes, seulement allumé", async () => {
    const outils = { signer: async () => ({ lectures: {}, depots: {} }), rendu: () => ({ soumettre: async () => {} }) } as unknown as OutilsMontage;
    for (const p of [undefined, placement]) {
      const e = { declinaisons: { ratios: ["4:5"], cadrages: { "4:5": { statut: "termine", resultat: { fichierCle: "f.mov" } } }, plans: { "4:5": plansDuFormat("4:5", plans916, SOURCE, piste) } } } as unknown as EtatChaine;
      const { pisteMonteeCle: _c, ...sans } = entree(p ? { placement: p } : {});
      void _c;
      await preparerHabillagesFormats(e, sans, outils);
      const sup = e.declinaisons!.habillages!["4:5"]!.base.supplements!;
      expect("lignesSousTitres" in sup).toBe(!!p);
    }
  });
});

describe("D-04 · composition", () => {
  const c = commande({ modele: true, zone: true });
  const recette = { ...RECETTE_COMPOSITION_FACECAM, modeleSousTitres: MODELE_FACE_CAMERA_2027 };
  const segments = habillageFacecam(entree()).segments;
  const base = { ratio: "9:16" as const, plans: [], segments, dureeSec: 8, mots };
  const passages = (x: object) => parametresComposition(c, { ...habillageFacecam(entree()).entree, ...base, ...x }, recette).texte.sousTitres?.passagesJonction;

  it("absentes ou vides : les passages d'avant, absents compris", () => {
    expect(passages({})).toBeUndefined();
    expect(passages({ lignesSousTitres: [] })).toBeUndefined();
  });
  it("ajoutées APRÈS les écrans partagés, qui gardent la priorité", () => {
    const ecransPartages = [{ debutSec: 2, finSec: 4, carteCle: "k", sourceY: 0, ligne: { centrePct: 52.6 } }];
    const lignesSousTitres = [{ debutSec: 0, finSec: 8, centrePct: 60 }];
    expect(passages({ ecransPartages, lignesSousTitres })!.map((p) => p.centrePct)).toEqual([52.6, 60]);
  });
});

describe("D-04 · contrôle", () => {
  const juger = (centrePct: number, x: object = {}) => controlerFormat({ ratio: "9:16", plans: [grosPlan(0, 4), grosPlan(4, 8)], sousTitres: { centrePct }, ...x });

  it("allumé : la ligne se compare au menton, UNE alerte info pour tous les plans", () => {
    const alertes = juger(62, { placement: true }).alertes;
    expect(alertes).toEqual([expect.objectContaining({ gravite: "info", message: "Sur 2 plans, le visage est trop près : les sous-titres touchent le menton." })]);
    expect(juger(62).alertes).toEqual([]);
  });
  it("allumé : une ligne entière au-dessus des cheveux n'est pas un défaut", () => {
    expect(juger(10, { placement: true }).defauts.filter((d) => d.type === "sous-titres-sur-visage")).toEqual([]);
    expect(juger(10).defauts.some((d) => d.type === "sous-titres-sur-visage")).toBe(true);
  });
  it("allumé : la bouche couverte reste un défaut", () => {
    expect(juger(48, { placement: true }).defauts.some((d) => d.type === "sous-titres-sur-visage")).toBe(true);
  });
});

describe("D-04 · contraste de la lettre sur son contour", () => {
  it("ivoire et corail dépassent 4,5 sur le brun du contour", () => {
    const { texteClair, corail, contour } = CHARTE_2027.couleurs;
    for (const c of [texteClair, corail]) expect(contrasteWcag(c, contour)).toBeGreaterThan(4.5);
  });
});
