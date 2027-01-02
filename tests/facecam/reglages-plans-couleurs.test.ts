/**
 * Fiche D-20c : rythme des plans, couleurs et fluidité parmi les réglages d'une vidéo.
 * Dépôts en mémoire, moteur et aligneur simulés, aucun réseau.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { OutilsMontage } from "@/briques/composition/montage";
import { STYLE_NEUTRE, type StyleVerrouille } from "@/domaine/facecam-style";
import { couleurDeLAmbiance, appliquerReglages, champsOuverts, CHAMPS, lireReglages, phraseReglages } from "@/domaine/reglages-facecam-ecran";
import type { CommandeFabrication, Travail, Video } from "@/domaine/types";
import { creerFacecamSimule } from "@/fournisseurs/facecam";
import { creerServiceRenduSimule } from "@/fournisseurs/simulation/rendu";
import type { DependancesChaine } from "@/moteurs/montage-facecam/chaine";
import { creerMoteurMontageFacecam } from "@/moteurs/montage-facecam";
import { RECETTE_COMPOSITION_FACECAM } from "@/moteurs/montage-facecam/habillage";
import { rythmeFacecam } from "@/moteurs/montage-facecam/rythme";
import { partiesARefaire, signatureMontage } from "@/moteurs/montage-facecam/retouche";
import { realiser } from "@/briques/realisation";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande, lancerRetouche } = await import("@/services/fabrication");
const { ecrireStyle, figerStylePourVideo, lireStyleCourant } = await import("@/services/style-facecam");
const { reglerVideoFacecam, vueReglagesVideo } = await import("@/services/monteur-facecam");

const MDP = "essai-plans-couleurs";
const VIDEO = "v-04";
const DOUX = "lut-axion-doux";
const NATUREL = "lut-axion-naturel";

const style = (x: (s: StyleVerrouille) => void = () => {}): StyleVerrouille => {
  const s = structuredClone(STYLE_NEUTRE);
  x(s);
  return s;
};
const tout = (s: StyleVerrouille) => {
  s.plans.auBonMoment = true;
  s.couleurs = { lutId: NATUREL, intensite: 40 };
  s.sortie.cadence = "comme-le-film";
};
const ouvrirTout = async () => ecrireStyle(style(tout), (await lireStyleCourant()).numero);

const version = async (id: string) => (await depots().versions.obtenir(id))!;
const versions = async () => depots().versions.lister((v) => v.videoId === VIDEO);
const travaux = async () => depots().travaux.lister((t) => t.cibleId === VIDEO);

async function preparerVersion(changer: (c: CommandeFabrication) => void = () => {}) {
  const c = await construireCommande(VIDEO);
  changer(c);
  const base = { id: "ver-d20c", videoId: VIDEO, numero: 90, statut: "prete" as const, choisie: true, commande: c, creeLe: new Date().toISOString(), majLe: new Date().toISOString() };
  await depots().versions.enregistrer(base as never);
  await depots().videos.modifier(VIDEO, { versionChoisieId: base.id, statut: "prete" });
  return c;
}

const regler = async (changements: Record<string, unknown>) => {
  const r = (await reglerVideoFacecam(VIDEO, changements)) as { versionId: string; phrase: string };
  return { ...r, commande: (await version(r.versionId)).commande };
};

const daccord = (c: CommandeFabrication) => {
  const s = c.styles.styleVerrouille!;
  expect([c.styles.lut?.id, c.styles.lut?.intensite]).toEqual([s.couleurs.lutId, s.couleurs.intensite]);
};

/** La demande de passe image que la chaîne envoie pour les couleurs d'une commande. */
async function demandeDePasse(c: CommandeFabrication): Promise<Record<string, unknown>> {
  let t = 0;
  const rendu = creerServiceRenduSimule(() => (t += 6_000));
  const habillage: OutilsMontage = {
    rendu: () => ({ soumettre: async (d) => rendu.soumettre(d), etat: (id) => rendu.etat(id) }),
    recette: RECETTE_COMPOSITION_FACECAM,
    signer: async (lectures, depotsR2) => ({ lectures: Object.fromEntries(Object.entries(lectures).map(([n, cle]) => [n, `https://r2.exemple/lire/${cle}`])), depots: Object.fromEntries(depotsR2.map((d) => [d.cle, `https://r2.exemple/deposer/${d.cle}`])) }),
    cle: (cmd, nom) => `facecam/${cmd.videoId}/${nom}`,
  };
  const TEXTE = "Bonjour à tous. Aujourd'hui je vous montre une chose simple qui prend peu de temps.";
  const faux = creerFacecamSimule();
  const envois: Record<string, unknown>[] = [];
  const deps: DependancesChaine = {
    facecam: {
      ...faux,
      mode: "reel",
      soumettre: (route, d) => {
        const p = (d as { parametres?: { etape?: string } }).parametres;
        if (route === "image" && p?.etape === "passe") envois.push(d as never);
        return faux.soumettre(route, route === "transcrire" ? { ...d, parametres: { ...d.parametres, texte: TEXTE } } : d);
      },
    },
    habillage,
    lireJsonGz: async () => null,
    monteur: async ({ entrees }) => ({ cartes: [], entrees: { facecam: entrees.facecam } }),
  };
  const moteur = creerMoteurMontageFacecam({ chaine: () => deps });
  const essai = {
    videoId: "v-fc", formatId: "facecam", moteurId: "montage-facecam", ratios: ["9:16"], dureeCibleSec: 60,
    script: { blocs: [], texteComplet: TEXTE }, distribution: [{ role: "Face caméra", source: "rush" }],
    prises: [{ id: "p1", partie: "version", cle: "studio/prod/rush/v-fc/prise-1.mov", mime: "video/quicktime", dureeSec: 60, segmentIds: [] }],
    briques: { etalonnage: true, "sous-titres": true, "mention-ia": false }, entrees: {}, reglages: {}, plans: [], prononciations: [],
    sousTitres: { base: "simple", intensite: "equilibre" },
    styles: c.styles, medias: c.medias,
  } as unknown as CommandeFabrication;
  let travail: Travail = await moteur.lancer(essai, { travailId: "t-1", versionId: "ver-1", titre: "Essai", maintenant: 0 });
  for (let i = 0; i < 40 && !envois.length; i++) ({ travail } = await moteur.avancer(travail, essai, 1_000 * i));
  expect(envois.length).toBeGreaterThan(0);
  return envois[0];
}

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});

beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  await depots().videos.modifier(VIDEO, { formatId: "facecam", styles: {}, entrees: {}, briquesCoupees: [], ratios: ["9:16"], estDemo: true } as Partial<Video>);
});

describe("D-20c · schéma", () => {
  it("les trois champs sont sous « Plus de choix » ; trois réglages restent visibles dehors", () => {
    for (const cle of ["rythmePlans", "look", "cadence"]) expect(CHAMPS.find((c) => c.cle === cle)!.visible).toBe("plus");
    expect(CHAMPS.filter((c) => c.visible === "toujours")).toHaveLength(3);
  });

  it("valeurs lues par liste fermée", () => {
    expect(lireReglages({ rythmePlans: "un-seul", look: "aucune", cadence: "comme-le-film" })).toEqual({ valeurs: { rythmePlans: "un-seul", look: "aucune", cadence: "comme-le-film" }, erreurs: {} });
    expect(lireReglages({ rythmePlans: "fou", look: "cinema", cadence: 60 })).toEqual({ valeurs: {}, erreurs: { rythmePlans: "Valeur non permise.", look: "Valeur non permise.", cadence: "Valeur non permise." } });
  });

  it("ouverts seulement avec l'interrupteur du style courant", () => {
    expect(champsOuverts({ style: style(), reglages: {} })).toEqual(["formats"]);
    expect(champsOuverts({ style: style(tout), reglages: {} })).toEqual(["formats", "rythmePlans", "look", "cadence"]);
  });

  it("la couleur : « Aucune » est la LUT « aucune », la cible est gardée, un étalonnage coupé reste coupé", () => {
    const actuelle = { id: NATUREL, nom: "Axion naturel", intensite: 60, cible: ["personnage" as const] };
    expect(couleurDeLAmbiance("aucune", actuelle)).toMatchObject({ id: "aucune", intensite: 40, cible: ["personnage"] });
    expect(couleurDeLAmbiance("interieur", actuelle)).toMatchObject({ id: DOUX, intensite: 40, cible: ["personnage"] });
    expect(couleurDeLAmbiance("interieur", null)).toBeNull();
    const coupe = { lut: null };
    expect(appliquerReglages({ styles: coupe, valeurs: { look: "interieur" }, courant: style(tout) })).toBe(coupe);
  });

  it("la phrase dit les valeurs", () => {
    expect(phraseReglages({ rythmePlans: "vif", look: "interieur", cadence: "comme-le-film" })).toBe("Plans : vif ; couleurs : intérieur ; fluidité : comme le film.");
    expect(phraseReglages({ rythmePlans: "un-seul", cadence: 30 })).toBe("Plans : un seul plan ; fluidité : 30 images par seconde.");
  });
});

