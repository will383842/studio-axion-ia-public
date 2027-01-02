/**
 * Fiche A-02 : la copie du style figée dans chaque commande face caméra. Dépôts en mémoire, moteur simulé, aucun réseau.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { STYLE_NEUTRE, styleDeLaCommande, type StyleVerrouille } from "@/domaine/facecam-style";
import type { CommandeFabrication, Video } from "@/domaine/types";
import { resultatChaine } from "@/moteurs/montage-facecam/etapes-chaine";
import { etatChaineInitial } from "@/moteurs/montage-facecam/chaine";
import { signatureMontage } from "@/moteurs/montage-facecam/retouche";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande, lancerRetouche } = await import("@/services/fabrication");
const { ecrireStyle } = await import("@/services/style-facecam");

const MDP = "essai-style-verrouille";
const VIDEO = "v-04";
const style = (x: Partial<StyleVerrouille> = {}): StyleVerrouille => ({ ...structuredClone(STYLE_NEUTRE), ...x });

async function reglerVideo(patch: Partial<Video>) {
  await depots().videos.modifier(VIDEO, patch);
}

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});

beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  // Aucun choix de la vidéo : 9:16 seul (la démonstration coche d'autres formats).
  await reglerVideo({ formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"] });
});

describe("A-02 · le style est figé dans la commande", () => {
  it("sans style enregistré : le neutre (n° 0), origine « defaut »", async () => {
    const c = await construireCommande(VIDEO);
    expect(c.styles.styleVerrouille).toEqual(STYLE_NEUTRE);
    expect(styleDeLaCommande(c)).toEqual(STYLE_NEUTRE);
    expect(c.styles.styleOrigine?.["sousTitres.modeleId"]).toBe("defaut");
  });

  it("deux commandes prises avant et après un changement : deux numéros, la première garde l'ancien", async () => {
    await ecrireStyle(style({ nomAffiche: "Avant" }), 0);
    const avant = await construireCommande(VIDEO);
    await ecrireStyle(style({ nomAffiche: "Après" }), 1);
    const apres = await construireCommande(VIDEO);
    expect([styleDeLaCommande(avant).numero, styleDeLaCommande(apres).numero]).toEqual([1, 2]);
    expect(styleDeLaCommande(avant).nomAffiche).toBe("Avant");
    expect(avant.styles.styleOrigine?.["sousTitres.modeleId"]).toBe("style");
  });

  it("le choix de la vidéo passe avant le style", async () => {
    await ecrireStyle(style({ animation: { niveauParDefaut: "sobre" }, bruitages: { niveau: "marques", volume: 2 } }), 0);
    await reglerVideo({ styles: { lutId: "lut-essai", intensiteLut: 40, sousTitresBase: "minimal", bruitages: "aucun", dosageMotion: "dynamique" }, entrees: { facecamFormats: { version: 1, ratios: ["1:1"] } } });
    const c = await construireCommande(VIDEO);
    const s = styleDeLaCommande(c);
    expect(s.couleurs).toEqual({ lutId: "lut-essai", intensite: 40 });
    expect(s.sousTitres).toEqual({ modeleId: "minimal", motsParGroupe: 4, position: "bas" });
    expect(s.bruitages).toEqual({ niveau: "aucun", volume: 2 });
    expect(s.animation.niveauParDefaut).toBe("dynamique");
    expect(s.sortie.formats).toEqual(["9:16", "1:1"]);
    expect(c.styles.styleOrigine).toMatchObject({ "couleurs.lutId": "video", "couleurs.intensite": "video", "sousTitres.modeleId": "video", "sousTitres.position": "style", "bruitages.niveau": "video", "bruitages.volume": "style", "animation.niveauParDefaut": "video", "sortie.formats": "video" });
  });

  it("les formats cochés par les pastilles (`video.ratios`) sont figés", async () => {
    await reglerVideo({ ratios: ["9:16", "4:5"] });
    const c = await construireCommande(VIDEO);
    expect(styleDeLaCommande(c).sortie.formats).toEqual(["9:16", "4:5"]);
    expect(c.styles.styleOrigine?.["sortie.formats"]).toBe("video");
  });

  it("le montage ne change pas : même signature avec ou sans style", async () => {
    const neutre = await construireCommande(VIDEO);
    await ecrireStyle(style({ couleurs: { lutId: null, intensite: 10 } }), 0);
    const regle = await construireCommande(VIDEO);
    expect(signatureMontage(regle.entrees)).toEqual(signatureMontage(neutre.entrees));
    // La bibliothèque vidéo porte l'heure de son figement : tout le reste des entrées est identique.
    const sansHeure = (e: Record<string, unknown>) => ({ ...e, bibliothequeVideo: undefined });
    expect(sansHeure(regle.entrees)).toEqual(sansHeure(neutre.entrees));
  });

  it("les autres formats sont inchangés", async () => {
    await ecrireStyle(style(), 0);
    await reglerVideo({ formatId: "avocat" });
    const c = await construireCommande(VIDEO);
    expect(c.styles).not.toHaveProperty("styleVerrouille");
    expect(c.styles).not.toHaveProperty("styleOrigine");
  });

  it("le projet de montage porte le numéro, seulement si la commande a un style", async () => {
    await ecrireStyle(style(), 0);
    const c = await construireCommande(VIDEO);
    const projet = (x: CommandeFabrication) => resultatChaine(x, etatChaineInitial(), false).projetMontage as Record<string, unknown>;
    expect(projet(c).styleNumero).toBe(1);
    expect(projet({ ...c, styles: { ...c.styles, styleVerrouille: undefined } })).not.toHaveProperty("styleNumero");
  });

  it("une retouche garde l'ancien style", async () => {
    await ecrireStyle(style({ nomAffiche: "Avant" }), 0);
    const video = (await depots().videos.obtenir(VIDEO))!;
    const version = (await depots().versions.obtenir(video.versionChoisieId!))!;
    await reglerVideo({ estDemo: true });
    await depots().versions.modifier(version.id, { commande: { ...(await construireCommande(VIDEO)), moteurId: "simulation" } });
    await ecrireStyle(style({ nomAffiche: "Après" }), 1);
    await lancerRetouche(VIDEO, [], "essai");
    const versions = await depots().versions.lister((v) => v.parentVersionId === version.id);
    expect(versions).toHaveLength(1);
    expect(styleDeLaCommande(versions[0].commande)).toMatchObject({ numero: 1, nomAffiche: "Avant" });
  });
});

describe("C-09 · la couleur choisie dans le style est appliquée", () => {
  const couleur = (lutId: string | null, intensite = 40) => style({ couleurs: { lutId, intensite } });

  it("style « Intérieur » : sa LUT à son intensité, avec son fichier", async () => {
    await ecrireStyle(couleur("lut-axion-doux"), 0);
    const c = await construireCommande(VIDEO);
    expect(c.styles.lut).toMatchObject({ id: "lut-axion-doux", intensite: 40, origine: "format" });
    expect(c.medias?.["lut-axion-doux"]?.cle).toBeTruthy();
  });

  it("la vidéo commande toujours : sa LUT, pas celle du style", async () => {
    await ecrireStyle(couleur("lut-axion-doux"), 0);
    await reglerVideo({ styles: { lutId: "lut-axion-nuit", intensiteLut: 55 } });
    expect((await construireCommande(VIDEO)).styles.lut).toMatchObject({ id: "lut-axion-nuit", intensite: 55, origine: "video" });
  });

  it("LUT de la vidéo sans intensité : celle du style enregistré", async () => {
    await ecrireStyle(couleur("lut-axion-doux"), 0);
    await reglerVideo({ styles: { lutId: "lut-axion-nuit" } });
    expect((await construireCommande(VIDEO)).styles.lut).toMatchObject({ id: "lut-axion-nuit", intensite: 40 });
  });

  it("style neutre, ou enregistré sans couleur : la LUT du format à 70, comme avant", async () => {
    const neutre = await construireCommande(VIDEO);
    expect(neutre.styles.lut).toMatchObject({ id: "lut-axion-naturel", intensite: 70 });
    await ecrireStyle(couleur(null, 10), 0);
    const regle = await construireCommande(VIDEO);
    expect(regle.styles.lut).toEqual(neutre.styles.lut);
  });

  it("style « Aucune » : sans LUT", async () => {
    await ecrireStyle(couleur("aucune"), 0);
    const c = await construireCommande(VIDEO);
    expect(c.styles.lut).toMatchObject({ id: "aucune", nom: "Sans LUT" });
    expect(c.styles.lut?.fichierId).toBeUndefined();
    expect(c.medias?.["lut-axion-naturel"]).toBeUndefined();
  });

  it("LUT inconnue ou rangée : celle d'avant, aucune erreur", async () => {
    await ecrireStyle(couleur("lut-qui-n-existe-pas"), 0);
    expect((await construireCommande(VIDEO)).styles.lut).toMatchObject({ id: "lut-axion-naturel", intensite: 70 });
    await ecrireStyle(couleur("lut-axion-doux"), 1);
    await depots().elements.modifier("lut-axion-doux", { archiveLe: "2026-12-31T00:00:00.000Z" });
    expect((await construireCommande(VIDEO)).styles.lut).toMatchObject({ id: "lut-axion-naturel", intensite: 70 });
  });

  it("étalonnage coupé : toujours pas de LUT", async () => {
    await ecrireStyle(couleur("lut-axion-doux"), 0);
    await reglerVideo({ briquesCoupees: ["etalonnage"] });
    expect((await construireCommande(VIDEO)).styles.lut).toBeNull();
  });

  it("les autres formats sont identiques avec une couleur enregistrée", async () => {
    for (const formatId of ["avocat", "demo-facecam", "facecam-animee"] as const) {
      reinitialiserDepots();
      reinitialiserRequete();
      await auth.seConnecter(MDP, false);
      await reglerVideo({ formatId, styles: {}, entrees: {}, ratios: ["9:16"] });
      const avant = await construireCommande(VIDEO);
      await ecrireStyle(couleur("lut-axion-doux"), 0);
      expect((await construireCommande(VIDEO)).styles).toEqual(avant.styles);
    }
  });

  it("une retouche garde la couleur figée, même si le style change après", async () => {
    await ecrireStyle(couleur("lut-axion-doux"), 0);
    const video = (await depots().videos.obtenir(VIDEO))!;
    const version = (await depots().versions.obtenir(video.versionChoisieId!))!;
    await reglerVideo({ estDemo: true });
    await depots().versions.modifier(version.id, { commande: { ...(await construireCommande(VIDEO)), moteurId: "simulation" } });
    await ecrireStyle(couleur("lut-axion-nuit"), 1);
    await lancerRetouche(VIDEO, [], "essai");
    const [retouche] = await depots().versions.lister((v) => v.parentVersionId === version.id);
    expect(retouche.commande.styles.lut).toMatchObject({ id: "lut-axion-doux", intensite: 40 });
  });
});
