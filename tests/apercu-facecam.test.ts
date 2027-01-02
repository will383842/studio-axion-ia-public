/**
 * X-22e : lancer, arrêter, retrouver l'aperçu d'une retouche, sans que la vraie vidéo bouge. Vrai moteur face caméra,
 * fournisseurs simulés, dépôt en mémoire : aucun réseau, aucun appel payant.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandeFabrication, Travail } from "@/domaine/types";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "./helpers/next-mocks";
import { preparerMotDePasse } from "./helpers/g1a";
import { creerFacecamSimule } from "@/fournisseurs/facecam";
import { creerServiceRenduSimule } from "@/fournisseurs/simulation/rendu";
import type { OutilsMontage } from "@/briques/composition/montage";
import type { DependancesChaine } from "@/moteurs/montage-facecam/chaine";
import { creerMoteurMontageFacecam } from "@/moteurs/montage-facecam";
import { RECETTE_COMPOSITION_FACECAM } from "@/moteurs/montage-facecam/habillage";
import { cartesDesPassages } from "@/moteurs/montage-facecam/raccords";
import type { PassageMonteur } from "@/moteurs/montage-facecam/monteur";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
const h = vi.hoisted(() => ({ banc: null as unknown as { moteur: unknown }, capacite: true }));
vi.mock("@/moteurs", async (original) => ({ ...(await original<typeof import("@/moteurs")>()), moteurDeCommande: () => h.banc.moteur }));
vi.mock("@/services/capacites-conteneurs", async (original) => ({
  ...(await original<typeof import("@/services/capacites-conteneurs")>()),
  capaciteDisponible: async () => (h.capacite ? { etat: "disponible" } : { etat: "absente", raison: "x" }),
}));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const apercu = await import("@/services/apercu-facecam");
const travaux = await import("@/services/travaux");
const { ecrireParametre } = await import("@/services/_commun");

const TEXTE = "Bonjour à tous. Aujourd'hui je vous parle de la formation. Beaucoup de dirigeants pensent que l'intelligence artificielle est réservée aux grands groupes. C'est faux. Avec un financement, la formation peut être prise en charge.";
const LISTE = { id: "pas-1", type: "ecran-partage", debutSec: 4, finSec: 9, origine: "demande", ancre: { debutPriseSec: 4, finPriseSec: 9 }, operation: { type: "ajouterCarte", debutMot: 8, finMot: 18, modele: "liste", textes: ["Trois raisons", "Gagner du temps", "Former l'équipe", "Financement"], html: null, disposition: "ecran-partage", description: "Les trois raisons", animationGardeeId: null } };

function commandeFacecam(videoId: string): CommandeFabrication {
  return {
    videoId,
    formatId: "facecam",
    moteurId: "montage-facecam",
    ratios: ["9:16"],
    dureeCibleSec: 60,
    script: { blocs: [], texteComplet: TEXTE },
    distribution: [{ role: "Face caméra", source: "rush" }],
    prises: [{ id: "p1", partie: "version", cle: "studio/prod/rush/v-fc/prise-1.mov", mime: "video/quicktime", dureeSec: 60, segmentIds: [] }],
    briques: { etalonnage: true, "sous-titres": true, "mention-ia": false },
    styles: { lut: null },
    entrees: { facecam: { passages: [LISTE] } },
    reglages: {},
    plans: [],
    prononciations: [],
    sousTitres: { base: "simple", intensite: "equilibre" },
  } as unknown as CommandeFabrication;
}

function bancFacecam() {
  const facecam = creerFacecamSimule();
  const reel: DependancesChaine["facecam"] = { ...facecam, mode: "reel", soumettre: (route, d) => facecam.soumettre(route, route === "transcrire" ? { ...d, parametres: { ...d.parametres, texte: TEXTE } } : d) };
  let t = 0;
  const rendu = creerServiceRenduSimule(() => (t += 6_000));
  const outils: OutilsMontage = {
    rendu: () => ({
      soumettre: async (d) => rendu.soumettre(d),
      etat: async (id) => {
        return rendu.etat(id);
      },
    }),
    recette: RECETTE_COMPOSITION_FACECAM,
    signer: async (lectures, depots) => ({ lectures: Object.fromEntries(Object.entries(lectures).map(([n, c]) => [n, `https://r2.exemple/lire/${c}`])), depots: Object.fromEntries(depots.map((d) => [d.cle, `https://r2.exemple/deposer/${d.cle}`])) }),
    cle: (c, nom) => `facecam/${c.videoId}/${nom}`,
  };
  const relire = vi.fn(async () => null);
  const planScenes = vi.fn(async () => undefined);
  const effetsRealistes = vi.fn(async () => []);
  const multicamera = vi.fn(async () => null);
  const monteur = vi.fn(async ({ entrees }: { entrees: Record<string, unknown> }) => ({ cartes: cartesDesPassages(((entrees.facecam as { passages: PassageMonteur[] }).passages ?? []) as PassageMonteur[]), entrees: { facecam: entrees.facecam } }));
  const deps: DependancesChaine = {
    facecam: reel,
    habillage: outils,
    animation: { appeler: async () => ({ ok: false as const, message: "indisponible" }) },
    lireJsonGz: async (cle) => (cle.includes("transcription") ? { mots: TEXTE.split(/\s+/).map((mot, i) => ({ mot, debutSec: i * 0.4, finSec: i * 0.4 + 0.35 })) } : null),
    monteur,
    relire,
    planScenes,
    effetsRealistes,
    multicamera,
  };
  const moteur = creerMoteurMontageFacecam({ chaine: () => deps });
  /** La première version, fabriquée par le vrai moteur : son projet de montage porte la reprise. */
  async function fabriquer(c: CommandeFabrication) {
    let travail: Travail = await moteur.lancer(c, { travailId: "t-1", versionId: "ver-ap", titre: "Essai", maintenant: 0 });
    let resultat;
    for (let i = 0; i < 80 && !resultat && travail.statut !== "echec"; i++) ({ travail, resultat } = await moteur.avancer(travail, c, 1_000 * i));
    return resultat!.projetMontage;
  }
  return { relire, planScenes, effetsRealistes, multicamera, monteur, moteur, fabriquer };
}
type Banc = ReturnType<typeof bancFacecam>;