describe("D-20c · couleurs d'une vidéo", () => {
  it("« Intérieur » : la demande de passe porte le fichier de la couleur, à 40", async () => {
    await ouvrirTout();
    await preparerVersion();
    const r = await regler({ look: "interieur" });
    daccord(r.commande);
    expect(r.phrase).toBe("Couleurs : intérieur. L'image entière est refaite, comptez plusieurs minutes.");
    const passe = await demandeDePasse(r.commande);
    const lut = (passe.parametres as { lut?: { adresse: string; intensite: number } }).lut;
    expect(lut?.adresse).toContain("axion-buffer-doux.cube");
    expect(lut?.intensite).toBe(40);
  });

  it("« Aucune » : aucune couleur dans la demande", async () => {
    await ouvrirTout();
    await preparerVersion();
    const r = await regler({ look: "aucune" });
    daccord(r.commande);
    const passe = await demandeDePasse(r.commande);
    expect(JSON.stringify(passe)).not.toContain(".cube");
  });

  it("la couleur reste à la retouche suivante, fichier compris", async () => {
    await ouvrirTout();
    await preparerVersion();
    const doux = await regler({ look: "interieur" });
    await depots().versions.modifier(doux.versionId, { statut: "prete" });
    await depots().videos.modifier(VIDEO, { versionChoisieId: doux.versionId, statut: "prete" });
    const r = await lancerRetouche(VIDEO, [], "un mot corrigé");
    const c = (await version((await depots().travaux.obtenir(r.travailId))!.versionId!)).commande;
    daccord(c);
    expect(c.medias?.[DOUX]?.cle).toContain("axion-buffer-doux.cube");
  });

  it("une couleur archivée : refus par champ, rien n'est appliqué", async () => {
    await ouvrirTout();
    await preparerVersion();
    await depots().elements.modifier(DOUX, { archiveLe: new Date().toISOString() });
    const n = (await versions()).length;
    await expect(reglerVideoFacecam(VIDEO, { look: "interieur", rythmePlans: "vif" })).rejects.toMatchObject({ code: "REGLAGES_INVALIDES", message: "Couleurs : Cette couleur n'est plus disponible." });
    expect((await versions()).length).toBe(n);
  });

  it("étalonnage coupé sur la vidéo : refus", async () => {
    await ouvrirTout();
    await preparerVersion((c) => (c.styles.lut = null));
    await expect(reglerVideoFacecam(VIDEO, { look: "interieur" })).rejects.toMatchObject({ code: "REGLAGES_INVALIDES" });
  });

  it("étalonnage coupé avant l'envoi : la couleur choisie ne s'écrit ni au style ni à l'image", async () => {
    await ouvrirTout();
    await depots().videos.modifier(VIDEO, { briquesCoupees: ["etalonnage"], entrees: { facecamReglages: { look: "interieur", cadence: 30 } } } as Partial<Video>);
    const c = await construireCommande(VIDEO);
    expect(c.styles.lut).toBeNull();
    const s = c.styles.styleVerrouille!;
    expect([s.couleurs.lutId, c.styles.styleOrigine?.["couleurs.lutId"] === "video", s.sortie.cadence]).toEqual([NATUREL, false, 30]);
  });

  it("choisie avant l'envoi : le style et la couleur de la commande disent la même chose", async () => {
    await ouvrirTout();
    await depots().videos.modifier(VIDEO, { entrees: { facecamReglages: { look: "interieur", rythmePlans: "vif", cadence: 30 } } } as Partial<Video>);
    const c = await construireCommande(VIDEO);
    daccord(c);
    expect([c.styles.lut?.id, c.styles.lut?.intensite, c.medias?.[DOUX]?.cle.includes("doux")]).toEqual([DOUX, 40, true]);
    const s = await figerStylePourVideo((await depots().videos.obtenir(VIDEO))!);
    expect([s.styleVerrouille.plans.densite, s.styleVerrouille.sortie.cadence, s.styleOrigine["plans.densite"]]).toEqual(["vif", 30, "video"]);
  });

  it("le conseil d'ambiance vient du mur mesuré ; sans mesure, aucun", async () => {
    await ouvrirTout();
    await preparerVersion();
    expect(await vueReglagesVideo(VIDEO)).not.toHaveProperty("conseilAmbiance");
    await depots().versions.modifier("ver-d20c", { projetMontage: { lookMesure: { peauLab: [60, 12, 16], murLab: [80, 0, 12] } } } as never);
    expect(await vueReglagesVideo(VIDEO)).toMatchObject({ conseilAmbiance: "interieur", valeurs: { rythmePlans: "normal", look: "exterieur", cadence: "comme-le-film" }, ouverts: expect.arrayContaining(["rythmePlans", "look", "cadence"]) });
  });
});

