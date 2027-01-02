/**
 * Fiche C-14 : la zone du texte en vertical, l'option `zone` du contrôle par format et les plans 9:16 à contrôler.
 * Les autres générateurs lisent des zones qui ne bougent pas : leurs valeurs sont écrites en dur ici.
 */
import { describe, expect, it, vi } from "vitest";
import { ZONES_SURES } from "@/briques/motion/jetons";
import type { PisteVisage, PlanCamera } from "@/briques/realisation";
import { controlerFormat, plans916PourControle, plansDuFormat, visagePx, zoneSure, type EntreeControleFormat, type PlanFormat, type ZoneSure } from "@/briques/formats-facecam";
import { listerReseaux } from "@/reseaux";
import { zoneSure as zoneSortie } from "@/reseaux/sorties";
import { zoneTexte, ZONE_TEXTE_PRUDENTE } from "@/reseaux/zone-texte";

import { mockHeaders, mockNavigation } from "../helpers/next-mocks";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
const { depots } = await import("@/donnees/memoire");
const { construireCommande } = await import("@/services/fabrication");
const { ecrireParametre } = await import("@/services/_commun");

const SOURCE = { largeur: 3840, hauteur: 2160 };
const H = 1920;

const plan = { debutSec: 0, finSec: 4, priseDebutSec: 0, priseFinSec: 4, taille: 100, ouverture: false, yeuxHauteur: 0.34, cadre: { x: 1312, y: 88, largeur: 1116, hauteur: 1984 } } as unknown as PlanCamera;

const plans = () => plans916PourControle([plan], SOURCE);

/** La zone du texte, en fractions, comme l'option du contrôle l'attend. */
const zone = (): ZoneSure => {
  const z = zoneTexte("9:16");
  return { haut: z.haut / 100, droite: z.droite / 100, bas: z.bas / 100, gauche: z.gauche / 100 };
};

/** Centre (%) d'une ligne de sous-titres dont le BAS est à ce pourcentage (ligne de 84 px). */
const centrePourBas = (basPct: number) => ((basPct / 100) * H - 42) / H * 100;

const controle = (centrePct: number, o: Partial<EntreeControleFormat> = {}) => controlerFormat({ ratio: "9:16", plans: plans(), sousTitres: { centrePct }, ...o });
const codes = (c: ReturnType<typeof controlerFormat>) => c.alertes.map((a) => a.code);

describe("C-14 : une seule zone du texte, avec source et date", () => {
  it("9:16 : union du registre et de la valeur prudente (bas 35, droite 18)", () => {
    expect(zoneTexte("9:16")).toMatchObject({ haut: 14, droite: 18, bas: 35, gauche: 7 });
    expect(ZONE_TEXTE_PRUDENTE["9:16"]).toMatchObject({ haut: 14, droite: 18, bas: 35, gauche: 6, releveLe: "2027-01-01" });
    expect(zoneTexte("9:16").source).toContain("35 %");
    expect(zoneTexte("9:16").releveLe).toBe("2027-01-01");
  });

  it("des réseaux donnés : la valeur prudente reste un plancher", () => {
    expect(zoneTexte("9:16", ["linkedin"])).toMatchObject({ haut: 14, droite: 18, bas: 35, gauche: 7 });
  });

  it("les trois autres formats gardent l'union d'aujourd'hui", () => {
    for (const r of ["4:5", "1:1", "16:9"] as const) {
      const { source, releveLe, ...marges } = zoneTexte(r);
      expect(marges, r).toEqual(zoneSortie(r));
      expect(source).not.toBe("");
      expect(releveLe).not.toBe("");
    }
  });

  it("aucun autre générateur ne bouge : zones des sorties, de la charte et du registre", () => {
    expect(zoneSortie("9:16")).toEqual({ haut: 14, droite: 18, bas: 30, gauche: 7 });
    expect(ZONES_SURES["9:16"]).toEqual({ haut: 0.14, droite: 0.16, bas: 0.3, gauche: 0.07 });
    expect(Object.fromEntries(listerReseaux().map((r) => [r.id, r.zonesProtegees["9:16"] ?? null]))).toEqual({
      linkedin: { haut: 8, droite: 4, bas: 14, gauche: 4 },
      instagram: { haut: 14, droite: 16, bas: 30, gauche: 6 },
      facebook: { haut: 14, droite: 16, bas: 30, gauche: 6 },
      tiktok: { haut: 10, droite: 18, bas: 26, gauche: 4 },
      youtube: null,
      "youtube-shorts": { haut: 10, droite: 16, bas: 20, gauche: 4 },
    });
    expect(zoneSure("9:16")).toEqual({ haut: 0.14, droite: 0.18, bas: 0.3, gauche: 0.07 });
  });
});

