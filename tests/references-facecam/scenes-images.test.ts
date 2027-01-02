/**
 * D-26 : prépare, sans rendu, ce que les images comparées dessinent. La chaîne simulée monte chaque texte inventé,
 * l'habillage est branché, et l'on garde la demande de rendu en mode `complet`. Avec `IMAGES_SORTIE=<dossier>`, écrit
 * aussi `scenes.json` (lu par `rendre-images.mts`) et `demandes.json` (demandes des autres générateurs).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/services/_commun", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  lireParametre: async (_cle: string, defaut: unknown) => defaut,
}));

import type { OutilsMontage } from "@/briques/composition/montage";
import { demandeComposition } from "@/briques/composition/montage";
import type { PlanScene, ProprietesImageComposition, ProprietesTexteComposition } from "@/briques/composition/scene";
import { DIMENSIONS_SCENE } from "@/briques/composition/scene";
import { fenetreFormat, visageDuPlan, visagePx } from "@/briques/formats-facecam/cadrage";
import { planDeRepli, validerPlan } from "@/briques/plan-scenes/validateur";
import { PLAN_DEMO } from "@/briques/plan-scenes/demo";
import type { PlanCamera } from "@/briques/realisation";
import { sceneAuTemps } from "@/briques/sous-titres/scene";
import type { CommandeFabrication, SegmentSousTitres } from "@/domaine/types";
import { decorsCatalogue } from "@/donnees/decors-catalogue";
import { ACCESSOIRE_MICRO, HABILLAGE_AVOCAT, PROFIL_SON_AVOCAT, STYLE_SOUS_TITRES_AVOCAT } from "@/donnees/elements-avocat";
import { formatAvocat, RECETTE_MONTAGE_AVOCAT } from "@/formats/avocat";
import { creerFacecamSimule } from "@/fournisseurs/facecam";
import { creerServiceRenduSimule } from "@/fournisseurs/simulation/rendu";
import type { DemandeRendu } from "@/fournisseurs/types";
import { RECETTE_COMPOSITION_AVOCAT } from "@/moteurs/montage-avocat/recette-composition";
import { RECETTE_COMPOSITION_CAS_CONCRET } from "@/moteurs/montage-cas-concret/fabriquer";
import { DUREE_CARTE_FIN_MS, miseEnPageDemo, recadrage } from "@/moteurs/montage-demo-facecam/mise-en-page";
import { pistesEcran, planPourCalque } from "@/moteurs/montage-demo-facecam/pistes";
import { avancerChaine, etatChaineInitial, type DependancesChaine, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { RECETTE_COMPOSITION_FACECAM } from "@/moteurs/montage-facecam/habillage";
import { CARTE_FIN_AXION, DUREE_CARTE_FIN_MS as DUREE_FIN_TUTORIEL_MS, formatDuRatio } from "@/moteurs/montage-tutoriel-outil/proprietes";
import type { PlanProduit } from "@/moteurs/types";
import "@/services/facecam-branchements";
import { motsDuTexte, planTemoin, TEXTES_TEMOIN } from "../../studio-rendu/scripts/temoin-objets-cas-concret";
import { CARTE_HAUTE, CAS, DUREES_SEC, FPS, pisteDessinee, TEXTES, VISAGES } from "../../outils/references-facecam/cas-images.mjs";

type Cas = (typeof CAS)[number];
const SOURCE = { largeur: 3840, hauteur: 2160 };

function outilsRendu(soumises: DemandeRendu[]): OutilsMontage {
  let t = 0;
  const simule = creerServiceRenduSimule(() => (t += 6_000));
  return {
    rendu: () => ({ soumettre: async (d) => (soumises.push(d), simule.soumettre(d)), etat: (id) => simule.etat(id) }),
    recette: RECETTE_COMPOSITION_FACECAM,
    signer: async (lectures, depots) => ({ lectures: Object.fromEntries(Object.entries(lectures).map(([n, c]) => [n, `https://r2.exemple/lire/${c}`])), depots: Object.fromEntries(depots.map((d) => [d.cle, `https://r2.exemple/deposer/${d.cle}`])) }),
    cle: (c, nom) => `facecam/${c.videoId}/${nom}`,
  };
}

interface Montage {
  complets: DemandeRendu[];
  plans: PlanCamera[];
}

/** La chaîne simulée d'un texte inventé, dans les quatre formats, avec la piste du visage dessiné. */
async function monter(texte: Cas["texte"], visage: Cas["visage"], carte: boolean): Promise<Montage> {
  const facecam = creerFacecamSimule();
  const suivre = facecam.suivre;
  const dureeSec = DUREES_SEC[texte];
  const mots = TEXTES[texte].map((m) => ({ mot: m.texte, debutSec: m.debut, finSec: m.fin }));
  const piste = pisteDessinee(VISAGES[visage], dureeSec);
  const soumises: DemandeRendu[] = [];
  const deps: DependancesChaine = {
    facecam: {
      ...facecam,
      // Hors « simulation », pour que la chaîne lise la piste du visage ; tout reste fabriqué, sans réseau.
      mode: "reel" as never,
      suivre: (async (route, id) => {
        if (route === "transcrire") return { statut: "termine", resultat: { transcriptionCle: "simulation/mots", dureeSec, mots } };
        if (route === "visages" && !piste) return { statut: "echec", erreur: { code: "visage-absent", reessayable: false, message: "Aucun visage." } };
        return suivre(route, id);
      }) as typeof facecam.suivre,
    },
    lireJsonGz: async (cle) => (cle.endsWith("visage.json.gz") ? piste : null),
    ...(carte
      ? { monteur: async () => ({ cartes: [{ id: "carte-essai", debutSec: CARTE_HAUTE.debutSec, finSec: CARTE_HAUTE.finSec, disposition: "moitie-haute" as const, modele: "titre" as const, textes: ["Trois étapes"], description: "Trois étapes" }] }) }
      : {}),
    habillage: outilsRendu(soumises),
  };
  const commande = {
    videoId: `images-${texte}`, formatId: "facecam", moteurId: "montage-facecam", ratios: ["9:16", "4:5", "1:1", "16:9"], dureeCibleSec: dureeSec,
    script: { blocs: [], texteComplet: mots.map((m) => m.mot).join(" ") }, distribution: [{ role: "Face caméra", source: "rush" }],
    prises: [{ id: "p1", partie: "version", cle: `images/${texte}.mp4`, mime: "video/mp4", dureeSec, segmentIds: [] }],
    briques: { etalonnage: true, "sous-titres": true, "mention-ia": false }, entrees: {},
    // Le style de sous-titres du format : sans lui, la position donnée par le moteur est ignorée.
    styles: { lut: null, sousTitres: { id: "st-avocat-v1", nom: "Avocat", valeur: STYLE_SOUS_TITRES_AVOCAT } }, reglages: {}, plans: [], prononciations: [],
    sousTitres: { base: "karaoke", intensite: "equilibre" },
  } as unknown as CommandeFabrication;
  let etat: EtatChaine = etatChaineInitial();
  for (let i = 0; i < 80 && !etat.fini && !etat.echec; i++) etat = await avancerChaine(etat, commande, { travailId: "t", versionId: "v" }, deps);
  expect(etat.echec).toBeUndefined();
  return { complets: soumises.filter((d) => (d.parametres as { mode?: string }).mode === "complet"), plans: etat.plans! };
}

