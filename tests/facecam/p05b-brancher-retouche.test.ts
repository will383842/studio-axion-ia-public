/**
 * P-05b : retouche de la prise branchée sur la démo facecam.
 *
 * (1) `dependancesDemoParDefaut` fournit `ameliorer` : même soumission/attente que la face caméra animée (route `image`,
 *     `imagesParSec` 30, clé de dépôt propre à la démo, appelId reçu), `EnCoursChaineV4` tant que le travail tourne,
 *     `{ priseCle }` s'il réussit, `null` en échec définitif.
 * (2) la chaîne RELANCE `EnCoursChaineV4` (elle attend, elle ne rend pas la prise brute) ; les autres erreurs donnent
 *     `null` (prise brute), jamais un échec.
 * Doubles seulement : 0 €, aucun réseau (fournisseur facecam simulé par le test).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import type { FournisseurFacecam } from "@/fournisseurs/facecam";
import type { DemandeRendu } from "@/fournisseurs/types";
import { planDeRepli, validerPlan } from "@/briques/plan-scenes/validateur";
import { EnCoursChaineV4 } from "@/moteurs/montage-facecam-animee/chaine-v4";
import { avancerChaineDemo, etatDemoInitial, formatPlanDemo, type DependancesDemo, type EtatDemo } from "@/moteurs/montage-demo-facecam/chaine";
import { dependancesDemoParDefaut } from "@/moteurs/montage-demo-facecam/dependances";

/** `dependances.ts` prend `fournisseurFacecam` dans ce module : le double évite tout appel réseau. */
const facecamFactice = vi.hoisted(() => {
  const suivre = vi.fn();
  const soumettre = vi.fn();
  return { suivre, soumettre, fournisseur: { id: "studio-aligneur" as const, mode: "reel" as const, suivre, soumettre } };
});

vi.mock("@/fournisseurs/facecam", async (importOriginal) => {
  const orig = await importOriginal<typeof import("@/fournisseurs/facecam")>();
  return { ...orig, fournisseurFacecam: () => facecamFactice.fournisseur };
});

/**
 * Stockage doublé, déterministe : la démo signe ses adresses R2 via `resoudreFournisseur("stockage")`.
 * Le reste du registre (alignement…) reste réel comme avant.
 */
vi.mock("@/fournisseurs", async (importOriginal) => {
  const orig = await importOriginal<typeof import("@/fournisseurs")>();
  const stockage = {
    urlLectureDuree: async (cle: string) => lire(cle),
    urlDepotDuree: async (cle: string, _secondes: number, mime: string) => `https://r2.exemple/deposer/${cle}?mime=${mime}`,
  };
  return {
    ...orig,
    resoudreFournisseur: ((type: string, valeurEnBase?: string | null) => (type === "stockage" ? stockage : orig.resoudreFournisseur(type as never, valeurEnBase))) as typeof orig.resoudreFournisseur,
  };
});

/** Clé de dépôt propre à la démo pour l'appelId « demo-ameliorer-ver1 » : `cleDemo(c, appelId, "image.mp4")`. */
const CLE_IMAGE = "demo-facecam/v1/demo-ameliorer-ver1/image.mp4";

const PHRASE = "Bonjour je vous montre comment on crée un devis dans Axion en trois clics";
const MOTS: MotHorodate[] = PHRASE.split(/\s+/).map((mot, i) => ({ mot, debutSec: +(i * 0.4).toFixed(3), finSec: +(i * 0.4 + 0.33).toFixed(3) }));
const BRUTE = "rush/face.mp4";
const RETOUCHEE = "rush/face-retouchee.png";
const lire = (cle: string) => `https://r2.exemple/lire/${cle}`;
const ctx = { travailId: "t1", versionId: "ver1" };

/** État prêt à rendre : transcription, synchro et plan déjà là, seuls les rendus restent à soumettre. */
function etatPret(): EtatDemo {
  const mots = MOTS.map((m) => ({ texte: m.mot, debutMs: Math.round(m.debutSec * 1000), finMs: Math.round(m.finSec * 1000) }));
  const contexte = { mots, format: formatPlanDemo(), facecam: false, dureeMs: 10_000 };
  return {
    ...etatDemoInitial(),
    mots: MOTS,
    calage: "transcription",
    dureeSec: 10,
    synchro: { mode: "aucune", decalageSec: 0 },
    plan: validerPlan(planDeRepli(contexte), contexte).plan,
    sourcePlan: "repli",
  };
}

