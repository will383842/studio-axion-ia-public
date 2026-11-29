/**
 * P-04b : BRANCHER la retouche d'image de la prise (option ÉTEINTE par défaut).
 * Le service `outilsFacecamAnimee` lit `facecamAnimee.ameliorerPrise` (défaut false, seul `true` exact allume, une lecture
 * qui lève éteint) : allumé, l'objet d'outils porte `ameliorerPrise: true` et une méthode `ameliorer` qui soumet UNE retouche
 * à la route `image` du conteneur (`imagesParSec: 30`) puis rend la clé du fichier retouché (échec définitif → `null`, en
 * file/en cours → `EnCoursChaineV4`). La chaîne v4 déclenche la retouche aussi sur `outils.ameliorerPrise === true`, et
 * RELANCE `EnCoursChaineV4` (la retouche attend : ce n'est pas un échec) au lieu de rendre la prise brute.
 * Chemin réel : vraie `outilsFacecamAnimee` (lecteur de réglage et conteneur doublés) + vraie `avancerChaineV4`. 0 €.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { avancerChaineV4, couperPriseV4, EnCoursChaineV4, VERSION_CHAINE_V4, type EtatChaineV4 } from "@/moteurs/montage-facecam-animee/chaine-v4";
import { projetMontageV4 } from "@/moteurs/montage-facecam-animee/projet-v4";
import { lireProjetGardeV4 } from "@/moteurs/montage-facecam-animee/retouche-gratuite";
import { etatRepriseAuRenduV4 } from "@/moteurs/montage-facecam-animee/reprise-rendu-v4";
import { outilsFacecamAnimee, PARAM_AMELIORER_PRISE_FA } from "@/services/facecam-animee";
import { planValide } from "../facecam-animee/plan-reference";

const lire = vi.hoisted(() => vi.fn<(id: string, defaut: unknown) => Promise<unknown>>());
vi.mock("@/services/_commun", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/services/_commun")>()), lireParametre: lire }));
vi.mock("@/services/auth", () => ({ exigerSession: vi.fn(async () => undefined) }));

const facecam = vi.hoisted(() => ({ suivre: vi.fn(), soumettre: vi.fn() }));
vi.mock("@/fournisseurs/facecam", () => ({ fournisseurFacecam: () => facecam }));

const BRUTE = "prises/brute.mp4";
const RETOUCHEE = "prises/brute-retouchee.mp4";
const demande = { videoId: "v-1", versionId: "ver-1", priseCle: BRUTE, titre: "T" };
const PAROLES = "Bonjour à tous aujourd'hui je vous montre comment gagner du temps chaque semaine avec Action IA sur vos vidéos courtes pour vos clients".split(" ");
const mots = PAROLES.map((mot, i) => ({ mot, debutSec: +(i * 0.4).toFixed(2), finSec: +(i * 0.4 + 0.3).toFixed(2) }));
const transcription = { mots, dureeSec: +(PAROLES.length * 0.4 + 1).toFixed(2), largeur: 1920, hauteur: 1080 };

const signer = { lecture: async (c: string) => c, depot: async (c: string) => c };
const rendu = {
  soumettre: vi.fn(async () => ({ idRendu: "r" })),
  etat: vi.fn(async () => ({ statut: "inconnu" as const })),
};

/** État à « rendu » tiré du chemin réel de reprise (comme `p04a-ameliorer-prise.test.ts`), SANS `demande.ameliorerPrise`. */
function etatAuRendu(): EtatChaineV4 {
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
  const e = etatRepriseAuRenduV4(lireProjetGardeV4(projetMontageV4(prete))!, demande)!;
  expect(e.etape).toBe("rendu");
  return e;
}

const reglages = (valeurs: Record<string, unknown> = {}) =>
  lire.mockImplementation(async (id: string, defaut: unknown) => (id in valeurs ? valeurs[id] : defaut));
