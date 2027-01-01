/** Fiche D-03 : les sous-titres maison dans l'habillage, la composition et la commande figée. Moteur simulé, aucun réseau. */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { parametresComposition } from "@/briques/composition";
import { grouperSousTitresFacecam } from "@/briques/habillage-facecam/sous-titres";
import { COULEURS_FACE_CAMERA_2027, MODELE_FACE_CAMERA_2027 } from "@/briques/sous-titres/face-camera-2027";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import { figerSousTitres } from "@/domaine/facecam-style/sous-titres";
import type { CommandeFabrication, MotHorodate, Video } from "@/domaine/types";
import { habillageFacecamRatio } from "@/moteurs/montage-facecam/declinaisons";
import { habillageFacecam, recetteFacecam, RECETTE_COMPOSITION_FACECAM, sousTitresMaisonDe, type EntreeHabillageFacecam } from "@/moteurs/montage-facecam/habillage";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";
import { passerCommande, scenarioComplet, type Scenario } from "./aide-chaine";
import type { SegmentSousTitres } from "@/domaine/types";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande } = await import("@/services/fabrication");
const { ecrireStyle } = await import("@/services/style-facecam");
const { ecrireParametre } = await import("@/services/_commun");

const MDP = "essai-sous-titres-maison";
const VIDEO = "v-04";

const dire = (texte: string, pas: number): MotHorodate[] => texte.split(" ").map((mot, i) => ({ mot, debutSec: +(i * pas).toFixed(3), finSec: +(i * pas + pas * 0.88).toFixed(3) }));
const MOTS = dire("Chez Axion-IA, nous automatisons vos relances chaque matin.", 0.4);
const entree = (x: Partial<EntreeHabillageFacecam> = {}): EntreeHabillageFacecam => ({ pisteMonteeCle: "montage.mov", dureeSec: 4, mots: MOTS, prefixeCartes: "cartes", ...x });

async function reglerVideo(patch: Partial<Video>) {
  await depots().videos.modifier(VIDEO, patch);
}
const allumer = (valeur: boolean) => ecrireParametre("facecam.sousTitresMaison", valeur);
/** La commande, avec son script remplacé par les mots dits. */
const commandeDe = async (): Promise<CommandeFabrication> => {
  const c = await construireCommande(VIDEO);
  return { ...c, script: { ...c.script, texteComplet: MOTS.map((m) => m.mot).join(" ") } };
};

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});

beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  await reglerVideo({ formatId: "facecam", styles: {}, entrees: {}, ratios: ["9:16"] });
});

describe("D-03 · la commande figée", () => {
  it("réglage éteint (défaut) : le modèle d'avant, rien de neuf", async () => {
    const c = await construireCommande(VIDEO);
    expect(c.styles.styleVerrouille?.sousTitres).toEqual(STYLE_NEUTRE.sousTitres);
    expect(sousTitresMaisonDe(c)).toEqual({});
    expect(recetteFacecam(c)).toBe(RECETTE_COMPOSITION_FACECAM);
  });

  it("réglage allumé : le modèle neuf est figé, quel que soit le choix de la vidéo", async () => {
    await allumer(true);
    await reglerVideo({ styles: { sousTitresBase: "minimal" } });
    const c = await construireCommande(VIDEO);
    expect(c.styles.styleVerrouille?.sousTitres.modeleId).toBe(MODELE_FACE_CAMERA_2027);
    expect(sousTitresMaisonDe(c).sousTitresMaison).toMatchObject({ motsMax: 4 });
    expect(sousTitresMaisonDe(c).sousTitresMaison?.reseaux.length).toBeGreaterThan(0);
    expect(recetteFacecam(c).modeleSousTitres).toBe(MODELE_FACE_CAMERA_2027);
  });

  it("le nombre de mots du style est borné de 1 à 4", async () => {
    await ecrireStyle({ ...structuredClone(STYLE_NEUTRE), sousTitres: { modeleId: "karaoke", motsParGroupe: 6, position: "bas" } }, 0);
    await allumer(true);
    expect(sousTitresMaisonDe(await construireCommande(VIDEO)).sousTitresMaison?.motsMax).toBe(4);
  });

  it("réglage éteint après un style enregistré avec le modèle neuf : karaoké ; sinon le même objet", () => {
    const neuf = { ...STYLE_NEUTRE, sousTitres: { ...STYLE_NEUTRE.sousTitres, modeleId: MODELE_FACE_CAMERA_2027 } };
    expect(figerSousTitres(neuf, false).sousTitres.modeleId).toBe("karaoke");
    expect(figerSousTitres(STYLE_NEUTRE, false)).toBe(STYLE_NEUTRE);
  });

  it("un autre générateur n'est pas touché, réglage allumé", async () => {
    await allumer(true);
    await reglerVideo({ formatId: "avocat" });
    const c = await construireCommande(VIDEO);
    expect(c.styles.styleVerrouille).toBeUndefined();
    expect(sousTitresMaisonDe(c)).toEqual({});
  });

  it("une commande sans style garde son dessin, réglage allumé compris", async () => {
    const avant = await commandeDe();
    const { styleVerrouille: _s, ...styles } = avant.styles;
    void _s;
    const vieille = { ...avant, styles };
    const avecMaison = () => {
      const h = habillageFacecam(entree(sousTitresMaisonDe(vieille)));
      return { recette: recetteFacecam(vieille), entree: h.entree, parametres: parametresComposition(vieille, h.entree, recetteFacecam(vieille)) };
    };
    const eteint = avecMaison();
    await allumer(true);
    expect(avecMaison()).toEqual(eteint);
    expect(eteint.recette).toBe(RECETTE_COMPOSITION_FACECAM);
  });
});