describe("C-14 : l'option `zone` du contrôle", () => {
  it("bas de la ligne à 68 % : rien sans l'option (comme avant), signalé avec la zone du texte", () => {
    expect(controle(centrePourBas(68)).defauts).toEqual([]);
    const c = controle(centrePourBas(68), { zone: zone() });
    expect(c.defauts.map((d) => d.type)).toEqual(["sous-titres-hors-zone"]);
    expect(codes(c)).toEqual(["zone-protegee"]);
  });

  it("la limite est à 65 % : 64,9 % passe, 65,2 % est signalé", () => {
    expect(controle(centrePourBas(64.9), { zone: zone() }).defauts).toEqual([]);
    expect(codes(controle(centrePourBas(65.2), { zone: zone() }))).toEqual(["zone-protegee"]);
  });

  it("au centre par défaut, 62 %, la ligne est dans la zone", () => {
    expect(controle(62, { zone: zone() }).ok).toBe(true);
  });

  it("sans option, le résultat est celui de la zone d'aujourd'hui, codes d'alerte compris", () => {
    for (const pct of [50, 62, 72, 90]) expect(controle(pct).defauts).toEqual(controle(pct, { zone: zoneSure("9:16") }).defauts);
    expect(codes(controle(90))).toEqual(["debordement-sous-titres"]);
  });
});

describe("C-14 : les plans du 9:16, jamais recalculés", () => {
  it("cadre et hauteur des yeux gardés ; visage et agrandissement ajoutés", () => {
    const [p] = plans();
    expect(p).toMatchObject({ ...plan, ratio: "9:16", agrandissement: 0.968 });
    expect(p.cadre).toBe(plan.cadre);
    expect(p.yeuxLargeur).toBeCloseTo(0.5, 2);
    expect(visagePx(p).hauteur).toBeGreaterThan(0);
  });

  it("le visage vient de la piste quand elle existe", () => {
    const piste = { version: 1, largeurSource: 3840, hauteurSource: 2160, imagesParSec: 25, visageTrouvePct: 100, echantillons: [{ t: 1, yeuxX: 0.52, yeuxY: 0.36, boite: [0.465, 0.245, 0.11, 0.27], bouche: 0.2, confiance: 1 }] } as PisteVisage;
    const [p] = plans916PourControle([plan], SOURCE, piste);
    expect(p.yeuxLargeur).toBeCloseTo((0.52 * 3840 - 1312) / 1116, 3);
    expect(p.visage[3]).toBeCloseTo((0.27 * 2160) / 1984, 3);
  });
});

describe("C-14 : écran partagé en vertical", () => {
  const carte = { debutSec: 0, finSec: 4, placement: { sourceY: 300 } };
  /** Bouche (px de l'image finale) d'un plan, la personne posée dans la moitié basse. */
  const bouchePosee = (p: PlanFormat) => p.yeuxHauteur * H + 0.36 * visagePx(p).hauteur - carte.placement.sourceY + H / 2;
  const partage = (centrePct: number) => controle(62, { zone: zone(), ecransPartages: [carte], sousTitres: { centrePct: 62, jonctions: [{ debutSec: 0, finSec: 4, centrePct }] } });

  it("la ligne à 89,7 % est signalée hors zone, sans accuser le visage", () => {
    const c = partage(89.7);
    expect(c.defauts.map((d) => d.type)).toEqual(["sous-titres-hors-zone"]);
  });

  it("la ligne se compare à la bouche telle qu'elle est posée, pas à toute la tête ni à la bouche d'avant placement", () => {
    const bouche = bouchePosee(plans()[0]);
    const dessous = ((bouche + 60) / H) * 100;
    const dessus = ((bouche - 10) / H) * 100;
    expect(partage(dessous).defauts.map((d) => d.type)).not.toContain("sous-titres-sur-visage");
    expect(partage(dessus).defauts.map((d) => d.type)).toContain("sous-titres-sur-visage");
  });
});

describe("C-14, étape 5 · 16:9 : plan à 115 au plus", () => {
  const plan = (debutSec: number, taille: 100 | 115 | 130) => ({ debutSec, finSec: debutSec + 2, priseDebutSec: debutSec, priseFinSec: debutSec + 2, taille, cadre: { x: 1312, y: 0, largeur: 1214, hauteur: 2160 }, ouverture: "coupe" as const, yeuxHauteur: 0.34 });
  const plans = [plan(0, 115), plan(2, 130), plan(4, 130)];
  it("130 devient 115, ou 100 après un 115 : jamais deux plans de même taille par cette règle", () => {
    expect(plansDuFormat("16:9", plans, { largeur: 3840, hauteur: 2160 }).map((p) => p.taille)).toEqual([115, 100, 115]);
  });
  it("les autres formats gardent leurs tailles", () => {
    for (const r of ["4:5", "1:1"] as const) expect(plansDuFormat(r, plans, { largeur: 3840, hauteur: 2160 }).map((p) => p.taille)).toEqual([115, 130, 130]);
  });
});

describe("C-14, étape 6 · la marque figée au lancement", () => {
  it("seulement si `facecam.zoneSureUnique` est allumé", async () => {
    const modele = (await depots().videos.obtenir("v-04"))!;
    const v = { ...modele, id: "v-c14", formatId: "facecam" as const };
    await depots().videos.enregistrer(v);
    expect((await construireCommande(v.id)).entrees).not.toHaveProperty("facecamZoneTexte");
    await ecrireParametre("facecam.zoneSureUnique", true);
    expect((await construireCommande(v.id)).entrees).toMatchObject({ facecamZoneTexte: 1 });
    await ecrireParametre("facecam.zoneSureUnique", false);
  });
});
