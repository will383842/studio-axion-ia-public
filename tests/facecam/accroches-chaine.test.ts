/** X-02 : les accroches de la chaîne face caméra. Vides, elles ne changent rien. Tout simulé. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { ACCROCHES, etapesOptionnellesPermises, passerAccroches, type Accroche, type ContexteAccroche, type NomAccroche } from "@/moteurs/montage-facecam/accroches";
import { avancerChaine, etatChaineInitial, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { passerCommande, scenarioComplet, scenarioNu, TOURS_MAX, type Scenario } from "./aide-chaine";

vi.mock("@/moteurs/montage-facecam/accroches", async (importOriginal) => {
  const vrai = await importOriginal<typeof import("@/moteurs/montage-facecam/accroches")>();
  return { ...vrai, etapesOptionnellesPermises: vi.fn(vrai.etapesOptionnellesPermises) };
});

const NOMS = Object.keys(ACCROCHES) as NomAccroche[];
const brancher = (nom: NomAccroche, ...liste: Accroche[]) => void (ACCROCHES[nom] = liste);
// A-13 : les accroches posées par le studio sont remises après chaque essai.
const POSEES = { ...ACCROCHES };
afterEach(() => NOMS.forEach((n) => brancher(n, ...POSEES[n])));

const travaux = (sortie: string) =>
  (JSON.parse(sortie).demandes as [string, string, { parametres?: { etape?: string } }][]).filter((d) => d[0] === "facecam").map((d) => `${d[1]}${d[2].parametres?.etape ? `:${d[2].parametres.etape}` : ""}`);

describe("X-02 · sortie de référence", () => {
  it("chaîne seule : mêmes travaux, dans le même ordre ; deux passages donnent la même sortie à l'octet", async () => {
    const a = await passerCommande(scenarioNu);
    expect(a.etat.fini).toBe(true);
    expect(a.etat.sauts).toEqual([]);
    expect(travaux(a.sortie)).toEqual(["transcrire", "visages", "son", "image:passe", "image:cadrage"]);
    expect((await passerCommande(scenarioNu)).sortie).toBe(a.sortie);
  });

  it("chaîne complète : monteur, décor, effet réaliste, habillage, second format et relecture", async () => {
    // X-16 : la réponse d'avant, pour garder la sortie de référence de la chaîne avec décor et effet.
    vi.mocked(etapesOptionnellesPermises).mockReturnValue({ decor: true, effetsRealistes: true, logoRecolore: true });
    const a = await passerCommande(scenarioComplet);
    expect(a.etat.echec).toBeUndefined();
    expect(a.etat.fini).toBe(true);
    expect(a.etat.sauts).toEqual([]);
    expect(a.etat.decor?.statut).toBe("applique");
    expect(a.etat.effetsRealistes?.resultats.map((r) => r.statut)).toEqual(["reussi"]);
    expect(a.etat.habillage?.sortie).toBeDefined();
    expect(a.etat.relecture?.statut).toBe("faite");
    expect((await passerCommande(scenarioComplet)).sortie).toBe(a.sortie);
    vi.mocked(etapesOptionnellesPermises).mockReset();
  });
});

describe("X-02 · passerAccroches", () => {
  const contexte = () => ({ etat: etatChaineInitial() }) as unknown as ContexteAccroche;

  it("les sept emplacements existent, vides sauf le contrôle de fin (A-13)", () => {
    expect(NOMS).toEqual(["apresMiseEnTexte", "apresCoupes", "apresSon", "apresImage", "apresCadrage", "apresHabillage", "avantControle"]);
    for (const n of NOMS) expect(ACCROCHES[n]).toHaveLength(n === "avantControle" ? 1 : 0);
  });

  it("liste vide : « continuer », rien n'est modifié", async () => {
    const x = contexte();
    expect(await passerAccroches("apresSon", x)).toBe("continuer");
    expect(x.etat).toEqual(etatChaineInitial());
  });

  it("dans l'ordre ; « attendre » arrête la suite", async () => {
    const vues: string[] = [];
    const note = (nom: string, rend: "continuer" | "attendre"): Accroche => async () => (vues.push(nom), rend);
    brancher("apresSon", note("a", "continuer"), note("b", "attendre"), note("c", "continuer"));
    expect(await passerAccroches("apresSon", contexte())).toBe("attendre");
    expect(vues).toEqual(["a", "b"]);
  });

  it("une accroche qui échoue laisse remonter l'erreur", async () => {
    brancher("apresCoupes", async () => Promise.reject(new Error("panne d'essai")));
    await expect(passerAccroches("apresCoupes", contexte())).rejects.toThrow("panne d'essai");
    await expect(passerCommande(scenarioNu)).rejects.toThrow("panne d'essai");
  });
});

/**
 * Pour chaque emplacement, lu sur l'état au moment de l'appel : `fait` (vrai à chaque appel) et `pasEncore` (ce que la
 * chaîne fait juste après, vrai au premier passage). Un emplacement déplacé trop tôt ou trop tard rougit.
 */
const CONDITIONS: Record<NomAccroche, { fait: (e: EtatChaine) => boolean; pasEncore: (e: EtatChaine) => boolean }> = {
  apresMiseEnTexte: { fait: (e) => e.travaux.transcrire?.statut === "termine", pasEncore: (e) => !e.coupes },
  apresCoupes: { fait: (e) => !!e.coupes, pasEncore: (e) => !e.monteur && !e.travaux.son },
  apresSon: { fait: (e) => !!e.coupes && e.travaux.son?.statut === "termine", pasEncore: (e) => !e.plans && !e.travaux.passe },
  apresImage: { fait: (e) => !!e.plans && !!e.decor && !!e.effetsRealistes, pasEncore: (e) => !e.travaux.cadrage },
  apresCadrage: { fait: (e) => e.travaux.cadrage?.statut === "termine", pasEncore: (e) => !e.habillage },
  apresHabillage: { fait: (e) => e.mots?.statut === "fait" && !!e.habillage?.sortie, pasEncore: (e) => !e.declinaisons?.habillages?.["1:1"]?.sortie },
  avantControle: { fait: (e) => !!e.habillage?.sortie && !!e.declinaisons?.habillages?.["1:1"]?.sortie, pasEncore: (e) => !e.relecture },
};