describe("D-03 · l'habillage et la composition", () => {
  it("les groupes maison portent la marque ; les mots de la vidéo (cartes, son) ne changent pas", () => {
    const h = habillageFacecam(entree({ sousTitresMaison: { reseaux: ["tiktok"], motsMax: 4 } }));
    const dits = h.segments.flatMap((s) => s.mots.map((m) => m.mot));
    expect(dits).toContain("Axion-IA.com,");
    expect(dits).not.toContain("Axion-IA,");
    expect(h.entree.mots).toBe(MOTS);
    expect(habillageFacecam(entree()).segments.flatMap((s) => s.mots.map((m) => m.mot))).toContain("Axion-IA,");
  });

  it.each(["9:16", "1:1"] as const)("format %s : l'emphase « Axion-IA » garde son corail sur la marque écrite en entier", (ratio) => {
    const e = entree({ sousTitresMaison: { reseaux: ["tiktok"], motsMax: 4 }, emphase: ["Axion-IA", "automatisons"] });
    const h = ratio === "9:16" ? habillageFacecam(e) : habillageFacecamRatio(e, ratio);
    const marque = h.entree.segments.flatMap((s) => s.mots).find((m) => m.mot === "Axion-IA.com,");
    expect(marque?.enValeur).toBe(true);
  });

  it.each(["4:5", "1:1", "16:9"] as const)("format %s : le même groupement maison", (ratio) => {
    const maison = { reseaux: ["tiktok" as const], motsMax: 4 };
    const h = habillageFacecamRatio(entree({ sousTitresMaison: maison }), ratio);
    const attendu = grouperSousTitresFacecam(MOTS, ratio, { ...maison, ...(ratio === "16:9" ? { echelle: 0.9 } : {}) });
    expect(h.entree.segments.map((s) => s.mots.map((m) => m.mot))).toEqual(attendu.map((s) => s.mots.map((m) => m.mot)));
  });

  it("un seul calque maison : couleurs 2027, ni pastille ni pavé, aucune fausse alerte « mot jamais affiché »", async () => {
    await allumer(true);
    const c = await commandeDe();
    const h = habillageFacecam(entree(sousTitresMaisonDe(c)));
    const p = parametresComposition(c, h.entree, recetteFacecam(c));
    const d = p.texte.sousTitres!;
    expect(d.modele).toBe(MODELE_FACE_CAMERA_2027);
    expect(d.couleurs).toEqual(COULEURS_FACE_CAMERA_2027);
    for (const champ of ["pastille", "plaques", "marques", "motsOutils", "surlignage", "boite", "escalier", "poidsVariable", "etiquettesOutils", "logosOutils", "bandeauNom", "bandeFond", "sortie"]) expect(d).not.toHaveProperty(champ);
    expect(d.positions.milieuPct).toBe(h.entree.positionSousTitresPct);
    expect(p.alertes.some((a) => a.code === "sous-titres-incomplets")).toBe(false);
  });
});

const TEXTE_CHAINE = "Chez Axion IA, nous automatisons vos relances chaque matin. Le matin tout repart sans perdre une minute.";

const commandeMaison: Scenario = () => {
  const m = scenarioComplet();
  const styleVerrouille = { ...STYLE_NEUTRE, sousTitres: { ...STYLE_NEUTRE.sousTitres, modeleId: MODELE_FACE_CAMERA_2027 } };
  return { ...m, commande: { ...m.commande, script: { blocs: [], texteComplet: TEXTE_CHAINE }, styles: { ...m.commande.styles, styleVerrouille } } };
};
const textes = (segments: SegmentSousTitres[] | undefined) => (segments ?? []).flatMap((s) => s.mots.map((x) => x.mot)).join(" ");

describe("D-03 · la chaîne", () => {
  it("commande figée maison : les groupes du 9:16 et d'un autre format portent la marque entière", async () => {
    const { etat } = await passerCommande(commandeMaison);
    expect(etat.echec).toBeFalsy();
    expect(textes(etat.habillage?.base.segments)).toContain("Axion-IA.com");
    expect(textes(etat.declinaisons?.habillages?.["1:1"]?.base?.segments)).toContain("Axion-IA.com");
  });
});
