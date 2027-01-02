/**
 * Fiche D-20a : `reglerVideoFacecam`, l'option `styles` de la retouche et les choix faits avant l'envoi.
 * Dépôts en mémoire, moteur simulé, aucun réseau.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { STYLE_NEUTRE, type StyleVerrouille } from "@/domaine/facecam-style";
import { niveauDeLaCommande } from "@/domaine/facecam-style/niveau-animation";
import type { Video } from "@/domaine/types";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande, lancerRetouche } = await import("@/services/fabrication");
const { ecrireStyle, figerStylePourVideo, lireStyleCourant } = await import("@/services/style-facecam");
const { preparerReglages, reglerVideoFacecam, retoucherImage, vueReglagesVideo } = await import("@/services/monteur-facecam");
const { ecrireParametre } = await import("@/services/_commun");
const { creerVersionFacecamDepuisTexte, recevoirVideoFacecam } = await import("@/services/envoi-facecam");

const MDP = "essai-reglages-ecran";
const VIDEO = "v-04";

async function ouvrirTout() {
  const s: StyleVerrouille = structuredClone(STYLE_NEUTRE);
  s.visage.retoucheActive = true;
  await ecrireStyle(s, (await lireStyleCourant()).numero);
  await ecrireParametre("facecam.sousTitresMaison", true);
}

const version = async (id: string) => (await depots().versions.obtenir(id))!;
const versions = async () => depots().versions.lister((v) => v.videoId === VIDEO);
const travaux = async () => depots().travaux.lister((t) => t.cibleId === VIDEO);
const retouches = async () => depots().retouches.lister((r) => r.videoId === VIDEO);

/** Une version face caméra prête et choisie. */
async function preparerVersion(commande?: Awaited<ReturnType<typeof construireCommande>>) {
  const c = commande ?? (await construireCommande(VIDEO));
  const base = { id: "ver-d20a", videoId: VIDEO, numero: 90, statut: "prete" as const, choisie: true, commande: c, creeLe: new Date().toISOString(), majLe: new Date().toISOString() };
  await depots().versions.enregistrer(base as never);
  await depots().videos.modifier(VIDEO, { versionChoisieId: base.id, statut: "prete" });
  return base.id;
}

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});

beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"], estDemo: true } as Partial<Video>);
});

describe("D-20a · lancerRetouche avec un style changé", () => {
  it("la version suivante porte le style donné ; sans l'option, la commande est identique", async () => {
    const parent = await preparerVersion();
    const avant = (await version(parent)).commande;
    const r1 = await lancerRetouche(VIDEO, [], "sans option");
    const t1 = (await depots().travaux.obtenir(r1.travailId))!;
    const sans = (await version(t1.versionId!)).commande;
    expect({ ...sans, plafondClaudeAtteint: avant.plafondClaudeAtteint }).toEqual(avant);
    const styles = { ...avant.styles, styleVerrouille: { ...avant.styles.styleVerrouille!, nomAffiche: "Neuf" } };
    const r2 = await lancerRetouche(VIDEO, [], "avec option", { styles, dosageMotion: { cran: "sobre", choisiPar: "video" } });
    const t2 = (await depots().travaux.obtenir(r2.travailId))!;
    const avec = (await version(t2.versionId!)).commande;
    expect(avec.styles.styleVerrouille?.nomAffiche).toBe("Neuf");
    expect(avec.dosageMotion).toEqual({ cran: "sobre", choisiPar: "video" });
  });
});

