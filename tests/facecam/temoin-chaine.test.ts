/**
 * X-37 : l'étape « Les animations » en témoin (une seule plaquette rendue, le choix complet gardé) et les modèles
 * refusés écartés de la vraie vidéo. Tout est simulé. La chaîne n'appelle pas encore cette étape en APERÇU : voir le
 * journal.
 */
import { describe, expect, it, vi } from "vitest";
import { avancerChaine, etatChaineInitial, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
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
