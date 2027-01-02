/**
 * X-22e : un travail « annexe » (format ajouté, aperçu) ne touche ni le statut, ni l'étape, ni la version choisie de la
 * vidéo. Les autres types gardent leurs écritures. Dépôt en mémoire, moteur doublé, aucun réseau.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Travail, TypeTravail } from "@/domaine/types";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "./helpers/next-mocks";
import { preparerMotDePasse } from "./helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { travailAnnexe } = await import("@/domaine/travail-annexe");
const travaux = await import("@/services/travaux");

const MDP = "essai-travaux-annexes";
const NOW = "2026-11-08T10:00:00.000Z";
const base = { creeLe: NOW, modifieLe: NOW };
const ZERO = { centimes: 0, devise: "EUR" } as const;
const FORMATS = ["avocat", "tableau-anime", "cas-concret"] as const;

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});
beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
});

const d = () => depots();
/** Celles de la vidéo semée (le dépôt d'essai en a déjà d'autres). */
const notifications = () => d().notifications.lister((n) => n.lien === "/videos/va");

/** Une vidéo publiée, sa version choisie et sa sortie, puis un second essai (version neuve) porté par un travail. */
async function semer(type: TypeTravail, formatId: string = "avocat") {
  await d().videos.enregistrer({ ...base, id: "va", titre: "Titre", formatId, versionChoisieId: "va-1", statut: "prete", etapeEditoriale: "publiee", noteQualite: 71, ratios: ["9:16"], entrees: { a: 1 }, styles: {}, distribution: [], coutReel: ZERO } as never);
  await d().versions.enregistrer({ ...base, id: "va-1", videoId: "va", numero: 1, statut: "prete", choisie: true, coutReel: ZERO, commande: { formatId } } as never);
  await d().versions.enregistrer({ ...base, id: "va-2", videoId: "va", numero: type === "apercu" ? 0 : 2, statut: type === "apercu" ? "maquette" : "en_fabrication", choisie: false, coutReel: ZERO, commande: { formatId }, travailId: "t" } as never);
  const t = { ...base, id: "t", type, cibleId: "va", versionId: "va-2", titre: "Titre", statut: "en_cours", etapes: [{ cle: "e", nom: "Étape", statut: "en_cours", dependDe: [] }], progression: 10, tentatives: 0, fournisseurUtilise: "essai" } as unknown as Travail;
  await d().travaux.enregistrer(t);
  return t;
}

const moteur = { id: "essai", capacites: {}, reessayer: async (t: Travail) => t, estimer: async () => ({ lignes: [], total: ZERO }), lignesPayees: async () => [] } as never;
const instantane = (travail: Travail) => ({ travail, commande: { formatId: "avocat" }, moteur }) as never;
const resultat = { sorties: [{ fichierCle: "facecam/va/apercu-v.mp4", vignetteCle: "facecam/va/apercu-v.jpg", ratio: "9:16", resolution: "1080x1920", dureeSec: 10, taille: 5 }], lignesReelles: [], noteQualite: 12, projetMontage: { marque: "neuf" } } as never;

async function finir(t: Travail) {
  return travaux.ecrireAvancement(instantane(t), { travail: { ...t, statut: "termine", progression: 100, termineLe: NOW }, resultat });
}
const etatVideo = async () => {
  const v = (await d().videos.obtenir("va"))!;
  return [v.versionChoisieId, v.statut, v.etapeEditoriale, v.entrees, v.noteQualite, v.miniatureChoisieId ?? null];
};
const INTACTE = ["va-1", "prete", "publiee", { a: 1 }, 71, null];

it("travailAnnexe : le format ajouté et l'aperçu, eux seuls", () => {
  const types: TypeTravail[] = ["fabrication", "maquette", "retouche", "recalque-sous-titres", "reexport", "apercu"];
  expect(types.filter(travailAnnexe)).toEqual(["reexport", "apercu"]);
});