/** Le visage dessiné, en pixels de l'image finale, plan par plan, à la taille de plan demandée par le cas. */
function visagesDuCas(cas: Cas, plans: PlanCamera[]) {
  const piste = pisteDessinee(VISAGES[cas.visage], DUREES_SEC[cas.texte]);
  // Visage non suivi : la personne est quand même à l'image, là où le dessin la met.
  const dessin = piste ?? pisteDessinee({ yeux: VISAGES[cas.visage].yeux, hauteur: VISAGES[cas.visage].hauteur }, DUREES_SEC[cas.texte]);
  return plans.map((p) => {
    const v = visageDuPlan(p, SOURCE, dessin);
    const cadre = cas.ratio === "9:16" && p.taille === cas.taille && piste ? p.cadre : fenetreFormat(cas.ratio, cas.taille, v, SOURCE).cadre;
    const fx = (x: number) => (x * SOURCE.largeur - cadre.x) / cadre.largeur;
    const fy = (y: number) => (y * SOURCE.hauteur - cadre.y) / cadre.hauteur;
    const px = visagePx({ ratio: cas.ratio, yeuxLargeur: fx(v.yeuxX), yeuxHauteur: fy(v.yeuxY), visage: [fx(v.boite[0]), fy(v.boite[1]), (v.boite[2] * SOURCE.largeur) / cadre.largeur, (v.boite[3] * SOURCE.hauteur) / cadre.hauteur] });
    return { debutSec: p.debutSec, finSec: p.finSec, ...px };
  });
}