const MDP = "essai-apercu-rapide";
const VIDEO = "v-04";
const NOW = "2026-11-08T10:00:00.000Z";
const d = () => depots();
/** Une retouche qui ne refait que l'habillage. */
const HABILLAGE = (carte = "c1") => ({ facecamMonteur: { cartesAutoRetirees: [carte] } });

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});

let banc: Banc;
let commande: CommandeFabrication;

beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  h.capacite = true;
  h.banc = banc = bancFacecam();
  commande = commandeFacecam(VIDEO);
  const projetMontage = await banc.fabriquer(commande);
  // Seuls les appels de l'aperçu comptent ensuite.
  for (const f of [banc.relire, banc.planScenes, banc.effetsRealistes, banc.multicamera, banc.monteur]) f.mockClear();
  await d().videos.modifier(VIDEO, { formatId: "facecam", statut: "prete", etapeEditoriale: "publiee", versionChoisieId: "ver-ap", estDemo: false, origineVideo: undefined, corbeilleLe: undefined, noteQualite: 71, entrees: commande.entrees, styles: {}, ratios: ["9:16"] } as never);
  for (const v of await d().versions.lister((v) => v.videoId === VIDEO)) await d().versions.modifier(v.id, { choisie: false });
  await d().versions.enregistrer({ id: "ver-ap", videoId: VIDEO, numero: 90, statut: "prete", choisie: true, commande, projetMontage, numeroSuivi: 12, coutReel: { centimes: 0, devise: "EUR" }, creeLe: NOW, modifieLe: NOW } as never);
  await ecrireParametre("facecam.apercuRapide", true);
});

const versionsMaquette = () => d().versions.lister((v) => v.videoId === VIDEO && v.statut === "maquette");
const actifs = () => d().travaux.lister((t) => t.cibleId === VIDEO && (t.statut === "en_file" || t.statut === "en_cours"));
const sesNotifications = () => d().notifications.lister((n) => n.lien === `/videos/${VIDEO}`);
const photo = async () => {
  const v = (await d().videos.obtenir(VIDEO))!;
  return [v.versionChoisieId, v.statut, v.etapeEditoriale, v.entrees, v.noteQualite, v.miniatureChoisieId ?? null, v.styles, v.ratios];
};

