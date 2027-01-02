/** X-17 : trois secondes de marque à la fin du face caméra. Tout simulé, aucun réseau. */
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";
import { LOGO_DESSIN, planifierCarteFin, RAPPORT_LOGO } from "@/briques/charte/carte-fin";
import { MARQUE, SLOGAN } from "@/briques/charte/slogan";
import { rectangleSur } from "@/briques/formats-facecam/zones";
import { effetsPermis, NIVEAUX_EFFECTIFS } from "@/briques/rythme-video/effets/par-generateur";
import type { CommandeFabrication } from "@/domaine/types";
import { creerFacecamSimule } from "@/fournisseurs/facecam";
import { creerServiceRenduSimule } from "@/fournisseurs/simulation/rendu";
import type { DemandeRendu } from "@/fournisseurs/types";
import type { OutilsMontage } from "@/briques/composition/montage";
import { avancerChaine, etatChaineInitial, type DependancesChaine, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { completerAvecDeclinaisons, habillageFacecamRatio } from "@/moteurs/montage-facecam/declinaisons";
import { resultatChaine } from "@/moteurs/montage-facecam/etapes-chaine";
import { estCarteDeFin, finDemandee } from "@/moteurs/montage-facecam/fin-de-marque";
import { habillageFacecam, RECETTE_COMPOSITION_FACECAM, type EntreeHabillageFacecam } from "@/moteurs/montage-facecam/habillage";
import { commandeEssai } from "./aide-chaine";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande } = await import("@/services/fabrication");
const { ecrireParametre } = await import("@/services/_commun");

const RATIOS = ["9:16", "4:5", "1:1", "16:9"] as const;
const MARQUEE = { facecamFin: { marque: 1 } };

async function monter(entrees: Record<string, unknown>, o: { ratios?: string[]; finRate?: boolean; courte?: boolean } = {}) {
  const demandes: DemandeRendu[] = [];
  let horloge = 0;
  const rendu = creerServiceRenduSimule(() => (horloge += 6_000));
  const habillage: OutilsMontage = {
    rendu: () => ({
      soumettre: async (d: DemandeRendu) => (demandes.push(d), rendu.soumettre(d)),
      etat: async (id) => {
        const d = demandes.find((x) => x.idRendu === id);
        if (o.finRate && d && estCarteDeFin(d.sortie.cle)) return { statut: "echec", erreur: { code: "inconnu", reessayable: false, message: "Panne simulée." } };
        return rendu.etat(id);
      },
    }),
    recette: RECETTE_COMPOSITION_FACECAM,
    signer: async (lectures, depots) => ({ lectures: Object.fromEntries(Object.entries(lectures).map(([n, c]) => [n, `https://r2.exemple/lire/${c}`])), depots: Object.fromEntries(depots.map((d) => [d.cle, `https://r2.exemple/deposer/${d.cle}`])) }),
    cle: (c, nom) => `facecam/${c.videoId}/${nom}`,
  };
  const deps: DependancesChaine = { facecam: creerFacecamSimule(), maintenant: () => 0, habillage };
  const base = commandeEssai(entrees);
  // La transcription simulée suit le script : le texte de l'aide, répété, donne une vidéo de plus de 15 s.
  const texte = base.script!.texteComplet;
  const c = { ...base, ...(o.ratios ? { ratios: o.ratios } : {}), script: { blocs: [], texteComplet: o.courte ? texte : [texte, texte, texte].join(" ") } } as CommandeFabrication;
  let etat: EtatChaine = etatChaineInitial();
  for (let i = 0; i < 80 && !etat.fini && !etat.echec; i++) etat = JSON.parse(JSON.stringify(await avancerChaine(etat, c, { travailId: "t-1", versionId: "ver-1" }, deps))) as EtatChaine;
  expect(etat.fini).toBe(true);
  const resultat = completerAvecDeclinaisons(resultatChaine(c, etat, false), etat);
  return { etat, demandes, resultat, c };
}

