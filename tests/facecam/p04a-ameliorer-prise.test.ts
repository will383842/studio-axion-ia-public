/**
 * P-04a : option ÉTEINTE d'amélioration de la prise avant le rendu.
 * `demande.ameliorerPrise === true` ET `outils.ameliorer` fourni → la chaîne demande UNE fois la clé de la prise retouchée
 * (route `/image`, faite ailleurs), la garde dans l'état pour la reprise, puis la passe à `rendre` à la place de la clé brute.
 * `null` ou une erreur → prise BRUTE, jamais d'échec. Option absente/fausse ou méthode absente → rendu strictement inchangé.
 * Chemin réel : état à « rendu » (reprise du projet gardé) → vraie `avancerChaineV4` avec des outils factices. 0 €, aucune clé lue.
 */
import { describe, expect, it } from "vitest";
import { avancerChaineV4, couperPriseV4, EnCoursChaineV4, VERSION_CHAINE_V4, type EtatChaineV4, type OutilsChaineV4 } from "@/moteurs/montage-facecam-animee/chaine-v4";
import { projetMontageV4 } from "@/moteurs/montage-facecam-animee/projet-v4";
import { lireProjetGardeV4 } from "@/moteurs/montage-facecam-animee/retouche-gratuite";
import { etatRepriseAuRenduV4 } from "@/moteurs/montage-facecam-animee/reprise-rendu-v4";
import { planValide } from "../facecam-animee/plan-reference";

const BRUTE = "prises/brute.mp4";
const RETOUCHEE = "prises/brute-retouchee.png";
const demande = { videoId: "v-1", versionId: "ver-1", priseCle: BRUTE, titre: "T" };
const PAROLES = "Bonjour à tous aujourd'hui je vous montre comment gagner du temps chaque semaine avec Action IA sur vos vidéos courtes pour vos clients".split(" ");
const mots = PAROLES.map((mot, i) => ({ mot, debutSec: +(i * 0.4).toFixed(2), finSec: +(i * 0.4 + 0.3).toFixed(2) }));
const transcription = { mots, dureeSec: +(PAROLES.length * 0.4 + 1).toFixed(2), largeur: 1920, hauteur: 1080 };

/** État à « rendu » tiré du chemin réel de reprise (comme `zoom-gratuit-chaine-v4.test.ts`). */
function etatAuRendu(ameliorerPrise?: boolean): EtatChaineV4 {
  const coupes = couperPriseV4({ mots, dureeSec: transcription.dureeSec });
  const prete = {
    version: VERSION_CHAINE_V4,
    etape: "prete",
    demande,
    transcription,
    cadrage: { x: 656, largeur: 608, hauteur: 1080, visage: true, centreX: 0.5 },
    coupes,
    realisation: { version: "complete", essais: 2, avertissements: 1, plan: planValide() },
    videos: { fichiers: [], retirees: [], manques: [] },
    planScenes: { entree: "e", remarques: ["r"], plan: null },
    rendu: { cle: "rendus/v.mp4", vignetteCle: "rendus/v.jpg", dureeSec: coupes.dureeSec, taille: 10 },
  } as unknown as EtatChaineV4;
  const d = ameliorerPrise ? { ...demande, ameliorerPrise: true } : demande;
  const e = etatRepriseAuRenduV4(lireProjetGardeV4(projetMontageV4(prete))!, d)!;
  expect(e.etape).toBe("rendu");
  return e;
}

type AppelRendu = { priseCle: string; [cle: string]: unknown };

/** Outils factices : `rendre` CAPTE son entrée ; `ameliorer` compte ses appels (et fait ce que le test demande). */
function outilsCapteurs(ameliorer?: (d: { priseCle: string; appelId: string }) => Promise<{ priseCle: string } | null>) {
  const rendus: AppelRendu[] = [];
  const ameliorations: { priseCle: string; appelId: string }[] = [];
  const outils = {
    transcrire: async () => {
      throw new Error("jamais appelé au pas « rendu »");
    },
    plafondClaudeAtteint: async () => false,
    rendre: async (d: AppelRendu) => {
      rendus.push(d);
      return { cle: "rendus/fa4-ver-1.mp4", vignetteCle: "rendus/fa4-ver-1.jpg", dureeSec: 9.5, taille: 12_000_000 };
    },
    ...(ameliorer
      ? {
          ameliorer: async (d: { priseCle: string; appelId: string }) => {
            ameliorations.push(d);
            return ameliorer(d);
          },
        }
      : {}),
  } as unknown as OutilsChaineV4;
  return { outils, rendus, ameliorations };
}

const renduFactice = (entree: { priseCle: string }) => ({ ...entree });

