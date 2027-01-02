/** D-08b · quelles cartes partent en ivoire. Textes inventés, aucun rendu, aucun réseau. */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { carteExemple, carteExempleEtendue, cartesPourFormat } from "@/briques/motion";
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import { habillageFacecam, sousTitresMaisonDe, type CartePosee, type EntreeHabillageFacecam } from "@/moteurs/montage-facecam/habillage";
import { habillageFacecamRatio } from "@/moteurs/montage-facecam/declinaisons";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande } = await import("@/services/fabrication");
const { ecrireParametre } = await import("@/services/_commun");

const MOTS: MotHorodate[] = "voici trois choses à retenir pour gagner du temps chaque semaine sans rien changer".split(" ").map((mot, i) => ({ mot, debutSec: i * 0.4, finSec: i * 0.4 + 0.35 }));
const posee = (carte: CartePosee["carte"], x: Partial<CartePosee> = {}): CartePosee => ({ id: "c1", debutSec: 0.5, finSec: 5.5, disposition: "moitie-haute", carte, ...x });
const entree = (cartes: CartePosee[], x: Partial<EntreeHabillageFacecam> = {}): EntreeHabillageFacecam => ({ pisteMonteeCle: "montage.mov", dureeSec: 12, mots: MOTS, cartes, prefixeCartes: "cartes", cartesAutoRetirees: [], occupes: [{ debutSec: 6, finSec: 12 }], ...x });
const proprietes = (e: EntreeHabillageFacecam, ratio: "9:16" | "4:5" | "1:1" = "9:16") => habillageFacecamRatio(e, ratio).cartes.map((c) => c.parametres.proprietes as { palette?: string });
const commande = (marque: boolean) => ({ formatId: "facecam", entrees: marque ? { facecamCartesIvoire: 1 } : {}, styles: {} }) as unknown as CommandeFabrication;

describe("D-08b · la marque jusqu'à la mise en page", () => {
  it("la commande marquée donne `cartesIvoire` à l'habillage ; sans marque, rien", () => {
    expect(sousTitresMaisonDe(commande(true))).toEqual({ cartesIvoire: true });
    expect(sousTitresMaisonDe(commande(false))).toEqual({});
  });

  it("allumé : une liste part claire, la même dans tous les formats", () => {
    const e = entree([posee(carteExemple("liste"))], sousTitresMaisonDe(commande(true)));
    for (const ratio of ["9:16", "4:5", "1:1"] as const) expect(proprietes(e, ratio).map((p) => p.palette), ratio).toEqual(["claire"]);
    expect(proprietes(entree([posee(carteExempleEtendue("icone-mot"))], { cartesIvoire: true })).map((p) => p.palette)).toEqual(["claire"]);
  });

  it("éteint : demande identique, clé absente", () => {
    for (const ratio of ["9:16", "4:5", "1:1"] as const) {
      const avant = habillageFacecamRatio(entree([posee(carteExemple("liste"))]), ratio);
      const apres = habillageFacecamRatio(entree([posee(carteExemple("liste"))], sousTitresMaisonDe(commande(false))), ratio);
      expect(JSON.stringify(apres)).toBe(JSON.stringify(avant));
      expect(JSON.stringify(apres)).not.toContain("palette");
    }
  });

  it("D-08c : un graphique suit la palette ; une carte sur mesure écrite pour le noir cède la place à son repli", () => {
    expect(proprietes(entree([posee(carteExempleEtendue("graphique"))], { cartesIvoire: true }))[0]).toHaveProperty("palette", "claire");
    const code = { html: "<div id=\"t\">Bonjour</div>", css: "#t{color:#FAF9F5;font-size:80px}", js: "const tl = gsap.timeline({paused:true}); tl.from(racine, {opacity:0, duration:0.5}); AXION.enregistrer(tl);" };
    const e = entree([posee(undefined, { code, repli: carteExemple("liste") })], { cartesIvoire: true });
    const rendues = habillageFacecam(e).cartes;
    expect(rendues).toHaveLength(1);
    expect(rendues[0].repli).toBe(true);
    expect(rendues[0].parametres.proprietes).toHaveProperty("palette", "claire");
  });

  it("version simple : la carte du catalogue remplace le code, elle suit la palette", () => {
    const e = entree([posee(carteExemple("chiffre"), { code: { html: "<b>x</b>", css: "", js: "" } })], { cartesIvoire: true, versionSimple: true });
    expect(habillageFacecam(e).cartes[0].parametres.proprietes).toMatchObject({ palette: "claire" });
  });
});

describe("D-08b · la marque figée au lancement", () => {
  beforeAll(async () => {
    await preparerMotDePasse("mot-de-passe-d-essai-1234");
  });
  beforeEach(async () => {
    reinitialiserDepots();
    reinitialiserRequete();
    await auth.seConnecter("mot-de-passe-d-essai-1234", false);
  });

  const video = async (id: string, formatId: string) => {
    const modele = (await depots().videos.obtenir("v-04"))!;
    await depots().videos.enregistrer({ ...modele, id, formatId: formatId as typeof modele.formatId });
    return id;
  };

  it("seulement si `facecam.cartesIvoire` est allumé", async () => {
    const id = await video("v-d08b", "facecam");
    expect((await construireCommande(id)).entrees).not.toHaveProperty("facecamCartesIvoire");
    await ecrireParametre("facecam.cartesIvoire", true);
    expect((await construireCommande(id)).entrees).toMatchObject({ facecamCartesIvoire: 1 });
    await ecrireParametre("facecam.cartesIvoire", false);
  });

  it("les autres générateurs ne reçoivent ni la marque ni la palette", async () => {
    await ecrireParametre("facecam.cartesIvoire", true);
    const demandes = () => JSON.stringify(cartesPourFormat({ format: "avocat", ratio: "9:16", phrases: [{ id: "p1", texte: "Voici trois points : le devis, la relance, la facture", debutSec: 0, finSec: 6 }], intensite: null, demandes: [], mots: MOTS, dureeVideoSec: 12 }));
    expect(demandes()).not.toContain("palette");
    await ecrireParametre("facecam.cartesIvoire", false);
  });
});