/** Le suivi du visage ne finit qu'une fois le son soumis : sans cela, les plans sont posés bien avant la fin du son. */
const visagesAvecLeSon: Scenario = () => {
  const m = scenarioComplet();
  const { facecam } = m.deps;
  const sonSoumis = () => m.demandes.some((d) => (d as string[])[0] === "facecam" && (d as string[])[1] === "son");
  const suivre = (async (route: Parameters<typeof facecam.suivre>[0], id: string) => (route === "visages" && !sonSoumis() ? { statut: "en_file" as const } : facecam.suivre(route, id))) as typeof facecam.suivre;
  return { ...m, deps: { ...m.deps, facecam: { ...facecam, suivre } } };
};

/** Avance jusqu'à la fin (ou `TOURS_MAX`), en gardant l'état à la fin de chaque tour. */
async function tours(scenario: Scenario) {
  const m = scenario();
  const etats: EtatChaine[] = [etatChaineInitial()];
  while (etats.length <= TOURS_MAX && !etats.at(-1)!.fini) etats.push(await avancerChaine(etats.at(-1)!, m.commande, m.ctx, m.deps));
  return { m, etats };
}

describe("X-02 · chaque accroche dans la chaîne", () => {
  for (const nom of NOMS) {
    it(`${nom} : appelée au bon endroit, ni avant ni après`, async () => {
      const faits: boolean[] = [];
      const pasEncore: boolean[] = [];
      brancher(nom, async ({ etat, commande, deps, ctx }) => {
        expect([commande.videoId, typeof deps.facecam.suivre, ctx.travailId]).toEqual(["v-aide", "function", "t-1"]);
        faits.push(CONDITIONS[nom].fait(etat));
        pasEncore.push(CONDITIONS[nom].pasEncore(etat));
        return "continuer";
      });
      const r = await passerCommande(nom === "apresSon" ? visagesAvecLeSon : scenarioComplet);
      expect(r.etat.fini).toBe(true);
      expect([...new Set(faits)], "déjà fait").toEqual([true]);
      expect(pasEncore[0], "pas encore fait au premier passage").toBe(true);
    });

    it(`${nom} : « attendre » rend l'état non fini, et le tour suivant reprend au même point`, async () => {
      const reference = await passerCommande(scenarioComplet);
      let attentes = 2;
      let appels = 0;
      brancher(nom, async () => (appels++, attentes-- > 0 ? "attendre" : "continuer"));
      const { etats } = await tours(scenarioComplet);
      expect(appels).toBeGreaterThanOrEqual(3);
      const dernier = etats.at(-1)!;
      expect(dernier.fini).toBe(true);
      expect(dernier.echec).toBeUndefined();
      expect(dernier.sauts).toEqual([]);
      expect(etats.length - 1).toBeGreaterThanOrEqual(reference.tours);
    });
  }

  it("« attendre » avant la relecture : ni fini, ni image de contrôle demandée", async () => {
    brancher("avantControle", async () => "attendre");
    const { m, etats } = await tours(scenarioComplet);
    expect(etats.at(-1)!.fini).toBeUndefined();
    expect(etats.at(-1)!.relecture).toBeUndefined();
    expect(JSON.stringify(m.demandes)).not.toContain('"etape":"images"');
  });

  it("sans habillage, `apresHabillage` et `avantControle` sont appelées quand même", async () => {
    const appelees: string[] = [];
    for (const n of ["apresHabillage", "avantControle"] as const) brancher(n, async () => (appelees.push(n), "continuer"));
    await passerCommande(scenarioNu);
    expect(appelees).toEqual(["apresHabillage", "avantControle"]);
  });
});

describe("X-02 · commande lancée avant, relue après", () => {
  for (const [nom, scenario] of [["seule", scenarioNu], ["complète", scenarioComplet]] as const) {
    it(`chaîne ${nom} : arrêtée à chaque tour puis reprise, elle finit à l'identique`, async () => {
      const reference = await passerCommande(scenario);
      for (let k = 1; k < reference.tours; k++) {
        const reprise = await passerCommande(scenario, { tours: k, avancer: avancerChaine });
        expect(reprise.sortie, `arrêt après le tour ${k}`).toBe(reference.sortie);
      }
    });
  }
});

describe("X-02 · étapes facultatives", () => {
  it("aucune n'est permise (X-16)", () => {
    expect(etapesOptionnellesPermises()).toEqual({ decor: false, effetsRealistes: false, logoRecolore: false });
  });

  it("décor et effets réalistes refusés : jamais appelés, la vidéo va au bout", async () => {
    vi.mocked(etapesOptionnellesPermises).mockReturnValue({ decor: false, effetsRealistes: false, logoRecolore: true });
    const r = await passerCommande(scenarioComplet);
    vi.mocked(etapesOptionnellesPermises).mockRestore();
    expect(r.etat.fini).toBe(true);
    expect(r.etat.decor).toEqual({ statut: "ignore" });
    expect(r.etat.effetsRealistes?.resultats.map((x) => x.statut)).toEqual(["non-lance"]);
    const appels = (JSON.parse(r.sortie).demandes as [string][]).map((d) => d[0]);
    expect(appels).not.toContain("decor");
    expect(appels).not.toContain("effets");
  });
});