/** Ce que `rendre-images.mts` dessine pour chaque cas : les calques de texte de la demande et le visage placé. */
export async function preparerScenes(cas: readonly Cas[]) {
  const montages = new Map<string, Promise<Montage>>();
  return Promise.all(
    cas.map(async (c) => {
      const cle = `${c.texte} ${c.visage} ${c.carte ?? ""}`;
      if (!montages.has(cle)) montages.set(cle, monter(c.texte, c.visage, !!c.carte));
      const m = await montages.get(cle)!;
      const demande = m.complets.find((d) => (d.parametres as { ratio: string }).ratio === c.ratio);
      expect(demande, `${c.id} : aucune demande ${c.ratio}`).toBeDefined();
      const parametres = demande!.parametres as unknown as { texte: ProprietesTexteComposition; image: ProprietesImageComposition };
      const texte = { ...parametres.texte };
      delete texte.instants;
      const plans: PlanScene[] = parametres.image.plans;
      return {
        id: c.id,
        fond: c.fond,
        ...DIMENSIONS_SCENE[c.ratio],
        fps: FPS,
        texte,
        plans,
        visages: visagesDuCas(c, m.plans),
        // Centre de la ligne (pleine taille) à chaque image comparée : la bande du texte est autour.
        images: c.images.map((image) => ({ image, ligneY: texte.sousTitres ? (sceneAuTemps(texte.sousTitres, image / FPS)?.yPx ?? null) : null })),
      };
    }),
  );
}

const MAINTENANT = "2026-10-02T08:00:00.000Z";

function plan(ordre: number, de: number, a: number, extra: Partial<PlanProduit> = {}): PlanProduit {
  return { ordre, debutSec: de, finSec: a, texte: "texte", segmentId: `s${ordre}`, sourceImage: "double", motsEnValeur: [], cadrage: { pointInteret: { x: 0.5, y: 0.38 }, zoom: 1, valeur: "large" }, transition: "coupe", angle: "trois-quarts", ...extra };
}

/** Mêmes données que l'essai de la brique « composition » (`composition.test.ts`). */
function commandeAvocat(formatId: string): CommandeFabrication {
  const n1 = decorsCatalogue(MAINTENANT).find((d) => d.id === "decor-n1-halo-orange")!;
  return {
    versionContrat: 2, moteurId: `montage-${formatId}`, videoId: "v-images", formatId, versionFormat: 2, profilRenduVersion: 1, dureeCibleSec: 9, ratios: ["9:16", "4:5", "1:1"],
    script: { blocs: [{ id: "b", blocRecette: "preuve", segments: [{ id: "s3", texte: "Un client a économisé 2 500 € comme ça." }] }], texteComplet: "" },
    distribution: [{ role: "Face caméra", source: "double", modeAngles: "un-angle", visagesResolus: { "trois-quarts": { visageId: "vis-1" } } }],
    styles: {
      lut: { id: "lut-avocat-v1", nom: "Clair-obscur", intensite: 70, cible: ["personnage", "illustrations", "rushs", "decor", "accessoire"], origine: "format" },
      sousTitres: { id: "st-avocat-v1", nom: "Avocat", valeur: STYLE_SOUS_TITRES_AVOCAT },
      habillage: { id: "hab-avocat-v1", nom: "Avocat", valeur: HABILLAGE_AVOCAT },
      profilSon: { id: "ps-avocat-v1", nom: "Avocat", valeur: PROFIL_SON_AVOCAT },
      musique: null,
      decor: { id: n1.id, nom: n1.nom, valeur: n1.valeur as never },
    },
    briques: { "sous-titres": true, etalonnage: true, illustrations: true, son: true, habillage: true, "texte-ecran": true, "mention-ia": false },
    entrees: {}, reglages: {}, plans: [], prononciations: [], mentionIA: { active: false } as never, budgetMax: { centimes: 15000, devise: "EUR" },
    accessoires: [{ id: "acc-micro-podcast", nom: "Micro", valeur: ACCESSOIRE_MICRO }],
    profilRealisme: formatAvocat.profilRendu?.realisme, profilRendu: formatAvocat.profilRendu, recetteMontage: RECETTE_MONTAGE_AVOCAT,
    construiteLe: MAINTENANT, sousTitres: { base: "karaoke", intensite: "equilibre" },
    medias: {
      "decor-n1-halo-orange": { cle: "/demo/decors/fond-1-halo-orange.jpg", mime: "image/jpeg" },
      "lut-avocat-v1": { cle: "/luts/axion-buffer-clair-obscur.cube", mime: "application/octet-stream", tailleCube: 65 },
    },
  } as CommandeFabrication;
}