describe("D-20c · plans et fluidité", () => {
  it("sans l'interrupteur des plans : champ caché et refusé", async () => {
    await preparerVersion();
    const n = (await versions()).length;
    expect((await vueReglagesVideo(VIDEO)).ouverts).not.toContain("rythmePlans");
    await expect(reglerVideoFacecam(VIDEO, { rythmePlans: "vif" })).rejects.toMatchObject({ code: "REGLAGES_INVALIDES" });
    expect((await versions()).length).toBe(n);
  });

  it("fluidité non allumée : champ caché et refusé", async () => {
    await preparerVersion();
    expect((await vueReglagesVideo(VIDEO)).ouverts).not.toContain("cadence");
    expect((await vueReglagesVideo(VIDEO)).valeurs).not.toHaveProperty("cadence");
    await expect(reglerVideoFacecam(VIDEO, { cadence: 30 })).rejects.toMatchObject({ code: "REGLAGES_INVALIDES" });
  });

  it("« Un seul plan » : une seule taille dans les plans", async () => {
    await ouvrirTout();
    await preparerVersion();
    const r = await regler({ rythmePlans: "un-seul" });
    expect(r.commande.styles.styleVerrouille?.plans).toMatchObject({ plusieurs: false, auBonMoment: true });
    const mots = Array.from({ length: 60 }, (_, i) => ({ mot: i % 7 === 6 ? "fin." : "mot", debutSec: i * 0.5, finSec: i * 0.5 + 0.4 }));
    const regles = (await rythmeFacecam(r.commande, mots, 30, "9:16", { lire: async () => null })).plans;
    const montage = realiser({ gardes: [{ debutSec: 0, finSec: 30 }], mots, source: { largeur: 1080, hauteur: 1920 }, regles });
    expect([...new Set(montage.plans.map((p) => p.taille))]).toEqual([100]);
  });

  it("changer les plans ne refait pas l'image", async () => {
    await ouvrirTout();
    const avant = await preparerVersion();
    const apres = await regler({ rythmePlans: "vif" });
    const signature = (c: CommandeFabrication) => signatureMontage(c.entrees, c.styles.styleVerrouille);
    expect([...partiesARefaire(signature(avant), signature(apres.commande))].sort()).toEqual(["habillage", "plans"]);
  });

  it("une prise à 25 et « 30 » choisi : permis, sans promesse", async () => {
    await ouvrirTout();
    await preparerVersion();
    await depots().versions.modifier("ver-d20c", { projetMontage: { moteur: "montage-facecam", reprise: { version: 1, travaux: { visages: { resultat: { cadenceNominale: 25 } } }, motsImportants: { source: "script", emphase: [] } } } } as never);
    expect((await regler({ cadence: 30 })).phrase).toBe("Fluidité : 30 images par seconde. L'image entière est refaite, comptez plusieurs minutes. Votre film est à 25 : 30 ne le rendra pas plus fluide.");
  });

  it("trois changements : une version, un travail ; le style enregistré ne bouge pas, la vidéo suivante propose", async () => {
    await ouvrirTout();
    await preparerVersion();
    const enregistre = await lireStyleCourant();
    const n = [(await versions()).length, (await travaux()).length];
    const r = await regler({ rythmePlans: "calme", look: "interieur", cadence: 25 });
    expect([(await versions()).length, (await travaux()).length]).toEqual([n[0] + 1, n[1] + 1]);
    expect(await lireStyleCourant()).toEqual(enregistre);
    expect(r.commande.styles.styleOrigine).toMatchObject({ "plans.densite": "video", "couleurs.lutId": "video", "sortie.cadence": "video" });
    await depots().versions.modifier(r.versionId, { statut: "prete" });
    await depots().videos.modifier(VIDEO, { versionChoisieId: r.versionId });
    const autre = (await depots().videos.lister((v) => v.id !== VIDEO))[0];
    await depots().videos.modifier(autre.id, { formatId: "facecam", versionChoisieId: "ver-autre", creeLe: "2000-01-01T00:00:00.000Z" } as Partial<Video>);
    const c = await construireCommande(VIDEO);
    await depots().versions.enregistrer({ ...(await version(r.versionId)), id: "ver-autre", videoId: autre.id, commande: c } as never);
    expect((await vueReglagesVideo(autre.id)).derniers).toMatchObject({ rythmePlans: "calme", look: "interieur", cadence: 25 });
    expect(c.styles.styleVerrouille?.plans.densite).toBe("normal");
  });
});

describe("D-20c · les autres générateurs ne bougent pas", () => {
  it.each(["avocat", "cas-concret"])("%s : une retouche sans `styles` garde la commande à l'identique", async (formatId) => {
    await depots().videos.modifier(VIDEO, { formatId, entrees: {} } as Partial<Video>);
    const avant = await preparerVersion();
    const r = await lancerRetouche(VIDEO, [], "sans option");
    const apres = (await version((await depots().travaux.obtenir(r.travailId))!.versionId!)).commande;
    expect([JSON.stringify(apres.styles), JSON.stringify(apres.medias)]).toEqual([JSON.stringify(avant.styles), JSON.stringify(avant.medias)]);
  });
});
