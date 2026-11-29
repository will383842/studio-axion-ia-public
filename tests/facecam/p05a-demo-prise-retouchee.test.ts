/**
 * P-05a : option ÉTEINTE d'amélioration de la prise pour la démo face caméra.
 * `entrees.demoFacecam.ameliorerPrise === true` ET `deps.ameliorer` fourni → la chaîne demande UNE fois la clé de la
 * prise retouchée (faite ailleurs), la garde dans l'état pour la reprise, puis la passe au rendu à la place de la clé
 * brute. `null` ou une erreur → prise BRUTE, jamais d'échec. Option absente/fausse ou méthode absente → rendu
 * strictement identique à aujourd'hui. Doubles seulement : 0 €, aucun réseau.
 */
import { describe, expect, it } from "vitest";
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import type { FournisseurFacecam } from "@/fournisseurs/facecam";
import type { DemandeRendu } from "@/fournisseurs/types";
import { planDeRepli, validerPlan } from "@/briques/plan-scenes/validateur";
import { avancerChaineDemo, etatDemoInitial, formatPlanDemo, type DependancesDemo, type EtatDemo } from "@/moteurs/montage-demo-facecam/chaine";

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

describe("P-05a démo : éteint = identique", () => {
  it("option absente : le rendu reçoit la clé BRUTE, `ameliorer` n'est jamais appelée", async () => {
    const { d, rendus, ameliorations } = capteurs(async () => ({ priseCle: RETOUCHEE }));
    const etat = await avancerChaineDemo(etatPret(), commande(), ctx, d);
    expect(rendus).toHaveLength(1);
    expect(rendus[0].entrees.facecam).toBe(lire(BRUTE));
    expect(ameliorations).toHaveLength(0);
    expect(etat).not.toHaveProperty("amelioration");
  });

  it("option fausse : entrées et propriétés de rendu strictement identiques à l'option absente", async () => {
    const absent = capteurs(async () => ({ priseCle: RETOUCHEE }));
    await avancerChaineDemo(etatPret(), commande(), ctx, absent.d);
    const eteint = capteurs(async () => ({ priseCle: RETOUCHEE }));
    const etat = await avancerChaineDemo(etatPret(), commande(false), ctx, eteint.d);
    expect(eteint.ameliorations).toHaveLength(0);
    expect(etat).not.toHaveProperty("amelioration");
    expect(eteint.rendus[0].entrees).toEqual(absent.rendus[0].entrees);
    expect(eteint.rendus[0].parametres).toEqual(absent.rendus[0].parametres);
  });

  it("option éteinte ou absente MAIS état déjà porteur de amelioration: { priseCle } → le rendu reçoit la clé BRUTE", async () => {
    for (const option of [undefined, false] as const) {
      const fait: EtatDemo = { ...etatPret(), amelioration: { priseCle: RETOUCHEE } };
      const { d, rendus, ameliorations } = capteurs(async () => ({ priseCle: RETOUCHEE }));
      const etat = await avancerChaineDemo(fait, commande(option), ctx, d);
      expect(rendus).toHaveLength(1);
      expect(rendus[0].entrees.facecam).toBe(lire(BRUTE));
      expect(ameliorations).toHaveLength(0);
      expect(etat.amelioration).toEqual({ priseCle: RETOUCHEE });
    }
  });
});

describe("P-05a démo : méthode absente, option vraie", () => {
  it("aucune retouche possible : le rendu reçoit la clé BRUTE, état sans `amelioration`", async () => {
    const { d, rendus } = capteurs();
    const etat = await avancerChaineDemo(etatPret(), commande(true), ctx, d);
    expect(rendus).toHaveLength(1);
    expect(rendus[0].entrees.facecam).toBe(lire(BRUTE));
    expect(etat).not.toHaveProperty("amelioration");
    // Rendu identique à l'option absente (mêmes entrées, mêmes propriétés).
    const reference = capteurs();
    await avancerChaineDemo(etatPret(), commande(), ctx, reference.d);
    expect(rendus[0].parametres).toEqual(reference.rendus[0].parametres);
  });
});