/** `option` absente : champ `ameliorerPrise` absent des entrées de la démo (défaut). */
function commande(option?: boolean): CommandeFabrication {
  return {
    videoId: "v1",
    formatId: "demo-facecam",
    ratios: [],
    briques: { "sous-titres": true },
    distribution: [],
    dureeCibleSec: 60,
    script: { blocs: [], texteComplet: "" },
    entrees: { demoFacecam: { facecam: { cle: BRUTE, largeur: 1920, hauteur: 1080, dureeSec: 10 }, ...(option === undefined ? {} : { ameliorerPrise: option }) } },
  } as unknown as CommandeFabrication;
}

type Ameliorer = (d: { priseCle: string; appelId: string }) => Promise<{ priseCle: string } | null>;

/** Dépendances factices : le rendu CAPTE ses entrées, `ameliorer` compte ses appels (et fait ce que le test demande). */
function capteurs(ameliorer?: Ameliorer) {
  const rendus: DemandeRendu[] = [];
  const ameliorations: { priseCle: string; appelId: string }[] = [];
  const d: DependancesDemo = {
    facecam: {
      async soumettre() {
        throw new Error("jamais appelé : l'état est déjà prêt à rendre");
      },
      async suivre() {
        throw new Error("jamais appelé : l'état est déjà prêt à rendre");
      },
    } as unknown as FournisseurFacecam,
    rendu: {
      async soumettre(demande) {
        rendus.push(demande);
        return { idRendu: demande.idRendu };
      },
      async etat(id) {
        return { statut: "termine", sortieCle: `rendus/${id}.mp4` };
      },
    },
    urlLecture: async (cle) => lire(cle),
    urlDepot: async (cle) => `https://r2.exemple/deposer/${cle}`,
    ...(ameliorer
      ? {
          ameliorer: async (x: { priseCle: string; appelId: string }) => {
            ameliorations.push(x);
            return ameliorer(x);
          },
        }
      : {}),
  };
  return { d, rendus, ameliorations };
}

describe("P-05b démo : la chaîne attend une retouche en cours", () => {
  it("EnCoursChaineV4 est RELANCÉE : aucun rendu, la prise brute n'est pas rendue", async () => {
    const { d, rendus, ameliorations } = capteurs(async () => {
      throw new EnCoursChaineV4("La retouche de la prise");
    });
    const err = await avancerChaineDemo(etatPret(), commande(true), ctx, d).catch((e) => e);
    expect(err).toBeInstanceOf(EnCoursChaineV4);
    expect((err as EnCoursChaineV4).quoi).toBe("La retouche de la prise");
    expect(rendus).toHaveLength(0);
    expect(ameliorations).toHaveLength(1);
  });

  it("reprise après l'attente : la retouche est redemandée (aucun état intermédiaire écrit), puis rendue", async () => {
    let n = 0;
    const { d, rendus, ameliorations } = capteurs(async () => {
      n++;
      if (n === 1) throw new EnCoursChaineV4("La retouche de la prise");
      return { priseCle: RETOUCHEE };
    });
    const precedent = etatPret();
    const err = await avancerChaineDemo(precedent, commande(true), ctx, d).catch((e) => e);
    expect(err).toBeInstanceOf(EnCoursChaineV4);
    expect(precedent).not.toHaveProperty("amelioration"); // rien n'est gravé pendant l'attente
    const apres = await avancerChaineDemo(precedent, commande(true), ctx, d);
    expect(apres.amelioration).toEqual({ priseCle: RETOUCHEE });
    expect(ameliorations).toHaveLength(2);
    // La reprise reprend le MÊME travail conteneur : l'appelId (donc l'idTravail) ne varie pas d'un tour à l'autre.
    expect(ameliorations.map((a) => a.appelId)).toEqual(["demo-ameliorer-ver1", "demo-ameliorer-ver1"]);
    await avancerChaineDemo(apres, commande(true), ctx, d);
    expect(rendus[0].entrees.facecam).toBe(lire(RETOUCHEE));
  });
});