describe("D-20a · reglerVideoFacecam", () => {
  it("trois changements : une version, un travail", async () => {
    await ouvrirTout();
    await preparerVersion();
    const n = [(await versions()).length, (await travaux()).length];
    const r = await reglerVideoFacecam(VIDEO, { niveauAnimation: "sobre", retouche: "soigne", placeSousTitres: "milieu" });
    expect(r).toMatchObject({ phrase: "Animations : posé ; visage : soigné ; sous-titres : au milieu." });
    expect([(await versions()).length, (await travaux()).length]).toEqual([n[0] + 1, n[1] + 1]);
    const c = (await version((r as { versionId: string }).versionId)).commande;
    expect([c.styles.styleVerrouille?.visage.retouche, c.styles.styleVerrouille?.sousTitres.position, c.styles.dosageMotion, niveauDeLaCommande(c)]).toEqual(["soigne", "milieu", "sobre", "sobre"]);
  });

  it("style jamais enregistré (numéro 0) : le niveau compte quand même", async () => {
    await preparerVersion();
    const r = (await reglerVideoFacecam(VIDEO, { niveauAnimation: "sobre" })) as { versionId: string };
    const c = (await version(r.versionId)).commande;
    expect(c.styles.styleVerrouille?.numero).toBe(0);
    expect(niveauDeLaCommande(c)).toBe("sobre");
  });

  it("un double clic : un seul travail", async () => {
    await preparerVersion();
    const n = (await travaux()).length;
    await Promise.all([reglerVideoFacecam(VIDEO, { niveauAnimation: "sobre" }), reglerVideoFacecam(VIDEO, { niveauAnimation: "sobre" })]);
    expect((await travaux()).length).toBe(n + 1);
  });

  it("le premier choix ne se perd pas pendant la fabrication ; un retour en arrière n'est pas avalé", async () => {
    await ouvrirTout();
    await preparerVersion();
    await reglerVideoFacecam(VIDEO, { retouche: "soigne" });
    const b = (await reglerVideoFacecam(VIDEO, { niveauAnimation: "sobre" })) as { versionId: string };
    const c = (await version(b.versionId)).commande;
    expect([c.styles.styleVerrouille?.visage.retouche, niveauDeLaCommande(c)]).toEqual(["soigne", "sobre"]);
    const n = (await retouches()).length;
    await reglerVideoFacecam(VIDEO, { niveauAnimation: "dynamique" });
    const d = (await reglerVideoFacecam(VIDEO, { niveauAnimation: "sobre" })) as { versionId: string };
    expect((await retouches()).length).toBe(n + 2);
    expect(niveauDeLaCommande((await version(d.versionId)).commande)).toBe("sobre");
  });

  it("un autre geste pendant la fabrication garde le visage et les animations choisis", async () => {
    await ouvrirTout();
    await preparerVersion();
    await reglerVideoFacecam(VIDEO, { retouche: "soigne", niveauAnimation: "sobre" });
    const { travailId } = await retoucherImage(VIDEO, { lumiere: "plus" });
    const c = (await version((await depots().travaux.obtenir(travailId))!.versionId!)).commande;
    expect([c.styles.styleVerrouille?.visage.retouche, c.styles.dosageMotion, c.dosageMotion?.cran, niveauDeLaCommande(c)]).toEqual(["soigne", "sobre", "sobre", "sobre"]);
  });

  it("image : un second réglage pendant la fabrication n'est pas avalé ; le même rend le travail en cours", async () => {
    await preparerVersion();
    const n = (await retouches()).length;
    await retoucherImage(VIDEO, { lumiere: "plus" });
    const b = await retoucherImage(VIDEO, { lumiere: "moins" });
    const c = await retoucherImage(VIDEO, { lumiere: "plus" });
    expect((await retouches()).length).toBe(n + 3);
    expect((await retoucherImage(VIDEO, { lumiere: "plus" })).travailId).toBe(c.travailId);
    expect((await retouches()).length).toBe(n + 3);
    expect(c.travailId).not.toBe(b.travailId);
  });

  it("image : un double clic sur une vidéo prête ne fait qu'un travail", async () => {
    await preparerVersion();
    const n = (await travaux()).length;
    const [a, b] = await Promise.all([retoucherImage(VIDEO, { mine: "plus" }), retoucherImage(VIDEO, { mine: "plus" })]);
    expect(b.travailId).toBe(a.travailId);
    expect((await travaux()).length).toBe(n + 1);
  });

  it("une vidéo animée : refus, aucune version", async () => {
    await preparerVersion();
    const v = await version("ver-d20a");
    await depots().versions.modifier(v.id, { commande: { ...v.commande, formatId: "facecam-animee" } });
    const n = (await versions()).length;
    await expect(reglerVideoFacecam(VIDEO, { niveauAnimation: "sobre" })).rejects.toMatchObject({ code: "FORMAT" });
    expect((await versions()).length).toBe(n);
  });

  it("mêmes valeurs : rien", async () => {
    await preparerVersion();
    const n = (await versions()).length;
    expect(await reglerVideoFacecam(VIDEO, { niveauAnimation: "equilibre", formats: ["9:16"] })).toEqual({ rien: true });
    expect(await reglerVideoFacecam(VIDEO, {})).toEqual({ rien: true });
    expect((await versions()).length).toBe(n);
  });

  it("formats seuls : aucune nouvelle version", async () => {
    await preparerVersion();
    const n = [(await versions()).length, (await retouches()).length];
    const r = await reglerVideoFacecam(VIDEO, { formats: ["9:16", "1:1"] });
    expect(r).not.toHaveProperty("rien");
    expect([(await versions()).length, (await retouches()).length]).toEqual(n);
    expect((await depots().videos.obtenir(VIDEO))!.ratios).toEqual(["9:16", "1:1"]);
  });

  it("formats et autre chose : une version, formats compris", async () => {
    await preparerVersion();
    const n = (await versions()).length;
    const r = (await reglerVideoFacecam(VIDEO, { niveauAnimation: "sobre", formats: ["1:1"] })) as { versionId: string };
    expect((await versions()).length).toBe(n + 1);
    expect((await version(r.versionId)).commande.entrees.facecamFormats).toEqual({ version: 1, ratios: ["1:1"] });
    expect((await depots().videos.obtenir(VIDEO))!.ratios).toEqual(["9:16", "1:1"]);
  });

  it("un champ bon et un faux, fermé, pas encore ou inconnu : refus, aucune version", async () => {
    await preparerVersion();
    const n = (await versions()).length;
    for (const mauvais of [{ retouche: "max" }, { retouche: "soigne" }, { placeSousTitres: "milieu" }, { dents: "claire" }, { inconnu: 1 }])
      await expect(reglerVideoFacecam(VIDEO, { niveauAnimation: "sobre", ...mauvais })).rejects.toMatchObject({ code: "REGLAGES_INVALIDES" });
    expect((await versions()).length).toBe(n);
  });

  it("autre format, absente, corbeille, sans session : refus", async () => {
    await preparerVersion();
    await expect(reglerVideoFacecam("absente", { niveauAnimation: "sobre" })).rejects.toBeTruthy();
    await depots().videos.modifier(VIDEO, { statut: "archivee", corbeilleLe: new Date().toISOString() } as Partial<Video>);
    await expect(reglerVideoFacecam(VIDEO, { niveauAnimation: "sobre" })).rejects.toMatchObject({ code: "INTROUVABLE" });
    await depots().videos.modifier(VIDEO, { statut: "prete", corbeilleLe: undefined } as Partial<Video>);
    const v = await version("ver-d20a");
    await depots().versions.modifier(v.id, { commande: { ...v.commande, formatId: "avocat" } });
    await expect(reglerVideoFacecam(VIDEO, { niveauAnimation: "sobre" })).rejects.toMatchObject({ code: "FORMAT" });
    reinitialiserRequete();
    await expect(reglerVideoFacecam("absente", { niveauAnimation: "sobre" })).rejects.not.toMatchObject({ code: "INTROUVABLE" });
  });

  it("style global changé ensuite : la commande de la vidéo garde le sien", async () => {
    await ouvrirTout();
    await preparerVersion();
    const r = (await reglerVideoFacecam(VIDEO, { retouche: "soigne" })) as { versionId: string };
    await ecrireStyle(structuredClone(STYLE_NEUTRE), (await lireStyleCourant()).numero);
    expect((await version(r.versionId)).commande.styles.styleVerrouille?.visage.retouche).toBe("soigne");
  });

  it("la vue dit les valeurs, les champs ouverts et les derniers choix", async () => {
    await ouvrirTout();
    await preparerVersion();
    const v = await vueReglagesVideo(VIDEO);
    expect(v).toMatchObject({ valeurs: { niveauAnimation: "equilibre", retouche: "naturel", placeSousTitres: "bas", formats: ["9:16"], rythmeCoupes: "actuel", profilSon: "actuel" }, ouverts: ["niveauAnimation", "retouche", "placeSousTitres", "formats"], possible: true });
  });
});