const fabrique = () => outilsFacecamAnimee({ videoId: "v-1", travailId: "t-1", production: false, planScenes: null, signer, rendu } as never);

type DemandeRenduCapturee = { entrees: { prise: string } };
const priseRendue = () => (rendu.soumettre.mock.calls[0] as unknown as [DemandeRenduCapturee])[0].entrees.prise;

beforeEach(() => {
  lire.mockReset();
  facecam.suivre.mockReset();
  facecam.soumettre.mockReset();
  rendu.soumettre.mockReset();
  rendu.soumettre.mockResolvedValue({ idRendu: "r" });
  rendu.etat.mockReset();
  rendu.etat.mockResolvedValue({ statut: "inconnu" as const });
});

describe("P-04b : réglage lu par le service", () => {
  it("éteint (absent) ou autre valeur que `true` exact : AUCUNE des deux clés", async () => {
    for (const valeur of [undefined, "true", 1, null, false]) {
      reglages(valeur === undefined ? {} : { [PARAM_AMELIORER_PRISE_FA]: valeur });
      const outils = await fabrique();
      expect("ameliorerPrise" in outils, `${String(valeur)}`).toBe(false);
      expect("ameliorer" in outils, `${String(valeur)}`).toBe(false);
    }
  });

  it("allumé (true exact) : `ameliorerPrise === true` ET la méthode `ameliorer`", async () => {
    reglages({ [PARAM_AMELIORER_PRISE_FA]: true });
    const outils = await fabrique();
    expect(outils.ameliorerPrise).toBe(true);
    expect(typeof outils.ameliorer).toBe("function");
    expect("ameliorer" in outils).toBe(true);
  });

  it("lecture du paramètre qui lève : AUCUNE des deux clés", async () => {
    lire.mockImplementation(async (id: string, defaut: unknown) => {
      if (id === PARAM_AMELIORER_PRISE_FA) throw new Error("lecture");
      return defaut;
    });
    const outils = await fabrique();
    expect("ameliorerPrise" in outils).toBe(false);
    expect("ameliorer" in outils).toBe(false);
  });
});

describe("P-04b : méthode `ameliorer` du service", () => {
  it("travail inconnu : soumet à la route `image` (imagesParSec 30, dépôt signé), puis la chaîne attend", async () => {
    reglages({ [PARAM_AMELIORER_PRISE_FA]: true });
    facecam.suivre.mockResolvedValueOnce({ statut: "echec", erreur: { code: "fichier-inaccessible", reessayable: true, message: "inconnu", travailInconnu: true } });
    facecam.soumettre.mockResolvedValueOnce({ statut: "en_file" });
    const outils = await fabrique();
    const r = await outils.ameliorer!({ priseCle: BRUTE, appelId: "fa4-ameliorer-ver-1" }).catch((e) => e);
    expect(r).toBeInstanceOf(EnCoursChaineV4);
    expect(facecam.soumettre).toHaveBeenCalledTimes(1);
    const [route, d] = facecam.soumettre.mock.calls[0] as unknown as [string, { idTravail: string; source: string; imagesParSec: number; depots: { image: string }; parametres: { cles: { image: string } } }];
    expect(route).toBe("image");
    expect(d).toMatchObject({ idTravail: "fa4-ameliorer-ver-1", source: BRUTE, imagesParSec: 30 });
    expect(d.depots.image).toBe(d.parametres.cles.image);
    expect(d.depots.image).toMatch(/fa4-ameliorer-ver-1-image\.mp4$/);
  });

  it("travail terminé : rend `{ priseCle: clé du fichier retouché }`", async () => {
    reglages({ [PARAM_AMELIORER_PRISE_FA]: true });
    facecam.suivre.mockResolvedValueOnce({ statut: "termine", resultat: { fichierCle: RETOUCHEE } });
    const outils = await fabrique();
    expect(await outils.ameliorer!({ priseCle: BRUTE, appelId: "a" })).toEqual({ priseCle: RETOUCHEE });
    expect(facecam.soumettre).not.toHaveBeenCalled();
  });

  it("en file ou en cours : lève `EnCoursChaineV4(\"La retouche de la prise\")`", async () => {
    reglages({ [PARAM_AMELIORER_PRISE_FA]: true });
    for (const statut of ["en_file", "en_cours"] as const) {
      facecam.suivre.mockReset();
      facecam.suivre.mockResolvedValueOnce({ statut });
      const outils = await fabrique();
      const r = await outils.ameliorer!({ priseCle: BRUTE, appelId: "a" }).catch((e) => e);
      expect(r).toBeInstanceOf(EnCoursChaineV4);
      expect((r as EnCoursChaineV4).quoi).toBe("La retouche de la prise");
    }
  });

  it("échec définitif du travail : rend `null`", async () => {
    reglages({ [PARAM_AMELIORER_PRISE_FA]: true });
    facecam.suivre.mockResolvedValueOnce({ statut: "echec", erreur: { code: "refuse", reessayable: false, message: "m" } });
    const outils = await fabrique();
    expect(await outils.ameliorer!({ priseCle: BRUTE, appelId: "a" })).toBeNull();
  });
});