describe("un aperçu ne touche pas la vidéo", () => {
  it("fini : rien ne bouge, la sortie et le projet vont sur SA version qui reste maquette, une seule notification", async () => {
    const r = await finir(await semer("apercu"));
    expect(r.suites).toEqual([]);
    expect(await etatVideo()).toEqual(INTACTE);
    expect(await d().versions.obtenir("va-1")).toMatchObject({ choisie: true, statut: "prete" });
    expect(await d().versions.obtenir("va-2")).toMatchObject({ choisie: false, statut: "maquette", projetMontage: { marque: "neuf" } });
    expect((await d().sorties.lister((s) => s.versionId === "va-2")).map((s) => s.resolution)).toEqual(["540x960"]);
    expect((await notifications()).map((n) => [n.titre, n.lien])).toEqual([["Votre aperçu est prêt", "/videos/va"]]);
    expect((await d().travaux.obtenir("t"))?.finAAppliquer).toBeUndefined();
  });

  it("raté : la vidéo reste prête, la version reste maquette", async () => {
    const t = await semer("apercu");
    await travaux.ecrireAvancement(instantane(t), { travail: { ...t, statut: "echec", erreur: { code: "X", messagePourWill: "Raté.", reessayable: true } } as never });
    expect(await etatVideo()).toEqual(INTACTE);
    expect((await d().versions.obtenir("va-2"))?.statut).toBe("maquette");
  });

  it("panne définitive, arrêt, relance : pareil", async () => {
    const t = await semer("apercu");
    await travaux.ecrirePanne(instantane(t), { message: "refus", reessayable: false });
    expect(await etatVideo()).toEqual(INTACTE);
    expect((await d().versions.obtenir("va-2"))?.statut).toBe("maquette");
    await travaux.reessayerTravailSansSession("t");
    expect(await etatVideo()).toEqual(INTACTE);
    expect((await d().versions.obtenir("va-2"))?.statut).toBe("maquette");
    await travaux.annulerTravail("t", () => moteur);
    expect(await etatVideo()).toEqual(INTACTE);
    expect((await d().versions.obtenir("va-2"))?.statut).toBe("maquette");
  });

  it("sorti de la file : la vidéo ne passe pas « en fabrication »", async () => {
    const t = await semer("apercu");
    await d().travaux.enregistrer({ ...t, statut: "en_file" });
    const [lu] = await travaux.lireTravauxAAvancer(Date.now(), () => moteur);
    expect(lu.travail.statut).toBe("en_cours");
    expect(await etatVideo()).toEqual(INTACTE);
  });

  it("redémarrage : la fin rejouée ne double rien, et n'abîme pas une vidéo qu'une vraie retouche refabrique", async () => {
    const t = await semer("apercu");
    const termine = { ...t, statut: "termine" as const, finAAppliquer: { resultat, rejouee: false, faits: [] } };
    await d().travaux.enregistrer(termine);
    expect(await travaux.rejouerFinsInterrompues()).toEqual([]);
    await travaux.rejouerFinsInterrompues();
    expect(await d().sorties.lister((s) => s.versionId === "va-2")).toHaveLength(1);
    expect((await d().depenses.lister((x) => x.travailId === "t")).length).toBe(1);
    expect(await notifications()).toHaveLength(1);
    await d().videos.modifier("va", { statut: "en_fabrication" });
    await d().travaux.enregistrer({ ...termine, finAAppliquer: { resultat, rejouee: true, faits: [] } });
    await travaux.rejouerFinsInterrompues();
    expect((await d().videos.obtenir("va"))?.statut).toBe("en_fabrication");
  });

  it("la vignette est celle de la version choisie, jamais celle de l'aperçu", async () => {
    const t = await semer("apercu");
    for (const [id, versionId] of [["apercu", "va-2"], ["vraie", "va-1"]]) {
      await d().fichiers.enregistrer({ ...base, id: `f-${id}`, cleStockage: `/demo/${id}.jpg`, nom: "v.jpg", mime: "image/jpeg", taille: 1, origine: "fabrication", statut: "pret" } as never);
      await d().sorties.enregistrer({ ...base, id: `s-${id}`, videoId: "va", versionId, ratio: "9:16", fichierId: `f-${id}`, vignetteFichierId: `f-${id}` } as never);
    }
    const vignette = (await travaux.obtenirTravail(t.id))!.vignette ?? "";
    expect(vignette).toContain("vraie");
    await d().videos.modifier("va", { versionChoisieId: undefined });
    expect((await travaux.obtenirTravail(t.id))!.vignette).toContain("vraie");
  });

  it("un aperçu réussi ne périme pas l'échec d'une vraie retouche à l'accueil", async () => {
    const t = await semer("apercu");
    await d().travaux.enregistrer({ ...t, statut: "termine", termineLe: "2026-11-08T12:00:00.000Z", creeLe: "2026-11-08T11:00:00.000Z" });
    await d().travaux.enregistrer({ ...t, id: "t-echec", type: "retouche", statut: "echec" });
    expect((await travaux.listerTravaux()).map((x) => x.id)).toContain("t-echec");
  });
});

describe.each(FORMATS)("les autres travaux gardent leurs écritures (%s)", (formatId) => {
  it.each(["fabrication", "maquette", "retouche", "recalque-sous-titres"] as const)("%s fini : version prête et choisie", async (type) => {
    await finir(await semer(type, formatId));
    expect(await d().versions.obtenir("va-2")).toMatchObject({ statut: "prete", choisie: true });
    expect((await d().videos.obtenir("va"))?.versionChoisieId).toBe("va-2");
    expect((await d().sorties.lister((s) => s.versionId === "va-2")).map((s) => s.resolution)).toEqual(["1080x1920"]);
  });

  it.each(["fabrication", "maquette", "retouche", "recalque-sous-titres"] as const)("%s raté ou arrêté : vidéo et version le disent", async (type) => {
    const t = await semer(type, formatId);
    await travaux.ecrireAvancement(instantane(t), { travail: { ...t, statut: "echec", erreur: { code: "X", messagePourWill: "Raté.", reessayable: true } } as never });
    expect((await d().videos.obtenir("va"))?.statut).toBe("echec");
    expect((await d().versions.obtenir("va-2"))?.statut).toBe("echec");
    await travaux.annulerTravail("t", () => moteur);
    expect((await d().videos.obtenir("va"))?.statut).toBe("annulee");
  });

  it("reexport fini : vidéo et version choisie intactes", async () => {
    await finir(await semer("reexport", formatId));
    expect(await etatVideo()).toEqual(INTACTE);
    expect((await d().versions.obtenir("va-2"))?.statut).toBe("en_fabrication");
  });
});