describe("P-05b démo : succès, échec définitif, option absente", () => {
  it("succès : la clé retouchée est gardée puis rendue", async () => {
    const { d, rendus, ameliorations } = capteurs(async () => ({ priseCle: RETOUCHEE }));
    const apresRetouche = await avancerChaineDemo(etatPret(), commande(true), ctx, d);
    expect(ameliorations).toEqual([{ priseCle: BRUTE, appelId: "demo-ameliorer-ver1" }]);
    expect(apresRetouche.amelioration).toEqual({ priseCle: RETOUCHEE });
    expect(rendus).toHaveLength(0); // un pas = une étape extérieure : la retouche d'abord
    await avancerChaineDemo(apresRetouche, commande(true), ctx, d);
    expect(rendus).toHaveLength(1);
    expect(rendus[0].entrees.facecam).toBe(lire(RETOUCHEE));
  });

  it("échec définitif (`null`) : la prise BRUTE est rendue, aucun échec", async () => {
    const { d, rendus, ameliorations } = capteurs(async () => null);
    const apresRetouche = await avancerChaineDemo(etatPret(), commande(true), ctx, d);
    expect(apresRetouche.amelioration).toBeNull();
    const etat = await avancerChaineDemo(apresRetouche, commande(true), ctx, d);
    expect(etat.echec).toBeUndefined();
    expect(rendus).toHaveLength(1);
    expect(rendus[0].entrees.facecam).toBe(lire(BRUTE));
    expect(ameliorations).toHaveLength(1);
  });

  it("une autre erreur reste une retouche ratée : prise BRUTE, `null`, aucun échec", async () => {
    const { d, rendus } = capteurs(async () => {
      throw new Error("conteneur /image indisponible");
    });
    const apresRetouche = await avancerChaineDemo(etatPret(), commande(true), ctx, d);
    expect(apresRetouche.amelioration).toBeNull();
    await avancerChaineDemo(apresRetouche, commande(true), ctx, d);
    expect(rendus[0].entrees.facecam).toBe(lire(BRUTE));
  });

  it("option absente : `ameliorer` n'est jamais appelée", async () => {
    const { d, rendus, ameliorations } = capteurs(async () => ({ priseCle: RETOUCHEE }));
    const etat = await avancerChaineDemo(etatPret(), commande(), ctx, d);
    expect(ameliorations).toHaveLength(0);
    expect(rendus[0].entrees.facecam).toBe(lire(BRUTE));
    expect(etat).not.toHaveProperty("amelioration");
  });
});