/** La boucle de fond, pour les seuls travaux de la vidéo. */
async function avancerJusquAuBout() {
  const base = Date.now();
  for (let i = 1; i < 80 && (await actifs()).length; i++) {
    for (const lu of await travaux.lireTravauxAAvancer(base + i * 1000)) {
      if (lu.travail.cibleId !== VIDEO) continue;
      await travaux.ecrireAvancement(lu, await banc.moteur.avancer(lu.travail, lu.commande, base + i * 1000));
    }
  }
}

describe("apercuPossible", () => {
  it("possible sur une vidéo prête ; éteint, première vidéo, capacité absente : non, avec la raison", async () => {
    expect(await apercu.apercuPossible(VIDEO)).toEqual({ possible: true });
    await d().versions.modifier("ver-ap", { statut: "en_fabrication" });
    expect(await apercu.apercuPossible(VIDEO)).toEqual({ possible: false, raison: "Le premier montage part en entier." });
    await d().versions.modifier("ver-ap", { statut: "prete" });
    h.capacite = false;
    expect((await apercu.apercuPossible(VIDEO)).possible).toBe(false);
    h.capacite = true;
    await ecrireParametre("facecam.apercuRapide", false);
    expect((await apercu.apercuPossible(VIDEO)).possible).toBe(false);
  });
});

