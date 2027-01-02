/**
 * X-37 : l'étape « Les animations » en témoin (une seule plaquette rendue, le choix complet gardé) et les modèles
 * refusés écartés de la vraie vidéo ; puis le témoin de bout en bout dans la chaîne. Tout est simulé.
 */
import { describe, expect, it, vi } from "vitest";
import { avancerChaine, etatChaineInitial, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { etatPourRetouche, partiesARefaire, repriseDeLaChaine, signatureMontage } from "@/moteurs/montage-facecam/retouche";
import { TOURS_MAX } from "./aide-chaine";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";
import { jusquAuBout, scenarioAnime, type Options } from "./animation-chaine.test";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

type Plan = { plaquettes?: unknown[] };
const rendues = (s: ReturnType<typeof scenarioAnime>) => s.rendus.filter((r) => r.operation === "facecam-animation").map((r) => (r.parametres as { plan: Plan }).plan);
const modeles = (e: EtatChaine) => e.animation!.bloc!.plaquettes.map((p) => p.modele);

async function fini(o: Options = {}) {
  const s = scenarioAnime(o);
  const etat = await jusquAuBout(s);
  return { s, etat };
}

describe("X-37 · en témoin", () => {
  it("une seule plaquette est demandée au rendu ; le choix complet reste dans l'état, payé une fois", async () => {
    // Le scénario court n'en pose qu'une : une seconde, prise dans la réserve, est ajoutée au choix écrit.
    const s = scenarioAnime({ entrees: { facecamTemoin: { modelesEcartes: [] } } });
    let depart = etatChaineInitial();
    for (let i = 0; i < TOURS_MAX && !depart.animation?.bloc; i++) depart = await avancerChaine(depart, s.commande, s.ctx, s.deps);
    const appels = s.compteur.claude;
    const { bloc, reserve } = depart.animation!;
    bloc!.plaquettes.push(reserve!.find((p) => p.motDebut > bloc!.plaquettes[0].motFin)!);
    const choix = structuredClone(bloc!);
    const etat = await jusquAuBout(s, JSON.parse(JSON.stringify(depart)) as EtatChaine);
    expect(etat.animation?.statut).toBe("fait");
    expect(etat.animation!.posees).toHaveLength(1);
    expect(etat.animation!.bloc).toEqual(choix);
    expect(s.compteur.claude).toBe(appels);
    expect(rendues(s)).toHaveLength(1);
    expect(JSON.stringify(rendues(s)[0])).not.toContain(choix.plaquettes[1].modele);
  });

  it("« Autre style » : le modèle écarté n'est pas celui du témoin ; plus rien à montrer : sans animation", async () => {
    const entier = await fini();
    const ecarte = entier.etat.animation!.posees![0].id;
    const { etat } = await fini({ entrees: { facecamTemoin: { modelesEcartes: [ecarte] } } });
    expect(etat.animation!.posees![0].id).not.toBe(ecarte);
    const tous = [...entier.etat.animation!.bloc!.plaquettes, ...(entier.etat.animation!.reserve ?? [])].map((p) => p.modele);
    const aucun = await fini({ entrees: { facecamTemoin: { modelesEcartes: tous } } });
    expect(aucun.etat.animation?.statut).toBe("sans");
    expect(rendues(aucun.s)).toHaveLength(0);
  });
});

describe("X-37 · la vraie vidéo, un modèle refusé", () => {
  it("il est absent partout, sans nouvel appel à Claude", async () => {
    const entier = await fini();
    const ecarte = modeles(entier.etat)[0];
    const { s, etat } = await fini({ entrees: { facecamAnimationEcartes: [ecarte] } });
    expect(modeles(etat)).not.toContain(ecarte);
    expect((etat.animation!.reserve ?? []).filter((p) => etat.animation!.bloc!.plaquettes.some((q) => q.modele === p.modele && q.motDebut === p.motDebut))).toEqual([]);
    expect(s.compteur.claude).toBe(entier.s.compteur.claude);
    expect(etat.animation!.posees!.length).toBe(etat.animation!.bloc!.plaquettes.length);
  });

  it("liste absente, vide ou illisible : exactement comme avant", async () => {
    const entier = await fini();
    for (const facecamAnimationEcartes of [[], "x", [3]]) {
      const { s, etat } = await fini({ entrees: { facecamAnimationEcartes } });
      expect(etat.animation!.bloc).toEqual(entier.etat.animation!.bloc);
      expect(rendues(s)).toEqual(rendues(entier.s));
    }
  });
});

/** Les paramètres de ce que la chaîne a demandé au serveur de montage. */
const soumis = (s: ReturnType<typeof scenarioAnime>) => (JSON.parse(JSON.stringify(s.demandes)) as unknown[]).flatMap(function lire(x): Record<string, unknown>[] {
  if (!x || typeof x !== "object") return [];
  const p = (x as { parametres?: Record<string, unknown> }).parametres;
  return p ? [p] : Object.values(x).flatMap(lire);
});

describe("X-37 · le témoin de bout en bout", () => {
  const T = { facecamQualite: "apercu", facecamTemoin: { modelesEcartes: [] as string[] } };
  const cadrages = (s: ReturnType<typeof scenarioAnime>) => soumis(s).filter((p) => p.etape === "cadrage").map((p) => p.plans as { debutSec: number; finSec: number; priseDebutSec: number; priseFinSec: number }[]);

  it("une animation rendue, sur quelques secondes ; son et image ne portent que sur ce passage", async () => {
    const { s, etat } = await fini({ entrees: T });
    expect(etat.echec).toBeUndefined();
    expect(etat.fini).toBe(true);
    expect(etat.animation?.statut).toBe("fait");
    expect(etat.animation!.posees).toHaveLength(1);
    expect(rendues(s)).toHaveLength(1);
    const plans = cadrages(s).at(-1)!;
    expect(cadrages(s)).toHaveLength(1);
    const duree = plans.at(-1)!.finSec;
    expect(plans[0].debutSec).toBe(0);
    expect(duree).toBeLessThanOrEqual(12);
    expect(duree).toBeLessThan(etat.coupes!.dureeSortieSec);
    expect(etat.temoin!.decalageSec).toBeGreaterThanOrEqual(0);
    // Le son montre les mêmes instants de la prise que l'image.
    const son = soumis(s).filter((p) => Array.isArray(p.gardes)).at(-1)!.gardes as { debutSec: number; finSec: number }[];
    expect(son.reduce((t, g) => t + g.finSec - g.debutSec, 0)).toBeCloseTo(duree, 2);
    expect(son[0].debutSec).toBeCloseTo(plans[0].priseDebutSec, 2);
    // L'animation et les sous-titres sont sur le temps du témoin.
    const pose = etat.animation!.posees![0];
    expect(pose.debut).toBeGreaterThanOrEqual(0);
    expect(pose.fin).toBeLessThanOrEqual(duree);
    const segments = etat.habillage!.base.segments as { debutSec: number; finSec: number }[];
    expect(segments.length).toBeGreaterThan(0);
    for (const x of segments) expect(x.finSec).toBeLessThanOrEqual(duree + 0.01);
    expect(etat.sauts.map((x) => x.brique)).not.toContain("Les animations");
  });

  it("l'animation rate : le témoin échoue, jamais une vidéo sans elle", async () => {
    const { etat } = await fini({ entrees: T, panne: true });
    expect(etat.echec?.message).toBe("L'animation témoin n'a pas pu se faire.");
  });

  it("rien à montrer (niveau « Aucune ») : échec, aucun rendu", async () => {
    const { s, etat } = await fini({ entrees: T, niveau: "aucun" });
    expect(etat.echec?.message).toBe("L'animation témoin n'a pas pu se faire.");
    expect(rendues(s)).toHaveLength(0);
  });

  it("sans la marque du témoin : aucun champ de témoin, un aperçu sort toujours sans animation", async () => {
    const { s, etat } = await fini({ entrees: { facecamQualite: "apercu" } });
    expect(etat.temoin).toBeUndefined();
    expect(rendues(s)).toHaveLength(0);
    expect(etat.sauts.map((x) => x.brique)).toContain("Les animations");
  });

  it("depuis une version animée : la sortie entière n'est pas reprise, le choix l'est, sans Claude", async () => {
    const entier = await fini();
    const reprise = repriseDeLaChaine(entier.etat, signatureMontage(entier.s.commande.entrees, entier.s.commande.styles.styleVerrouille), 20);
    const s = scenarioAnime({ entrees: T });
    const depart = etatPourRetouche(reprise, s.commande, new Set(), []);
    expect(depart.animation).toMatchObject({ statut: "a-rendre", bloc: entier.etat.animation!.bloc });
    expect(depart.animation!.sortie).toBeUndefined();
    // En simulation, les mots ne sont pas relus du stockage : ceux de la transcription sont rendus à l'état.
    depart.travaux.transcrire = entier.etat.travaux.transcrire;
    const etat = await jusquAuBout(s, JSON.parse(JSON.stringify(depart)) as EtatChaine);
    expect(etat.echec).toBeUndefined();
    expect(etat.animation!.posees).toHaveLength(1);
    expect(s.compteur.claude).toBe(0);
  });

  it("le choix montré sert à la vraie vidéo quand la version n'en avait pas", () => {
    const s = scenarioAnime();
    const reprise = repriseDeLaChaine(etatChaineInitial(), signatureMontage(s.commande.entrees), 20);
    const choix = { bloc: { version: 1, moteur: "plaquettes-v4", niveau: "dynamique", numeroStyle: 1, plaquettes: [] } };
    expect(etatPourRetouche(reprise, { entrees: { ...s.commande.entrees } }, new Set(), []).animation?.bloc).toBeUndefined();
    expect(etatPourRetouche(reprise, { entrees: { ...s.commande.entrees, facecamChoixTemoin: choix } }, new Set(), []).animation?.bloc).toEqual(choix.bloc);
  });

  it("un modèle refusé refait l'animation ; liste vide : empreinte d'avant", () => {
    const base = { facecamAnimation: { etape: 1 } };
    const avant = signatureMontage(base);
    expect(signatureMontage({ ...base, facecamAnimationEcartes: [] })).toEqual(avant);
    expect(partiesARefaire(avant, signatureMontage({ ...base, facecamAnimationEcartes: ["a"] })).has("animation")).toBe(true);
  });
});
