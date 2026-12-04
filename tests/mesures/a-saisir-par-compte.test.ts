/**
 * V1-I : « À saisir » nomme le compte de chaque publication (deux comptes LinkedIn = deux lignes distinguables).
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { matiere, preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const gen = await import("@/services/generateur");
const pub = await import("@/services/publications");
const mes = await import("@/services/mesures");

const MDP = "essai-v1i-saisir";
beforeAll(async () => {
  await preparerMotDePasse(MDP);
});
beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
});

describe("V1-I · à saisir, par compte", () => {
  it("canalNom de la publication arrive dans la liste ; absent si la publication n'en a pas", async () => {
    await depots().matieres.enregistrer(matiere("Un client m'a envoyé 47 factures en photo un vendredi soir."));
    const s = await gen.creerSujet({ idee: "ChatGPT peut-il lire vos factures ?", reseaux: ["tiktok"], formatId: "avocat" });
    if (!(await gen.ecrireSujetSimule(s.id)).ok) throw new Error("écriture refusée");
    const tt = (await gen.obtenirSujet(s.id))!.versions[0].variante;
    await gen.validerVersions([tt.id]);
    await gen.rangerVideo("v-02", tt.id);
    for (const c of ["image", "son", "sousTitres", "mentionIA", "droits"] as const) await pub.cocherAvantDePublier("v-02", c, true);
    const p = await pub.noterPublicationManuelle("v-02", "tiktok", "2026-10-01T09:00:00.000Z", "publiee");
    const instant = new Date("2026-10-04T10:00:00Z");

    expect((await mes.listerMesuresASaisir(instant))[0].canalNom).toBeUndefined();
    await depots().publications.modifier(p.id, { canalNom: "Compte B" });
    expect((await mes.listerMesuresASaisir(instant))[0].canalNom).toBe("Compte B");
  });
});