describe("X-22d · preparerReglages, le chemin commun avec l'aperçu", () => {
  it("rend les changements, les styles et les entrées sans rien écrire", async () => {
    await ouvrirTout();
    await preparerVersion();
    const avant = [(await versions()).length, (await travaux()).length, (await lireStyleCourant()).numero];
    const r = await preparerReglages(VIDEO, { retouche: "soigne" });
    expect(r).toMatchObject({ changes: { retouche: "soigne" }, phrase: "Visage : soigné." });
    expect("styles" in r && r.styles.styleVerrouille?.visage.retouche).toBe("soigne");
    expect("entrees" in r && typeof r.entrees).toBe("object");
    expect([(await versions()).length, (await travaux()).length, (await lireStyleCourant()).numero]).toEqual(avant);
  });
  it("mêmes valeurs, ou un geste sur « mon style » seul : rien", async () => {
    await ouvrirTout();
    await preparerVersion();
    expect(await preparerReglages(VIDEO, {})).toEqual({ rien: true });
    expect(await preparerReglages(VIDEO, { garderPourMesVideos: true, numeroLu: (await lireStyleCourant()).numero })).toEqual({ rien: true });
  });
  it("mêmes erreurs par champ que « Faire la vidéo »", async () => {
    await preparerVersion();
    const faux = { retouche: "faux", inconnu: 1 };
    const attendu = await reglerVideoFacecam(VIDEO, faux).catch((e: Error) => e.message);
    await expect(preparerReglages(VIDEO, faux)).rejects.toMatchObject({ message: attendu });
  });
  it("sans session : refus", async () => {
    await preparerVersion();
    reinitialiserRequete();
    await expect(preparerReglages(VIDEO, { retouche: "soigne" })).rejects.toThrow();
  });
});

