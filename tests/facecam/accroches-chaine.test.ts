/** X-02 : les accroches de la chaîne face caméra. Vides, elles ne changent rien. Tout simulé. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACCROCHES, elementsAvecRectangle, etapesOptionnellesPermises, passerAccroches, type Accroche, type ContexteAccroche, type NomAccroche } from "@/moteurs/montage-facecam/accroches";
import { imagesPermises } from "@/briques/regardeur/porte-visage";
import { avancerChaine, etatChaineInitial, livraisonChaine, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { preparerRecalcul } from "@/moteurs/montage-facecam/recalcul-coupes";
import { passerCommande, scenarioComplet, scenarioNu, TOURS_MAX, type Scenario } from "./aide-chaine";

vi.mock("@/moteurs/montage-facecam/accroches", async (importOriginal) => {
  const vrai = await importOriginal<typeof import("@/moteurs/montage-facecam/accroches")>();
  return { ...vrai, etapesOptionnellesPermises: vi.fn(vrai.etapesOptionnellesPermises) };
});

const NOMS = Object.keys(ACCROCHES) as NomAccroche[];
const brancher = (nom: NomAccroche, ...liste: Accroche[]) => void (ACCROCHES[nom] = liste);
/** X-01b : ce qui est branché à la livraison (« visage caché », puis le contrôle de fin d'A-13, avant la relecture). */
const LIVREES = { ...ACCROCHES };
const vider = () => NOMS.forEach((n) => brancher(n));
beforeEach(vider);
afterEach(() => NOMS.forEach((n) => (ACCROCHES[n] = LIVREES[n])));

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

  it("les sept emplacements existent ; posées : la place sur le disque (X-27b), le recalcul des coupes (A-11c), l'arrêt clair et la coupe trop courte (B-06), la relecture des reprises (B-12), l'avis sur la prise (C-13), le contrôle du 9:16 (C-14) et « avantControle » (X-01b, A-13)", () => {
    expect(NOMS).toEqual(["apresMiseEnTexte", "apresCoupes", "apresSon", "apresImage", "apresCadrage", "apresHabillage", "avantControle"]);
    for (const n of NOMS) expect(LIVREES[n]).toHaveLength(n === "apresMiseEnTexte" ? 3 : n === "avantControle" || n === "apresCoupes" ? 4 : n === "apresHabillage" || n === "apresSon" ? 1 : 0);
    expect(LIVREES.apresMiseEnTexte).toContain(preparerRecalcul);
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

/* ------------------------------------------------------------------ */
/* X-01b · marque « masquée » et contrôle « visage caché »             */
/* ------------------------------------------------------------------ */

/** La chaîne telle que livrée, avec la réponse du studio-aligneur aux images de contrôle (marquée ou non). */
async function relues(marque: boolean) {
  const m = scenarioComplet();
  const { facecam } = m.deps;
  const recues: { legende: string; masquee?: boolean }[] = [];
  const deps = {
    ...m.deps,
    facecam: {
      ...facecam,
      suivre: (async (route, id) => {
        const r = await facecam.suivre(route, id);
        const images = (r as { resultat?: { images?: object[] } }).resultat?.images;
        if (!marque || !images) return r;
        return { ...r, resultat: { images: images.map((i) => ({ ...i, masquee: true })) } };
      }) as typeof facecam.suivre,
    },
    relire: async (e: { images: { legende: string; masquee?: boolean }[] }) => (recues.push(...e.images), { defauts: [] }),
  };
  await passerCommande(() => ({ ...m, deps }));
  return { recues, demandes: JSON.stringify(m.demandes) };
}

describe("X-01b · la marque « masquée »", () => {
  it("la chaîne demande le masquage avec les images de contrôle", async () => {
    expect((await relues(true)).demandes).toContain('"masquerVisages":true');
  });

  it("marque rendue par l'aligneur : transmise, l'image passe la porte", async () => {
    const { recues } = await relues(true);
    expect(recues.length).toBeGreaterThan(0);
    expect(recues.every((i) => i.masquee === true)).toBe(true);
    expect(imagesPermises(recues, "masquees").images.length).toBeGreaterThan(0);
  });

  it("marque absente (ancien aligneur) : jamais posée, l'image est refusée", async () => {
    const { recues } = await relues(false);
    expect(recues.length).toBeGreaterThan(0);
    expect(recues.some((i) => "masquee" in i)).toBe(false);
    expect(imagesPermises(recues, "masquees").images).toEqual([]);
  });
});

type Position = "haut" | "centre" | "plein";
const PISTE = {
  version: 1,
  largeurSource: 3840,
  hauteurSource: 2160,
  imagesParSec: 25,
  mains: [],
  echantillons: Array.from({ length: 121 }, (_, i) => ({ t: i / 2, yeuxX: 0.5, yeuxY: 0.4, boite: [0.45, 0.3, 0.1, 0.3], bouche: 0, confiance: 1 })),
};

function etatAvecScene(position: Position, autres: { supplements?: object; miseEnPage?: object; multicamera?: boolean; abandonne?: boolean } = {}): EtatChaine {
  return {
    ...etatChaineInitial(),
    travaux: { visages: { id: "v", statut: "termine", essais: 0, resultat: { pisteVisageCle: "piste.json.gz" } } },
    plans: [{ debutSec: 0, finSec: 20, priseDebutSec: 0, priseFinSec: 20, taille: 100, cadre: { x: 1312, y: 0, largeur: 1216, hauteur: 2160 }, ouverture: "debut", yeuxHauteur: 0.4 }],
    habillage: {
      cartes: [],
      ...(autres.abandonne ? { abandonne: true } : {}),
      base: {
        plans: [],
        segments: [],
        dureeSec: 20,
        supplements: { planScenes: { scenes: [{ id: "s1", debutMs: 2000, finMs: 4000, position }] }, ...autres.supplements },
        ...(autres.miseEnPage ? { supplementsMiseEnPage: autres.miseEnPage } : {}),
      },
    },
    ...(autres.multicamera ? { multicamera: { statut: "fait", piste: {} } } : {}),
  } as unknown as EtatChaine;
}

async function controler(etat: EtatChaine, lireJsonGz: ((cle: string) => Promise<unknown>) | undefined = async () => PISTE) {
  const [accroche] = LIVREES.avantControle;
  expect(await accroche({ etat, deps: { lireJsonGz } } as unknown as ContexteAccroche)).toBe("continuer");
  return etat.visageCache;
}

const alertesVisage = (etat: EtatChaine) => livraisonChaine(etat).alertes.filter((a) => a.message === "Un élément cache votre visage.");

describe("X-01b · elementsAvecRectangle", () => {
  it("scène du plan : temps en secondes, rectangle en pixels de l'image finie", () => {
    expect(elementsAvecRectangle(etatAvecScene("centre"))).toEqual([{ elementId: "s1", debutSec: 2, finSec: 4, rectangle: { x: 54, y: expect.closeTo(537.6), largeur: expect.closeTo(972), hauteur: expect.closeTo(844.8) } }]);
  });

  const pendant = { debutSec: 2, finSec: 4, carteCle: "c" };
  it.each([
    ["scène plein écran", etatAvecScene("plein")],
    ["pendant une carte plein écran", etatAvecScene("centre", { supplements: { cartesPleinEcran: [pendant] } })],
    ["pendant un écran partagé", etatAvecScene("centre", { supplements: { ecransPartages: [pendant] } })],
    ["pendant une mise en page", etatAvecScene("centre", { miseEnPage: { misesEnPage: [pendant] } })],
    ["multicaméra", etatAvecScene("centre", { multicamera: true })],
    ["habillage abandonné", etatAvecScene("centre", { abandonne: true })],
    ["habillage absent", etatChaineInitial()],
  ])("%s : aucun élément", (_nom, etat) => {
    expect(elementsAvecRectangle(etat)).toEqual([]);
  });
});

describe("X-01b · visage caché", () => {
  it("scène « centre » sur le visage : une seule alerte après deux passages, version « complete »", async () => {
    const etat = etatAvecScene("centre");
    await controler(etat);
    expect(await controler(etat)).toEqual([{ elementId: "s1" }]);
    expect(alertesVisage(etat)).toEqual([{ code: "defaut-visuel", gravite: "attention", message: "Un élément cache votre visage." }]);
    expect(livraisonChaine(etat).version).toBe("complete");
  });

  it("scène « haut », au-dessus du visage : aucune alerte", async () => {
    const etat = etatAvecScene("haut");
    expect(await controler(etat)).toEqual([]);
    expect(alertesVisage(etat)).toEqual([]);
  });

  it("aucun élément : liste vide, la piste n'est pas lue", async () => {
    const lire = vi.fn(async () => PISTE);
    expect(await controler(etatAvecScene("plein"), lire)).toEqual([]);
    expect(lire).not.toHaveBeenCalled();
  });

  it.each([
    ["absente", undefined],
    ["illisible", async () => Promise.reject(new Error("panne d'essai"))],
    ["sans dimensions", async () => ({ ...PISTE, largeurSource: undefined })],
    ["abîmée", async () => ({ largeurSource: 3840, hauteurSource: 2160 })],
    ["sans visage trouvé", async () => ({ ...PISTE, echantillons: [] })],
  ])("piste %s : aucune alerte, et l'ancienne liste est remplacée", async (_nom, lire) => {
    const etat = { ...etatAvecScene("centre"), visageCache: [{ elementId: "ancien" }] };
    const [accroche] = LIVREES.avantControle;
    await accroche({ etat, deps: { lireJsonGz: lire } } as unknown as ContexteAccroche);
    expect(etat.visageCache).toEqual([]);
    expect(alertesVisage(etat)).toEqual([]);
  });

  /** La chaîne complète : la scène est posée après l'habillage, puis l'accroche livrée juge avant la relecture. */
  const avecScene = () => {
    brancher("apresHabillage", async ({ etat }) => {
      const base = etat.habillage!.base;
      base.supplements = { ...base.supplements, planScenes: etatAvecScene("centre").habillage!.base.supplements!.planScenes };
      etat.travaux.visages!.resultat = { ...etat.travaux.visages!.resultat, pisteVisageCle: "piste.json.gz" };
      return "continuer";
    });
    ACCROCHES.avantControle = LIVREES.avantControle;
    return () => {
      const m = scenarioComplet();
      return { ...m, deps: { ...m.deps, lireJsonGz: async (cle: string) => (cle === "piste.json.gz" ? PISTE : null) } };
    };
  };

  it("dans la chaîne : une alerte, jamais un blocage ; arrêtée à chaque tour puis reprise, elle finit à l'identique", async () => {
    const scenario = avecScene();
    const reference = await passerCommande(scenario);
    expect(reference.etat.fini).toBe(true);
    expect(reference.etat.visageCache).toEqual([{ elementId: "s1" }]);
    expect(alertesVisage(reference.etat)).toHaveLength(1);
    expect(livraisonChaine(reference.etat).version).toBe("complete");
    for (let k = 1; k < reference.tours; k++) {
      expect((await passerCommande(scenario, { tours: k, avancer: avancerChaine })).sortie, `arrêt après le tour ${k}`).toBe(reference.sortie);
    }
  });
});