/** La demande « composition » d'un générateur à plans, telle que son moteur la prépare (sans réseau). */
async function demandesComposition(formatId: string, recette: OutilsMontage["recette"]) {
  const plans = [
    plan(1, 0, 3, { texteEcran: { texte: "Amende : l'erreur que tout le monde fait", position: "centre", style: "encadre", positionPct: 60 } }),
    plan(2, 3, 5, { cadrage: { pointInteret: { x: 0.5, y: 0.38 }, zoom: 1.2, valeur: "poitrine" } }),
    plan(3, 5, 9, { texte: "Un client a économisé 2 500 € comme ça.", segmentId: "s3", incrustation: { type: "montant", texte: "+ 2 500 €", sens: "gain" } }),
  ];
  const segments: SegmentSousTitres[] = [{ id: "g1", debutSec: 0.1, finSec: 0.8, mots: [{ mot: "Vous", debutSec: 0.1, finSec: 0.3 }, { mot: "recevez", debutSec: 0.3, finSec: 0.8 }] }];
  const base = { plans, segments, dureeSec: 9, mots: segments[0].mots, audioCle: "images/voix.wav", pistesDouble: { "trois-quarts": "images/double.webm" } };
  const outils = { ...outilsRendu([]), recette };
  const demandes = [];
  for (const ratio of ["9:16", "4:5", "1:1"] as const) demandes.push((await demandeComposition(commandeAvocat(formatId), ratio, base as never, "complet", "images", outils)).demande);
  return demandes;
}

/** Autres générateurs : leurs demandes de rendu, à comparer au caractère près entre l'ancien et le nouveau code. */
export async function preparerDemandesDesAutres(): Promise<Record<string, string>> {
  // Démo face caméra : les mêmes données que `studio-rendu/scripts/demo-demo-facecam.ts`, sans rendu ni FFmpeg.
  const mots = "Je clique ici sur nouveau devis puis je choisis le client et voilà".split(" ").map((t, i) => ({ texte: t, debutMs: 300 + i * 420, finMs: 300 + i * 420 + 360 }));
  const m = miseEnPageDemo("4:5");
  const format = { largeur: m.ecran.largeur, hauteur: m.ecran.hauteur, fps: 25 as const };
  const repli = planDeRepli({ mots, format, facecam: false, dureeMs: 6000 });
  const { plan: planDemo } = validerPlan(repli, { mots, format, facecam: false, dureeMs: 6000 });
  const demo = {
    miseEnPage: m,
    dureeFinMs: DUREE_CARTE_FIN_MS,
    recadrageFacecam: recadrage({ largeur: 1920, hauteur: 1080 }, "entier", m.facecam, { x: 0.5, y: 0.42 }),
    recadrageEcran: recadrage({ largeur: 1920, hauteur: 1080 }, "entier", m.ecran),
    ...pistesEcran(planDemo, [{ type: "zoom", debutMs: 1500, finMs: 3500, x: 70, y: 35, facteur: 1.8 }, { type: "clic", ms: 2500, x: 70, y: 35 }, { type: "legende", debutMs: 400, finMs: 2000, texte: "Nouveau devis" }]),
    plan: planPourCalque(planDemo),
  };
  // Tutoriel d'outil : les mêmes données que `demo-tutoriel-outil.ts`.
  const formatTutoriel = formatDuRatio("4:5");
  const tutoriel = { plan: validerPlan({ ...PLAN_DEMO, format: formatTutoriel }, { format: formatTutoriel, facecam: false }).plan, fin: CARTE_FIN_AXION, finMs: DUREE_FIN_TUTORIEL_MS };
  // Cas concret : le plan du témoin (règles fixes) et la demande de composition de sa recette.
  const casConcret = { mots: motsDuTexte(TEXTES_TEMOIN[0]), plan: await planTemoin(TEXTES_TEMOIN[0], []), demandes: await demandesComposition("cas-concret", RECETTE_COMPOSITION_CAS_CONCRET) };
  return {
    "demo-facecam": JSON.stringify(demo),
    "tutoriel-outil": JSON.stringify(tutoriel),
    avocat: JSON.stringify(await demandesComposition("avocat", RECETTE_COMPOSITION_AVOCAT)),
    "cas-concret": JSON.stringify(casConcret),
  };
}