const cartesDeFin = (d: DemandeRendu[]) => d.filter((x) => estCarteDeFin(x.sortie.cle));
const dureeDe = (etat: EtatChaine) => Number((etat.travaux.cadrage!.resultat as { dureeSec?: number }).dureeSec) || etat.coupes!.dureeSortieSec;

describe("fin de marque", () => {
  it("seule la marque 1 la demande", () => {
    expect(finDemandee(MARQUEE)).toBe(true);
    for (const x of [undefined, {}, { facecamFin: { marque: 0 } }, { facecamFin: true }]) expect(finDemandee(x)).toBe(false);
  });

  it("marque posée : la vidéo dure 3 s de plus, carte plein écran à la fin, annoncée partout", async () => {
    const { etat, demandes, resultat } = await monter(MARQUEE);
    const montage = dureeDe(etat);
    const base = etat.habillage!.base;
    expect(base.dureeSec).toBeCloseTo(montage + 3, 6);
    expect(base.plans.at(-1)!.finSec).toBeCloseTo(montage + 3, 6);
    const fin = base.supplements!.cartesPleinEcran!.at(-1)!;
    expect([fin.debutSec, fin.finSec]).toEqual([montage, +(montage + 3).toFixed(3)]);
    expect(cartesDeFin(demandes)).toHaveLength(1);
    expect(cartesDeFin(demandes)[0].parametres).toEqual({ composition: "CarteFinAxion", proprietes: { largeur: 1080, hauteur: 1920, dureeSec: 3, adresse: MARQUE, slogan: SLOGAN } });
    expect(resultat.sorties[0].dureeSec).toBeCloseTo(montage + 3, 1);
    // Aucun sous-titre ni mot sur la carte ; la piste montée garde sa durée.
    expect(Math.max(...base.segments.flatMap((s) => s.mots.map((m) => m.finSec)))).toBeLessThanOrEqual(montage);
    expect(etat.sauts).toEqual([]);
  });

  it("le contrôle des couleurs ne mesure rien sur la carte", async () => {
    const { etat } = await monter(MARQUEE);
    const sans = await monter({});
    expect(etat.habillage!.base.supplements!.controleCouleurs).toEqual(sans.etat.habillage!.base.supplements!.controleCouleurs);
  });

  it("éteint ou ancienne vidéo : demandes et état identiques, à l'octet", async () => {
    const sans = await monter({});
    const autre = await monter({ facecamFin: undefined });
    expect(JSON.stringify(autre.demandes)).toBe(JSON.stringify(sans.demandes));
    expect(JSON.stringify(autre.etat)).toBe(JSON.stringify(sans.etat));
    expect(cartesDeFin(sans.demandes)).toEqual([]);
    expect(sans.etat.habillage!.base.dureeSec).toBeCloseTo(dureeDe(sans.etat), 6);
    expect(sans.resultat.sorties[0].dureeSec).toBeCloseTo(dureeDe(sans.etat), 6);
  });

  it("la carte rate : la durée du montage revient, le visage ne reste pas figé", async () => {
    const { etat, resultat } = await monter(MARQUEE, { finRate: true, ratios: ["9:16", "1:1"] });
    const montage = dureeDe(etat);
    for (const base of [etat.habillage!.base, etat.declinaisons!.habillages!["1:1"]!.base]) {
      expect(base.dureeSec).toBeCloseTo(montage, 6);
      expect(base.plans.at(-1)!.finSec).toBeCloseTo(montage, 6);
      expect(base.supplements!.cartesPleinEcran?.some((x) => estCarteDeFin(x.carteCle)) ?? false).toBe(false);
    }
    // (le double de simulation ne rend pas de durée de cadrage pour les autres formats : seul le 9:16 est lu ici)
    expect(resultat.sorties[0].dureeSec).toBeCloseTo(montage, 1);
  });

  it("chaque format : + 3 s une seule fois, et un format ajouté après coup aussi", async () => {
    const { etat, demandes, resultat } = await monter(MARQUEE, { ratios: ["9:16", "1:1"] });
    const montage = dureeDe(etat);
    expect(cartesDeFin(demandes).map((d) => d.sortie.cle.split("/").pop()).sort()).toEqual(["fin-1x1.mp4", "fin-9x16.mp4"]);
    for (const s of resultat.sorties) expect(s.dureeSec).toBeCloseTo(montage + 3, 1);
    const reprise = (resultat.projetMontage as { repriseFormats: { habillage: { dureeSec: number; fin?: boolean } } }).repriseFormats.habillage;
    expect(reprise.dureeSec).toBeCloseTo(montage, 6);
    expect(reprise.fin).toBe(true);
    const entree: EntreeHabillageFacecam = { pisteMonteeCle: "p.mov", dureeSec: reprise.dureeSec, mots: etat.habillage!.base.mots!, prefixeCartes: "x/cartes", fin: true };
    for (const r of RATIOS) {
      const h = habillageFacecamRatio(entree, r);
      expect(h.entree.dureeSec, r).toBeCloseTo(montage + 3, 6);
      expect(h.cartes.filter((k) => estCarteDeFin(k.cle)), r).toHaveLength(1);
    }
    expect(habillageFacecam(entree).entree.dureeSec).toBeCloseTo(montage, 6);
  });

  it("vidéo de moins de 15 s : pas de fin, et c'est dit", async () => {
    const { etat, demandes } = await monter(MARQUEE, { courte: true });
    expect(dureeDe(etat)).toBeLessThan(15);
    expect(cartesDeFin(demandes)).toEqual([]);
    expect(etat.sauts.some((s) => s.brique === "La fin de marque" && s.message.includes("15 secondes"))).toBe(true);
  });

  it("rendu pas reconstruit (marque 0) : pas de fin, une ligne dit pourquoi", async () => {
    const { etat, demandes } = await monter({ facecamFin: { marque: 0 } });
    expect(cartesDeFin(demandes)).toEqual([]);
    expect(etat.sauts).toContainEqual({ brique: "La fin de marque", message: "La fin de marque n'a pas pu être posée." });
  });

  it("pas de double fin : le logo noir du rythme n'est permis à aucun niveau du face caméra", () => {
    for (const n of NIVEAUX_EFFECTIFS) expect(JSON.stringify(effetsPermis("facecam", n)), n).not.toContain("fin-logo-noir");
  });

  it("la carte : logo jamais étiré ni recoloré, slogan à 44 px au moins, tout dans le bloc, quatre formats", () => {
    for (const [l, h] of [[1080, 1920], [1080, 1350], [1080, 1080], [1920, 1080]] as const) {
      const p = planifierCarteFin(l, h, 3, { slogan: true });
      expect(p.logo.largeur / p.logo.hauteur).toBeCloseTo(RAPPORT_LOGO, 6);
      expect(p.texte.taillePx).toBeGreaterThanOrEqual(44);
      expect(p.logo.y).toBeGreaterThanOrEqual(p.carte.y);
      // Le texte passe sous le DESSIN du logo (le fichier a du vide transparent en dessous).
      expect(p.texte.y).toBeGreaterThanOrEqual(p.logo.y + p.logo.hauteur * LOGO_DESSIN.bas);
      expect(p.texte.y + 2 * p.texte.taillePx * 1.3).toBeLessThanOrEqual(p.carte.y + p.carte.hauteur);
      expect(p.tenueImages / p.fps).toBeGreaterThanOrEqual(2);
    }
    expect(planifierCarteFin(1080, 1920, 3, {})).toEqual(planifierCarteFin(1080, 1920));
    const composant = readFileSync("studio-rendu/compositions/commune/fin/CarteFinAxion.tsx", "utf8");
    expect(composant).not.toMatch(/filter|tint|mixBlendMode/);
  });

  it("en largeur : phrase nettement plus grande, juste sous le logo, dans la zone sûre (CODE-173)", () => {
    const p = planifierCarteFin(1920, 1080, 3, { slogan: true });
    const sur = rectangleSur("16:9");
    const hautDessin = p.logo.y + p.logo.hauteur * LOGO_DESSIN.haut;
    const basDessin = p.logo.y + p.logo.hauteur * LOGO_DESSIN.bas;
    const basTexte = p.texte.y + 2 * p.texte.taillePx * 1.3;
    expect(p.texte.taillePx).toBeGreaterThanOrEqual(72);
    expect(p.texte.y - basDessin).toBeGreaterThanOrEqual(16);
    expect(p.texte.y - basDessin).toBeLessThanOrEqual(48);
    expect(hautDessin).toBeGreaterThanOrEqual(sur.y);
    expect(basTexte).toBeLessThanOrEqual(sur.y + sur.hauteur);
    // L'ensemble (dessin du logo et phrase) est centré en hauteur, et le logo ne rapetisse pas.
    expect((hautDessin + basTexte) / 2).toBeCloseTo(540, 0);
    expect(p.logo.largeur).toBeGreaterThanOrEqual(1000);
    expect(p.logo.x + p.logo.largeur / 2).toBeCloseTo(960, 6);
  });

  it("en hauteur et en carré : plan inchangé, au pixel (images approuvées)", () => {
    const attendu = [
      { hauteur: 1920, carte: [56, 427.6, 968, 1064.8], logoY: 624.49, texteY: 1181.11 },
      { hauteur: 1350, carte: [56, 142.6, 968, 1064.8], logoY: 339.49, texteY: 896.11 },
      { hauteur: 1080, carte: [56, 56, 968, 968], logoY: 204.49, texteY: 761.11 },
    ];
    for (const a of attendu) {
      const p = planifierCarteFin(1080, a.hauteur, 3, { slogan: true });
      const proche = (v: number[]) => v.map((x) => +x.toFixed(2));
      expect(proche([p.carte.x, p.carte.y, p.carte.largeur, p.carte.hauteur]), String(a.hauteur)).toEqual(a.carte);
      expect(proche([p.logo.x, p.logo.y, p.logo.largeur, p.logo.hauteur])).toEqual([162.48, a.logoY, 755.04, 524.62]);
      expect(proche([p.texte.y, p.texte.taillePx, p.carte.rayon])).toEqual([a.texteY, 44, 48]);
    }
  });
});

describe("fin de marque : figée au lancement", () => {
  const VIDEO = "v-04";
  const lancer = async (reglage: unknown, capacites?: string[]) => {
    reinitialiserDepots();
    reinitialiserRequete();
    await auth.seConnecter("essai-fin-de-marque", false);
    await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"] });
    if (reglage !== undefined) await ecrireParametre("habillage.finDeMarque", reglage);
    vi.stubEnv("STUDIO_RENDU_URL", capacites ? "http://rendu.essai" : "");
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ capacites })));
    try {
      return (await construireCommande(VIDEO)).entrees as { facecamFin?: unknown };
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  };
  beforeAll(() => preparerMotDePasse("essai-fin-de-marque"));

  it("éteint : la commande ne porte rien", async () => {
    for (const r of [undefined, false, "true", 1]) expect("facecamFin" in (await lancer(r))).toBe(false);
  });
  it("allumé : marque 1 si le rendu sait le faire, 0 sinon", async () => {
    expect((await lancer(true, ["composition", "composition.fin-facecam"])).facecamFin).toEqual({ marque: 1 });
    expect((await lancer(true, ["composition"])).facecamFin).toEqual({ marque: 0 });
    expect((await lancer(true)).facecamFin).toEqual({ marque: 0 });
  });
});