describe("P-04b : chaîne branchée sur `outils.ameliorerPrise`", () => {
  it("éteint : `ameliorer` n'est jamais appelée, `rendre` reçoit la prise BRUTE", async () => {
    reglages({});
    const outils = await fabrique();
    expect("ameliorerPrise" in outils).toBe(false);
    expect("ameliorer" in outils).toBe(false);
    await avancerChaineV4(etatAuRendu(), outils).catch(() => undefined);
    expect(facecam.suivre).not.toHaveBeenCalled();
    expect(facecam.soumettre).not.toHaveBeenCalled();
    expect(priseRendue()).toBe(BRUTE);
  });

  it("allumé + retouche réussie : `rendre` reçoit la clé retouchée", async () => {
    reglages({ [PARAM_AMELIORER_PRISE_FA]: true });
    facecam.suivre.mockResolvedValue({ statut: "termine", resultat: { fichierCle: RETOUCHEE } });
    const outils = await fabrique();
    const apresRetouche = await avancerChaineV4(etatAuRendu(), outils);
    expect(apresRetouche.etape).toBe("rendu");
    expect(apresRetouche.amelioration).toEqual({ priseCle: RETOUCHEE });
    expect(rendu.soumettre).not.toHaveBeenCalled(); // un pas = une étape extérieure : la retouche d'abord

    await avancerChaineV4(apresRetouche, outils).catch(() => undefined);
    expect(priseRendue()).toBe(RETOUCHEE);
  });

  it("retouche en cours : la chaîne attend (EnCoursChaineV4) et ne rend PAS la prise brute", async () => {
    reglages({ [PARAM_AMELIORER_PRISE_FA]: true });
    facecam.suivre.mockResolvedValue({ statut: "en_cours" });
    const outils = await fabrique();
    const err = await avancerChaineV4(etatAuRendu(), outils).catch((e) => e);
    expect(err).toBeInstanceOf(EnCoursChaineV4);
    expect((err as EnCoursChaineV4).quoi).toBe("La retouche de la prise");
    expect(rendu.soumettre).not.toHaveBeenCalled();
  });

  it("échec définitif : la chaîne rend la prise BRUTE", async () => {
    reglages({ [PARAM_AMELIORER_PRISE_FA]: true });
    facecam.suivre.mockResolvedValue({ statut: "echec", erreur: { code: "refuse", reessayable: false, message: "m" } });
    const outils = await fabrique();
    const apresRetouche = await avancerChaineV4(etatAuRendu(), outils);
    expect(apresRetouche.etape).toBe("rendu");
    expect(apresRetouche.amelioration).toBeNull();
    await avancerChaineV4(apresRetouche, outils).catch(() => undefined);
    expect(priseRendue()).toBe(BRUTE);
  });
});