describe("lancerApercu : refus, rien n'est créé", () => {
  const rien = async (refus: Promise<unknown>, message: RegExp) => {
    await expect(refus).rejects.toMatchObject({ message: expect.stringMatching(message) });
    expect(await versionsMaquette()).toHaveLength(0);
    expect(await actifs()).toHaveLength(0);
    expect((await d().videos.obtenir(VIDEO))?.versionChoisieId).toBe("ver-ap");
  };
  const lancer = () => apercu.lancerApercu(VIDEO, { entrees: HABILLAGE() });

  it("réglage éteint", async () => {
    await ecrireParametre("facecam.apercuRapide", false);
    await rien(lancer(), /Pas encore possible/);
  });
  it("sans session", async () => {
    reinitialiserRequete();
    await expect(lancer()).rejects.toThrow();
    expect(await versionsMaquette()).toHaveLength(0);
  });
  it.each([
    ["démonstration", { estDemo: true }],
    ["importée", { origineVideo: "importee" }],
    ["autre format", { formatId: "avocat" }],
    ["corbeille", { corbeilleLe: NOW }],
    ["pas prête", { statut: "en_fabrication" }],
  ])("vidéo %s", async (_, change) => {
    await d().videos.modifier(VIDEO, change as never);
    if ("formatId" in change) await d().versions.modifier("ver-ap", { commande: { ...commande, formatId: "avocat" } });
    await rien(lancer(), /./);
  });
  it("rien ne change", async () => rien(apercu.lancerApercu(VIDEO, {}), /rien n'a changé/));
  it("la retouche refait l'image (teint, visage, couleur)", async () => {
    await rien(apercu.lancerApercu(VIDEO, { styles: { ...commande.styles, styleVerrouille: structuredClone(STYLE_NEUTRE) } }), /seulement sur la vidéo finale/);
  });
  it("capacité absente", async () => {
    h.capacite = false;
    await rien(lancer(), /./);
  });
});

describe("lancerApercu", () => {
  it("une version maquette numéro 0 et un travail « aperçu » ; la vidéo ne bouge pas", async () => {
    const avant = await photo();
    const n = (await d().reservations.lister()).length;
    const r = await apercu.lancerApercu(VIDEO, { entrees: HABILLAGE() });
    const version = (await d().versions.obtenir(r.versionId))!;
    expect(version).toMatchObject({ statut: "maquette", numero: 0, choisie: false, parentVersionId: "ver-ap", travailId: r.travailId });
    expect([version.projetMontage, version.numeroSuivi]).toEqual([undefined, undefined]);
    expect(version.commande.entrees).toMatchObject({ facecamQualite: "apercu", ...HABILLAGE() });
    expect((await d().travaux.obtenir(r.travailId))?.type).toBe("apercu");
    expect((await d().reservations.lister()).length).toBe(n);
    expect(await photo()).toEqual(avant);
  });

  it("fini : prêt, adresse, vidéo identique, aucun appel au monteur ni effet payant, une notification", async () => {
    const avant = await photo();
    await apercu.lancerApercu(VIDEO, { entrees: HABILLAGE() });
    expect((await apercu.apercuDeLaVideo(VIDEO)).etat).toBe("en-file");
    await avancerJusquAuBout();
    const vue = await apercu.apercuDeLaVideo(VIDEO);
    expect(vue).toMatchObject({ etat: "pret", perime: false });
    expect(vue.adresse).toBeTruthy();
    expect(await photo()).toEqual(avant);
    expect([banc.relire.mock.calls.length, banc.planScenes.mock.calls.length, banc.effetsRealistes.mock.calls.length, banc.multicamera.mock.calls.length, banc.monteur.mock.calls.length]).toEqual([0, 0, 0, 0, 0]);
    expect((await sesNotifications()).map((x) => x.titre)).toEqual(["Votre aperçu est prêt"]);
  });

  it("une « Version 0 » n'apparaît nulle part", async () => {
    const { versionsDeLaVideo } = await import("@/services/versions-facecam");
    const avant = await versionsDeLaVideo(VIDEO);
    await apercu.lancerApercu(VIDEO, { entrees: HABILLAGE() });
    await avancerJusquAuBout();
    expect(await versionsDeLaVideo(VIDEO)).toEqual(avant);
    const { prochainNumero } = await import("@/services/fabrication");
    expect(await prochainNumero(VIDEO)).toBe(91);
  });

  it("double envoi de la même retouche : un seul travail, rendu aux deux", async () => {
    const [a, b] = await Promise.all([apercu.lancerApercu(VIDEO, { entrees: HABILLAGE() }), apercu.lancerApercu(VIDEO, { entrees: HABILLAGE() })]);
    expect(b.travailId).toBe(a.travailId);
    expect(await versionsMaquette()).toHaveLength(1);
  });

  it("le second arrête le premier", async () => {
    const a = await apercu.lancerApercu(VIDEO, { entrees: HABILLAGE() });
    const b = await apercu.lancerApercu(VIDEO, { entrees: HABILLAGE("c2") });
    expect((await d().travaux.obtenir(a.travailId))?.statut).toBe("annule");
    expect((await actifs()).map((t: Travail) => t.id)).toEqual([b.travailId]);
  });
});

describe("annulerApercu", () => {
  it("arrête le calcul ; la vidéo reste prête", async () => {
    const avant = await photo();
    const r = await apercu.lancerApercu(VIDEO, { entrees: HABILLAGE() });
    expect(await apercu.annulerApercu(VIDEO)).toEqual({ annule: true });
    expect((await d().travaux.obtenir(r.travailId))?.statut).toBe("annule");
    expect(await photo()).toEqual(avant);
    expect((await versionsMaquette()).map((v) => v.id)).toEqual([r.versionId]);
    expect((await apercu.apercuDeLaVideo(VIDEO)).etat).toBe("aucun");
  });
  it("aucun aperçu : rien, sans erreur", async () => expect(await apercu.annulerApercu(VIDEO)).toEqual({ annule: false }));
});

describe("apercuDeLaVideo", () => {
  it("le plus récent ; périmé si la version choisie ou les réglages ont changé ; éteint : aucun", async () => {
    await apercu.lancerApercu(VIDEO, { entrees: HABILLAGE() });
    await avancerJusquAuBout();
    await d().videos.modifier(VIDEO, { styles: { dosageMotion: "sobre" } } as never);
    expect((await apercu.apercuDeLaVideo(VIDEO)).perime).toBe(true);
    await d().videos.modifier(VIDEO, { styles: {}, versionChoisieId: "autre" } as never);
    expect((await apercu.apercuDeLaVideo(VIDEO)).perime).toBe(true);
    await ecrireParametre("facecam.apercuRapide", false);
    expect(await apercu.apercuDeLaVideo(VIDEO)).toEqual({ etat: "aucun", perime: false });
  });
  it("raté : « echec »", async () => {
    const r = await apercu.lancerApercu(VIDEO, { entrees: HABILLAGE() });
    await d().travaux.modifier(r.travailId, { statut: "echec" });
    expect((await apercu.apercuDeLaVideo(VIDEO)).etat).toBe("echec");
  });
});

describe("X-37 · l'animation témoin", () => {
  const animee = () => {
    const style = structuredClone(STYLE_NEUTRE);
    style.numero = 1;
    style.sortie.cadence = 30;
    style.animation.niveauParDefaut = "dynamique";
    return { ...commande, styles: { ...commande.styles, styleVerrouille: style }, entrees: { facecam: { passages: [] }, facecamAnimation: { etape: 1 } } } as unknown as CommandeFabrication;
  };
  beforeEach(async () => {
    const c = animee();
    const projetMontage = await banc.fabriquer(c);
    await d().versions.modifier("ver-ap", { commande: c, projetMontage });
    await ecrireParametre("facecam.animation.temoin", true);
  });
  const fini = async (travailId: string) => {
    await avancerJusquAuBout();
    return (await d().travaux.obtenir(travailId))!;
  };
  type Chaine = { animation?: { posees?: { id: string }[]; bloc?: unknown } };

  it("un des deux réglages éteint : pas proposé, refusé, et « Faire la vidéo » ne reprend rien", async () => {
    for (const cle of ["facecam.animation.temoin", "facecam.apercuRapide"]) {
      await ecrireParametre(cle, false);
      expect((await apercu.temoinPossible(VIDEO)).possible).toBe(false);
      await expect(apercu.lancerApercu(VIDEO, {}, { temoin: true })).rejects.toThrow("Pas encore possible.");
      expect(await apercu.repriseDuTemoin(VIDEO, "ver-ap", animee())).toEqual({});
      await ecrireParametre(cle, true);
    }
    expect(await versionsMaquette()).toHaveLength(0);
  });

  it("une version sans animation : rien à montrer", async () => {
    await d().versions.modifier("ver-ap", { commande });
    expect(await apercu.temoinPossible(VIDEO)).toEqual({ possible: false, raison: "Aucune animation n'est prévue dans cette vidéo." });
  });

  it("lancé sans rien changer : une maquette marquée, prête avec son animation ; la vidéo ne bouge pas", async () => {
    const avant = await photo();
    expect(await apercu.temoinPossible(VIDEO)).toEqual({ possible: true });
    const r = await apercu.lancerApercu(VIDEO, {}, { temoin: true });
    expect((await d().versions.obtenir(r.versionId))!.commande.entrees).toMatchObject({ facecamQualite: "apercu", facecamTemoin: { modelesEcartes: [] } });
    const t = await fini(r.travailId);
    expect([t.statut, (t.parametres?.chaine as Chaine).animation?.posees?.length]).toEqual(["termine", 1]);
    expect(await apercu.apercuDeLaVideo(VIDEO)).toMatchObject({ etat: "pret", temoin: true });
    expect(await apercu.choixDuTemoin(VIDEO)).toBeTruthy();
    expect(await photo()).toEqual(avant);
  });

  it("« Autre style » écarte le modèle montré, qui suit la vraie vidéo ; plus rien : la phrase", async () => {
    const a = await apercu.lancerApercu(VIDEO, {}, { temoin: true });
    const montre = ((await fini(a.travailId)).parametres!.chaine as Chaine).animation!.posees![0].id;
    let refus: Error | undefined;
    const vus = [montre];
    for (let i = 0; i < 8 && !refus; i++) {
      try {
        const b = await apercu.autreStyle(VIDEO);
        const id = ((await fini(b.travailId)).parametres!.chaine as Chaine).animation!.posees![0].id;
        expect(vus).not.toContain(id);
        vus.push(id);
      } catch (e) {
        refus = e as Error;
      }
    }
    expect(refus?.message).toBe("Je n'ai pas d'autre style pour cette phrase.");
    const reprise = await apercu.repriseDuTemoin(VIDEO, "ver-ap", animee());
    expect(reprise.facecamAnimationEcartes).toEqual(vus.slice(0, -1));
    const { lancerRetouche } = await import("@/services/fabrication");
    const { travailId } = await lancerRetouche(VIDEO, [], "Faire la vidéo", { entrees: { ...animee().entrees, ...HABILLAGE() } });
    const version = (await d().versions.lister((v) => v.travailId === travailId))[0];
    expect(version.commande.entrees?.facecamAnimationEcartes).toEqual(vus.slice(0, -1));
    expect(version.commande.entrees?.facecamTemoin).toBeUndefined();
  });

  it("le chat : trois phrases entières, sans Claude", async () => {
    const { ordreTemoin } = await import("@/moteurs/montage-facecam/monteur/ordres-montage");
    expect(["Montre-moi une animation d'abord.", "Annule l'animation témoin", "essaie un autre style", "essaie un autre style de sous-titres", "essaie un autre style ?"].map(ordreTemoin)).toEqual(["voir", "annuler", "autre-style", null, null]);
  });
});