describe("P-04a : éteint = identique", () => {
  it("option absente : `rendre` reçoit la clé BRUTE, `ameliorer` n'est jamais appelée", async () => {
    const { outils, rendus, ameliorations } = outilsCapteurs(async () => ({ priseCle: RETOUCHEE }));
    const etat = await avancerChaineV4(etatAuRendu(), outils);
    expect(etat.etape).toBe("prete");
    expect(rendus).toHaveLength(1);
    expect(rendus[0].priseCle).toBe(BRUTE);
    expect(ameliorations).toHaveLength(0);
    expect(etat).not.toHaveProperty("amelioration");
  });

  it("option fausse : identique à l'option absente", async () => {
    const reference = outilsCapteurs(async () => ({ priseCle: RETOUCHEE }));
    const eteint = await avancerChaineV4({ ...etatAuRendu(), demande: { ...demande, ameliorerPrise: false } }, reference.outils);
    expect(reference.rendus[0].priseCle).toBe(BRUTE);
    expect(reference.ameliorations).toHaveLength(0);
    expect(eteint).not.toHaveProperty("amelioration");
    const absent = outilsCapteurs(async () => ({ priseCle: RETOUCHEE }));
    const sansOption = await avancerChaineV4(etatAuRendu(), absent.outils);
    expect(renduFactice(absent.rendus[0])).toEqual(renduFactice(reference.rendus[0]));
    expect(sansOption.rendu).toEqual(eteint.rendu);
  });
});

describe("P-04a : méthode absente, option vraie", () => {
  it("aucune retouche possible : `rendre` reçoit la clé BRUTE", async () => {
    const { outils, rendus } = outilsCapteurs();
    const etat = await avancerChaineV4(etatAuRendu(true), outils);
    expect(etat.etape).toBe("prete");
    expect(rendus).toHaveLength(1);
    expect(rendus[0].priseCle).toBe(BRUTE);
    expect(etat).not.toHaveProperty("amelioration");
  });
});

describe("P-04a : option vraie + méthode fournie", () => {
  it("appelle `ameliorer` UNE fois, garde la clé retouchée, puis `rendre` la reçoit", async () => {
    const { outils, rendus, ameliorations } = outilsCapteurs(async () => ({ priseCle: RETOUCHEE }));
    const apresRetouche = await avancerChaineV4(etatAuRendu(true), outils);
    expect(apresRetouche.etape).toBe("rendu");
    expect(ameliorations).toHaveLength(1);
    expect(ameliorations[0]).toEqual({ priseCle: BRUTE, appelId: "fa4-ameliorer-ver-1" });
    expect(apresRetouche.amelioration).toEqual({ priseCle: RETOUCHEE });
    expect(rendus).toHaveLength(0); // un pas = une étape extérieure : la retouche d'abord

    const etat = await avancerChaineV4(apresRetouche, outils);
    expect(etat.etape).toBe("prete");
    expect(rendus).toHaveLength(1);
    expect(rendus[0].priseCle).toBe(RETOUCHEE);
    expect(ameliorations).toHaveLength(1); // toujours une seule retouche
    expect(etat.amelioration).toEqual({ priseCle: RETOUCHEE });
  });

  it("méthode qui rend null : clé BRUTE, aucun échec, une seule demande", async () => {
    const { outils, rendus, ameliorations } = outilsCapteurs(async () => null);
    const apresRetouche = await avancerChaineV4(etatAuRendu(true), outils);
    expect(apresRetouche.etape).toBe("rendu");
    expect(apresRetouche.amelioration).toBeNull();
    const etat = await avancerChaineV4(apresRetouche, outils);
    expect(etat.etape).toBe("prete");
    expect(rendus[0].priseCle).toBe(BRUTE);
    expect(ameliorations).toHaveLength(1);
  });

  it("méthode qui lève : clé BRUTE, aucun échec, une seule demande", async () => {
    const { outils, rendus, ameliorations } = outilsCapteurs(async () => {
      throw new Error("conteneur /image indisponible");
    });
    const apresRetouche = await avancerChaineV4(etatAuRendu(true), outils);
    expect(apresRetouche.etape).toBe("rendu");
    expect(apresRetouche.amelioration).toBeNull();
    const etat = await avancerChaineV4(apresRetouche, outils);
    expect(etat.etape).toBe("prete");
    expect(rendus[0].priseCle).toBe(BRUTE);
    expect(ameliorations).toHaveLength(1);
  });
});

describe("P-04a : reprise", () => {
  it("EnCours au rendu puis reprise : `ameliorer` n'est pas rappelée, la clé retouchée est gardée", async () => {
    const scenario = outilsCapteurs(async () => ({ priseCle: RETOUCHEE }));
    const apresRetouche = await avancerChaineV4(etatAuRendu(true), scenario.outils);
    expect(apresRetouche.amelioration).toEqual({ priseCle: RETOUCHEE });
    expect(scenario.ameliorations).toHaveLength(1);

    // Le rendu est encore en cours : rien de nouveau n'est enregistré, l'état de la retouche est celui du pas précédent.
    const enCours = outilsCapteurs(async () => {
      throw new Error("ne doit pas être rappelée");
    });
    enCours.outils.rendre = async () => {
      throw new EnCoursChaineV4("rendu");
    };
    await expect(avancerChaineV4(apresRetouche, enCours.outils)).rejects.toBeInstanceOf(EnCoursChaineV4);

    const reprise = outilsCapteurs(async () => {
      throw new Error("ne doit pas être rappelée à la reprise");
    });
    const etat = await avancerChaineV4(apresRetouche, reprise.outils);
    expect(etat.etape).toBe("prete");
    expect(reprise.ameliorations).toHaveLength(0);
    expect(reprise.rendus[0].priseCle).toBe(RETOUCHEE);
  });
});