describe("D-20a · choix faits avant l'envoi", () => {
  const video = async () => (await depots().videos.obtenir(VIDEO))!;

  it("appliqués en dernier, origine « video », sur les seuls champs ouverts", async () => {
    await ouvrirTout();
    await depots().videos.modifier(VIDEO, { entrees: { facecamReglages: { retouche: "soigne", placeSousTitres: "milieu", niveauAnimation: "sobre" } }, styles: { dosageMotion: "dynamique" } } as Partial<Video>);
    const s = await figerStylePourVideo(await video());
    expect([s.styleVerrouille.visage.retouche, s.styleVerrouille.sousTitres.position, s.styleVerrouille.animation.niveauParDefaut]).toEqual(["soigne", "milieu", "sobre"]);
    expect(s.styleOrigine["visage.retouche"]).toBe("video");
  });

  it("champ fermé ou illisible : ignoré, jamais une erreur", async () => {
    await depots().videos.modifier(VIDEO, { entrees: { facecamReglages: { retouche: "soigne", niveauAnimation: "max", placeSousTitres: "milieu" } } } as Partial<Video>);
    const s = await figerStylePourVideo(await video());
    expect(s.styleVerrouille).toEqual(STYLE_NEUTRE);
  });
});

describe("D-20a · réception", () => {
  let envois = 0;
  const envoyer = async (reglages: unknown) => {
    const { varianteId } = await creerVersionFacecamDepuisTexte(`Aujourd'hui je vous montre une chose simple, essai ${++envois}.`);
    const t = new Date().toISOString();
    const id = `f-prise-${envois}`;
    await depots().fichiers.enregistrer({ id, cleStockage: `studio/essai/${id}.mov`, nom: `${id}.mov`, mime: "video/quicktime", taille: 1_000_000, dureeSec: 30, origine: "envoi", statut: "pret", creeLe: t, modifieLe: t } as never);
    return recevoirVideoFacecam(varianteId, id, 30, undefined, reglages);
  };

  it("réglages illisibles : vidéo reçue ; réglages lisibles : rangés sur la vidéo", async () => {
    const r = await envoyer("n'importe quoi");
    expect(r.videoId).toBeTruthy();
    expect((await depots().videos.obtenir(r.videoId))!.entrees).not.toHaveProperty("facecamReglages");
    const r2 = await envoyer({ niveauAnimation: "sobre", formats: ["1:1"], dents: "claire" });
    const v = (await depots().videos.obtenir(r2.videoId))!;
    expect(v.entrees).toMatchObject({ facecamReglages: { niveauAnimation: "sobre", formats: ["9:16", "1:1"] }, facecamFormats: { ratios: ["1:1"] } });
    expect([v.styles.dosageMotion, v.ratios]).toEqual(["sobre", ["9:16", "1:1"]]);
  });
});

describe("D-20b · A-11c : le rythme choisi à l'écran relance les coupes", () => {
  it("réglage allumé et coupe au creux : la version suivante porte le rythme, et ses coupes sont à refaire", async () => {
    const { partiesARefaire, signatureMontage } = await import("@/moteurs/montage-facecam/retouche");
    const s: StyleVerrouille = structuredClone(STYLE_NEUTRE);
    s.coupes.coupeAuCreux = true;
    await ecrireStyle(s, (await lireStyleCourant()).numero);
    await ecrireParametre("facecam.recalculCoupes", true);
    const parent = await preparerVersion();
    const r = (await reglerVideoFacecam(VIDEO, { rythmeCoupes: "serre" })) as { versionId: string };
    const [avant, apres] = [(await version(parent)).commande, (await version(r.versionId)).commande];
    expect(apres.styles.styleVerrouille?.coupes.rythmeCoupes).toBe("serre");
    const signature = (c: typeof avant) => signatureMontage(c.entrees ?? {}, c.styles.styleVerrouille);
    expect([...partiesARefaire(signature(avant), signature(apres), { recalculCoupes: true })]).toContain("coupes");
  });

  it("réglage éteint : le rythme est refusé, rien n'est créé", async () => {
    await preparerVersion();
    const n = (await versions()).length;
    await expect(reglerVideoFacecam(VIDEO, { rythmeCoupes: "serre" })).rejects.toThrow("Pas encore possible.");
    expect((await versions()).length).toBe(n);
  });
});