describe("P-05a démo : option vraie + méthode fournie", () => {
  it("appelle `ameliorer` UNE fois, garde la clé retouchée, puis le rendu la reçoit", async () => {
    const { d, rendus, ameliorations } = capteurs(async () => ({ priseCle: RETOUCHEE }));
    const apresRetouche = await avancerChaineDemo(etatPret(), commande(true), ctx, d);
    expect(ameliorations).toHaveLength(1);
    expect(ameliorations[0]).toEqual({ priseCle: BRUTE, appelId: "demo-ameliorer-ver1" });
    expect(apresRetouche.amelioration).toEqual({ priseCle: RETOUCHEE });
    expect(rendus).toHaveLength(0); // un pas = une étape extérieure : la retouche d'abord

    const etat = await avancerChaineDemo(apresRetouche, commande(true), ctx, d);
    expect(rendus).toHaveLength(1);
    expect(rendus[0].entrees.facecam).toBe(lire(RETOUCHEE));
    expect(ameliorations).toHaveLength(1); // toujours une seule retouche
    expect(etat.amelioration).toEqual({ priseCle: RETOUCHEE });
  });

  it("méthode qui rend null : clé BRUTE, aucun échec, une seule demande", async () => {
    const { d, rendus, ameliorations } = capteurs(async () => null);
    const apresRetouche = await avancerChaineDemo(etatPret(), commande(true), ctx, d);
    expect(apresRetouche.amelioration).toBeNull();
    const etat = await avancerChaineDemo(apresRetouche, commande(true), ctx, d);
    expect(etat.echec).toBeUndefined();
    expect(rendus).toHaveLength(1);
    expect(rendus[0].entrees.facecam).toBe(lire(BRUTE));
    expect(ameliorations).toHaveLength(1);
  });

  it("méthode qui lève : clé BRUTE, aucun échec, une seule demande", async () => {
    const { d, rendus, ameliorations } = capteurs(async () => {
      throw new Error("conteneur /image indisponible");
    });
    const apresRetouche = await avancerChaineDemo(etatPret(), commande(true), ctx, d);
    expect(apresRetouche.amelioration).toBeNull();
    const etat = await avancerChaineDemo(apresRetouche, commande(true), ctx, d);
    expect(etat.echec).toBeUndefined();
    expect(rendus).toHaveLength(1);
    expect(rendus[0].entrees.facecam).toBe(lire(BRUTE));
    expect(ameliorations).toHaveLength(1);
  });
});

describe("P-05a démo : reprise", () => {
  it("retouche déjà gardée : `ameliorer` n'est pas rappelée, la clé retouchée est rendue", async () => {
    const fait: EtatDemo = { ...etatPret(), amelioration: { priseCle: RETOUCHEE } };
    const { d, rendus, ameliorations } = capteurs(async () => {
      throw new Error("ne doit pas être rappelée à la reprise");
    });
    const etat = await avancerChaineDemo(fait, commande(true), ctx, d);
    expect(ameliorations).toHaveLength(0);
    expect(rendus).toHaveLength(1);
    expect(rendus[0].entrees.facecam).toBe(lire(RETOUCHEE));
    expect(etat.amelioration).toEqual({ priseCle: RETOUCHEE });
  });

  it("retouche ratée déjà gardée (null) : `ameliorer` n'est pas rappelée, la clé BRUTE est rendue", async () => {
    const fait: EtatDemo = { ...etatPret(), amelioration: null };
    const { d, rendus, ameliorations } = capteurs(async () => {
      throw new Error("ne doit pas être rappelée à la reprise");
    });
    await avancerChaineDemo(fait, commande(true), ctx, d);
    expect(ameliorations).toHaveLength(0);
    expect(rendus[0].entrees.facecam).toBe(lire(BRUTE));
  });
});
