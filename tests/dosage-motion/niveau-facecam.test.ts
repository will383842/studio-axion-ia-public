/**
 * Fiche A-03 : le niveau d'animation du style face caméra (Aucune, Posé, Rythmé, Intense), figé dans la commande.
 * Dépôts en mémoire, doubles de simulation : aucun réseau.
 */
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { niveauDepuisDosage } from "@/briques/rythme-video/correspondances";
import { STYLE_NEUTRE, type StyleVerrouille } from "@/domaine/facecam-style";
import { NIVEAUX_ANIMATION } from "@/domaine/facecam-style/animation";
import { niveauDeLaCommande, styleEnregistre } from "@/domaine/facecam-style/niveau-animation";
import type { CommandeFabrication, MotHorodate, Video } from "@/domaine/types";
import { creerFacecamSimule } from "@/fournisseurs/facecam";
import { creerServiceRenduSimule } from "@/fournisseurs/simulation/rendu";
import { avancerChaine, etatChaineInitial, type DependancesChaine } from "@/moteurs/montage-facecam/chaine";
import { RECETTE_COMPOSITION_FACECAM } from "@/moteurs/montage-facecam/habillage";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande, construireCommandeEstimation } = await import("@/services/fabrication");
const { ecrireParametre } = await import("@/services/_commun");
const { ecrireStyle } = await import("@/services/style-facecam");
const { avecDosageMotion } = await import("@/services/dosage-motion");

const MDP = "essai-niveau-animation";
const VIDEO = "v-04";
const CRANS = ["aucun", "sobre", "equilibre", "dynamique"] as const;
type Cran = (typeof CRANS)[number];

const enregistre = (cran: Cran): StyleVerrouille => ({ ...structuredClone(STYLE_NEUTRE), numero: STYLE_NEUTRE.numero + 1, animation: { niveauParDefaut: cran } });

const commande = (moteurId: string, style?: StyleVerrouille, extra: Partial<CommandeFabrication> = {}) =>
  ({
    moteurId,
    intensite: { niveau: "equilibre", bruitages: "aucun" },
    sousTitres: { base: "karaoke", intensite: "equilibre" },
    styles: { lut: null, ...(style ? { styleVerrouille: style } : {}) },
    ...extra,
  }) as unknown as CommandeFabrication;

const video = (dosageMotion?: Cran) => ({ id: "v", styles: dosageMotion ? { dosageMotion } : {} }) as unknown as Video;

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});

beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {} });
  await ecrireParametre("moteur.facecam", "montage-facecam");
});

describe("A-03 · la commande face caméra prend le niveau du style enregistré", () => {
  it("style enregistré à « aucun », vidéo sans choix : le cran figé est « aucun » (lancement et estimation)", async () => {
    await ecrireStyle({ ...structuredClone(STYLE_NEUTRE), animation: { niveauParDefaut: "aucun" } }, 0);
    const v = (await depots().videos.obtenir(VIDEO))!;
    const c = await construireCommande(VIDEO);
    expect(c.moteurId).toBe("montage-facecam");
    expect(c.dosageMotion).toEqual({ cran: "aucun", choisiPar: "generateur" });
    const script = (await depots().scripts.obtenir(v.scriptId!))!;
    expect((await construireCommandeEstimation(v, script)).dosageMotion).toEqual({ cran: "aucun", choisiPar: "generateur" });
  });

  it("style neutre et défaut enregistré « sobre » : le cran figé est « sobre »", async () => {
    await ecrireParametre("dosageMotion.defauts", { facecam: "sobre" });
    const c = await construireCommande(VIDEO);
    expect(c.styles.styleVerrouille?.numero).toBe(STYLE_NEUTRE.numero);
    expect(c.dosageMotion).toEqual({ cran: "sobre", choisiPar: "generateur" });
  });

  it("un style enregistré à « equilibre » est un vrai choix : il passe avant le défaut en base", async () => {
    await ecrireParametre("dosageMotion.defauts", { facecam: "sobre" });
    const r = await avecDosageMotion(video(), commande("montage-facecam", enregistre("equilibre")));
    expect(r.dosageMotion).toEqual({ cran: "equilibre", choisiPar: "generateur" });
    expect(r.intensite?.niveau).toBe("equilibre");
  });

  it("le choix de la vidéo passe avant le style", async () => {
    const r = await avecDosageMotion(video("dynamique"), commande("montage-facecam", enregistre("aucun")));
    expect(r.dosageMotion).toEqual({ cran: "dynamique", choisiPar: "video" });
  });
});