type Scene = Awaited<ReturnType<typeof preparerScenes>>[number];

let scenes: Scene[] = [];
let demandes: Record<string, string> = {};

beforeAll(async () => {
  scenes = await preparerScenes(CAS);
  demandes = await preparerDemandesDesAutres();
  const sortie = process.env.IMAGES_SORTIE;
  if (sortie) {
    mkdirSync(sortie, { recursive: true });
    writeFileSync(join(sortie, "scenes.json"), JSON.stringify(scenes));
    writeFileSync(join(sortie, "demandes.json"), JSON.stringify(demandes, null, 2));
  }
}, 180_000);

describe("les scènes du jeu d'essai", () => {
  it("chaque cas a une scène finie, au bon format, avec ses sous-titres", () => {
    expect(scenes.map((s) => s.id)).toEqual(CAS.map((c) => c.id));
    for (const s of scenes) {
      const cas = CAS.find((c) => c.id === s.id)!;
      expect(s.texte.ratio, s.id).toBe(cas.ratio);
      expect(s.images.map((i) => i.image)).toEqual(cas.images);
      for (const i of s.images) expect(i.ligneY, `${s.id} ${i.image}`).toBeGreaterThan(0);
      for (const v of s.visages) expect([v.x, v.y, v.largeur, v.hauteur, v.yeuxX, v.yeuxY].every(Number.isFinite), s.id).toBe(true);
    }
  });

  it("en 9:16, la ligne suit la position donnée par le moteur (55 à 72 %), pas la valeur par défaut", () => {
    for (const s of scenes.filter((x) => x.id.endsWith("-9x16"))) {
      for (const i of s.images) {
        expect(i.ligneY! / s.hauteur, `${s.id} ${i.image}`).toBeGreaterThanOrEqual(0.55);
        expect(i.ligneY! / s.hauteur, `${s.id} ${i.image}`).toBeLessThanOrEqual(0.72);
      }
    }
  });

  it("le cas « carte-haute » a bien sa carte à l'écran", () => {
    const s = scenes.find((x) => x.id === "carte-haute")!;
    for (const i of s.images) {
      const t = i.image / 25;
      expect(s.plans.find((p) => t >= p.debutSec && t < p.finSec)?.ecranPartage, String(i.image)).toBeDefined();
    }
  });

  it("un plan plus serré grossit le visage", () => {
    const h = (id: string) => scenes.find((x) => x.id === id)!.visages[0].hauteur;
    expect(h("plan-130")).toBeGreaterThan(h("court-9x16") * 1.1);
  });

  it("les textes longs sont montés en entier", () => {
    const s = scenes.find((x) => x.id === "long-9x16")!;
    expect(s.images.at(-1)!.image).toBeGreaterThan((TEXTES.long.at(-1)!.fin - 10) * 25);
  });

  it("deux calculs donnent la même chose, au caractère près", async () => {
    const deux = CAS.filter((c) => c.id === "court-9x16" || c.id === "carte-haute");
    expect(JSON.stringify(await preparerScenes(deux))).toBe(JSON.stringify(scenes.filter((s) => deux.some((c) => c.id === s.id))));
    expect(await preparerDemandesDesAutres()).toEqual(demandes);
  }, 60_000);

  it("les demandes des autres générateurs sont préparées", () => {
    expect(Object.keys(demandes).sort()).toEqual(["avocat", "cas-concret", "demo-facecam", "tutoriel-outil"]);
    for (const [nom, d] of Object.entries(demandes)) expect(d.length, nom).toBeGreaterThan(200);
  });
});