describe("P-05b dépendances réelles : `ameliorer` fourni par dependancesDemoParDefaut", () => {
  const env = { STUDIO_ALIGNEUR_URL: "https://aligneur.exemple", STUDIO_RENDU_URL: "https://rendu.exemple" };
  const c = { videoId: "v1", entrees: { facecamAligneurReel: true } } as unknown as CommandeFabrication;

  beforeEach(() => {
    facecamFactice.suivre.mockReset();
    facecamFactice.soumettre.mockReset();
  });

  it("travail terminé : rend la clé retouchée, suit la route `image` avec l'appelId reçu", async () => {
    facecamFactice.suivre.mockResolvedValueOnce({ statut: "termine", resultat: { fichierCle: RETOUCHEE } });
    const d = dependancesDemoParDefaut(c, env, "t1");
    expect(d).not.toBeNull();
    expect(typeof d!.ameliorer).toBe("function");
    expect(await d!.ameliorer!({ priseCle: BRUTE, appelId: "demo-ameliorer-ver1" })).toEqual({ priseCle: RETOUCHEE });
    expect(facecamFactice.suivre).toHaveBeenCalledWith("image", "demo-ameliorer-ver1");
    expect(facecamFactice.soumettre).not.toHaveBeenCalled();
  });

  it("travail inconnu : resoumet à la route `image` avec le corps attendu, puis attend", async () => {
    facecamFactice.suivre.mockResolvedValueOnce({ statut: "echec", erreur: { code: "fichier-inaccessible", reessayable: true, message: "", travailInconnu: true } });
    facecamFactice.soumettre.mockResolvedValueOnce({ statut: "en_cours", progression: 0 });
    const d = dependancesDemoParDefaut(c, env, "t1")!;
    const r = await d.ameliorer!({ priseCle: BRUTE, appelId: "demo-ameliorer-ver1" }).catch((e) => e);
    expect(r).toBeInstanceOf(EnCoursChaineV4);
    expect((r as EnCoursChaineV4).quoi).toBe("La retouche de la prise");
    // Premier appel en production : le travail n'existe pas encore → le conteneur répond 404, on soumet.
    expect(facecamFactice.suivre).toHaveBeenCalledWith("image", "demo-ameliorer-ver1");
    expect(facecamFactice.soumettre).toHaveBeenCalledTimes(1);
    const [route, demande] = facecamFactice.soumettre.mock.calls[0] as unknown as [string, unknown];
    expect(route).toBe("image");
    // Mot pour mot : source signée de la prise brute, dépôt propre à la démo (mime vidéo), 30 im/s, même clé des deux côtés.
    expect(demande).toEqual({
      idTravail: "demo-ameliorer-ver1",
      source: lire(BRUTE),
      depots: { image: `https://r2.exemple/deposer/${CLE_IMAGE}?mime=video/mp4` },
      imagesParSec: 30,
      parametres: { cles: { image: CLE_IMAGE } },
    });
  });

  it("travail inconnu puis soumission terminée : rend la clé retouchée", async () => {
    facecamFactice.suivre.mockResolvedValueOnce({ statut: "echec", erreur: { code: "fichier-inaccessible", reessayable: true, message: "", travailInconnu: true } });
    facecamFactice.soumettre.mockResolvedValueOnce({ statut: "termine", resultat: { fichierCle: RETOUCHEE } });
    const d = dependancesDemoParDefaut(c, env, "t1")!;
    expect(await d.ameliorer!({ priseCle: BRUTE, appelId: "demo-ameliorer-ver1" })).toEqual({ priseCle: RETOUCHEE });
  });

  it("injoignable : attend avec la nature `injoignable` (jamais la prise brute)", async () => {
    facecamFactice.suivre.mockResolvedValueOnce({ statut: "echec", erreur: { code: "indisponible", reessayable: true, message: "", injoignable: true } });
    const d = dependancesDemoParDefaut(c, env, "t1")!;
    const r = await d.ameliorer!({ priseCle: BRUTE, appelId: "a" }).catch((e) => e);
    expect(r).toBeInstanceOf(EnCoursChaineV4);
    expect((r as EnCoursChaineV4).quoi).toBe("La retouche de la prise");
    expect((r as EnCoursChaineV4).nature).toBe("injoignable");
    expect(facecamFactice.soumettre).not.toHaveBeenCalled();
  });

  it("travail inconnu puis soumission injoignable : attend avec la nature `injoignable`", async () => {
    facecamFactice.suivre.mockResolvedValueOnce({ statut: "echec", erreur: { code: "fichier-inaccessible", reessayable: true, message: "", travailInconnu: true } });
    facecamFactice.soumettre.mockResolvedValueOnce({ statut: "echec", erreur: { code: "indisponible", reessayable: true, message: "", injoignable: true } });
    const d = dependancesDemoParDefaut(c, env, "t1")!;
    const r = await d.ameliorer!({ priseCle: BRUTE, appelId: "demo-ameliorer-ver1" }).catch((e) => e);
    expect(r).toBeInstanceOf(EnCoursChaineV4);
    expect((r as EnCoursChaineV4).nature).toBe("injoignable");
  });

  it("en file ou en cours : lève EnCoursChaineV4 (la chaîne attend)", async () => {
    for (const statut of ["en_file", "en_cours"] as const) {
      facecamFactice.suivre.mockReset();
      facecamFactice.suivre.mockResolvedValueOnce({ statut });
      const d = dependancesDemoParDefaut(c, env, "t1")!;
      const r = await d.ameliorer!({ priseCle: BRUTE, appelId: "a" }).catch((e) => e);
      expect(r).toBeInstanceOf(EnCoursChaineV4);
      expect((r as EnCoursChaineV4).quoi).toBe("La retouche de la prise");
    }
  });

  it("échec définitif : rend `null` (prise brute)", async () => {
    facecamFactice.suivre.mockResolvedValueOnce({ statut: "echec", erreur: { code: "refuse", reessayable: false, message: "m" } });
    const d = dependancesDemoParDefaut(c, env, "t1")!;
    expect(await d.ameliorer!({ priseCle: BRUTE, appelId: "a" })).toBeNull();
  });
});