describe("A-03 · noms et règles", () => {
  it("les quatre niveaux, leurs libellés et leur ordre", () => {
    expect(Object.entries(NIVEAUX_ANIMATION)).toEqual([
      ["aucun", "Aucune"],
      ["sobre", "Posé"],
      ["equilibre", "Rythmé"],
      ["dynamique", "Intense"],
    ]);
  });

  it("styleEnregistre : absent ou neutre = non ; numéro différent = oui, quel que soit le contenu", () => {
    expect(styleEnregistre(undefined)).toBe(false);
    expect(styleEnregistre(structuredClone(STYLE_NEUTRE))).toBe(false);
    expect(styleEnregistre(enregistre("equilibre"))).toBe(true);
  });

  const figee = (cran: string, choisiPar: "video" | "generateur") => ({ dosageMotion: { cran, choisiPar } }) as Partial<CommandeFabrication>;

  it.each(CRANS)("niveauDeLaCommande : style enregistré « %s » avant le cran du générateur", (cran) => {
    expect(niveauDeLaCommande(commande("montage-facecam", enregistre(cran), figee("sobre", "generateur")))).toBe(cran);
  });

  it("niveauDeLaCommande : vidéo, puis cran figé sans style enregistré, puis « equilibre »", () => {
    expect(niveauDeLaCommande(commande("montage-facecam", enregistre("aucun"), figee("dynamique", "video")))).toBe("dynamique");
    expect(niveauDeLaCommande(commande("montage-facecam", undefined, figee("sobre", "generateur")))).toBe("sobre");
    expect(niveauDeLaCommande(commande("montage-facecam", structuredClone(STYLE_NEUTRE), figee("sobre", "generateur")))).toBe("sobre");
    expect(niveauDeLaCommande(commande("montage-facecam"))).toBe("equilibre");
    expect(niveauDeLaCommande(commande("montage-facecam", undefined, figee("inconnu", "generateur")))).toBe("equilibre");
  });

  it("Posé, Rythmé et Intense donnent trois rythmes distincts", () => {
    const rythmes = (["sobre", "equilibre", "dynamique"] as const).map((c) => niveauDepuisDosage(niveauDeLaCommande(commande("montage-facecam", enregistre(c)))));
    expect(new Set(rythmes).size).toBe(3);
  });
});

describe("A-03 · rien d'autre ne change", () => {
  const MOTEURS = ["montage-avocat", "montage-facecam", "montage-facecam-animee", "montage-cas-concret", "montage-tableau", "montage-image-video", "montage-demo-facecam", "montage-tutoriel-outil"];
  const sansStyles = (c: CommandeFabrication) => ({ ...c, styles: undefined });

  it.each(MOTEURS)("%s : sans style ou style neutre, commande identique", async (moteurId) => {
    await ecrireParametre("dosageMotion.defauts", { [moteurId.replace("montage-", "")]: "sobre" });
    const sans = await avecDosageMotion(video(), commande(moteurId));
    const neutre = await avecDosageMotion(video(), commande(moteurId, structuredClone(STYLE_NEUTRE)));
    expect(sans.dosageMotion?.choisiPar).toBe("generateur");
    expect(sansStyles(neutre)).toStrictEqual(sansStyles(sans));
  });

  it.each(MOTEURS.filter((m) => m !== "montage-facecam"))("%s : un style face caméra enregistré n'est pas lu", async (moteurId) => {
    const sans = await avecDosageMotion(video(), commande(moteurId));
    const avec = await avecDosageMotion(video(), commande(moteurId, enregistre("sobre")));
    expect(sansStyles(avec)).toStrictEqual(sansStyles(sans));
  });

  it("dosageMotion.actif éteint : la commande est rendue telle quelle", async () => {
    await ecrireParametre("dosageMotion.actif", false);
    const c = commande("montage-facecam", enregistre("aucun"));
    expect(await avecDosageMotion(video(), c)).toBe(c);
  });

  it("l'empreinte « animation » couvre niveauParDefaut", async () => {
    const { empreinte } = await import("@/domaine/facecam-style/animation");
    expect(new Set(CRANS.map((c) => empreinte(enregistre(c).animation))).size).toBe(CRANS.length);
  });
});

/* ------------------------------------------------------------------ */
/* Chaîne simulée : ce que le cran figé change au montage              */
/* ------------------------------------------------------------------ */

const MOTS = (JSON.parse(readFileSync("tests/fixtures/img7747-v2-montage-reel.json", "utf-8")) as { mots: MotHorodate[] }).mots.filter((m) => m.finSec <= 100);

async function monter(c: CommandeFabrication) {
  let t = 0;
  const rendu = creerServiceRenduSimule(() => (t += 6_000));
  const soumettre = vi.fn((d: Parameters<typeof rendu.soumettre>[0]) => rendu.soumettre(d));
  const planScenes = vi.fn(async () => ({}));
  const facecam = creerFacecamSimule();
  const deps: DependancesChaine = {
    facecam: { ...facecam, mode: "reel", soumettre: (route, d) => facecam.soumettre(route, route === "transcrire" ? { ...d, parametres: { ...d.parametres, texte: c.script.texteComplet } } : d) },
    habillage: {
      rendu: () => ({ soumettre, etat: (id) => rendu.etat(id) }),
      recette: RECETTE_COMPOSITION_FACECAM,
      signer: async (lectures, depots) => ({ lectures: Object.fromEntries(Object.keys(lectures).map((n) => [n, `https://r2.exemple/lire/${n}`])), depots: Object.fromEntries(depots.map((d) => [d.cle, `https://r2.exemple/deposer/${d.cle}`])) }),
      cle: (x, nom) => `facecam/${x.videoId}/${nom}`,
    },
    lireJsonGz: async (cle) => (cle.includes("transcription") ? { mots: MOTS } : null),
    planScenes,
  };
  let etat = etatChaineInitial();
  for (let i = 0; i < 20 && !etat.habillage && !etat.echec; i++) etat = await avancerChaine(etat, c, { travailId: "t-1", versionId: "ver-1" }, deps);
  expect(etat.habillage).toBeTruthy();
  return { etat, cartesSoumises: soumettre.mock.calls.length, planScenes };
}

const prise = (cran?: Cran) =>
  ({
    videoId: "v-fc",
    formatId: "facecam",
    moteurId: "montage-facecam",
    ratios: ["9:16"],
    dureeCibleSec: 100,
    script: { blocs: [], texteComplet: MOTS.map((m) => m.mot).join(" ") },
    distribution: [{ role: "Face caméra", source: "rush" }],
    prises: [{ id: "p1", partie: "version", cle: "studio/prod/rush/v-fc/prise-1.mov", mime: "video/quicktime", dureeSec: 100, segmentIds: [] }],
    briques: { etalonnage: true, "sous-titres": true, "mention-ia": false },
    styles: { lut: null },
    entrees: {},
    reglages: {},
    plans: [],
    prononciations: [],
    ...(cran ? { dosageMotion: { cran, choisiPar: "generateur" } } : {}),
  }) as unknown as CommandeFabrication;

describe("A-03 · chaîne simulée", () => {
  it("« aucun » : aucune carte automatique, aucun plan de scènes, aucun rendu de carte", async () => {
    const temoin = await monter(prise("equilibre"));
    expect(temoin.cartesSoumises).toBeGreaterThan(0);
    expect(temoin.planScenes).toHaveBeenCalled();
    const r = await monter(prise("aucun"));
    expect(r.etat.habillage!.cartesAuto ?? []).toHaveLength(0);
    expect(r.etat.habillage!.cartes).toHaveLength(0);
    expect(r.planScenes).not.toHaveBeenCalled();
    expect(r.cartesSoumises).toBe(0);
  });

  it("« Rythmé » : même habillage que sans cran", async () => {
    const sans = await monter(prise());
    const rythme = await monter(prise("equilibre"));
    expect(rythme.etat.habillage).toEqual(sans.etat.habillage);
    expect(rythme.cartesSoumises).toBe(sans.cartesSoumises);
  });
});
