/** Deux correctifs : fenêtre « pas chez Zernio » = 6 jours (comme la création du brouillon) ; un envoi Zernio refusé couvre quand même la ligne locale. */
import { describe, expect, it } from "vitest";
import { raisonPasChezZernio } from "@/components/calendrier/CarteEntreeCalendrier";
import { ecarterDoublonsEnvoi } from "@/domaine/doublon-envoi";
import { FENETRE_CREATION_MS } from "@/services/envoi-depuis-creneau";

const AUJ = "2026-12-02";
const carte = { etat: "a_valider", jour: "2026-12-07" };

describe("fenêtre Zernio alignée sur la création du brouillon", () => {
  it("vaut 6 jours", () => expect(FENETRE_CREATION_MS).toBe(6 * 86_400_000));
  it("J+7 : aucune raison", () => expect(raisonPasChezZernio({ ...carte, jour: "2026-12-09" }, AUJ)).toBeUndefined());
  it("J+5 : raison « Pas chez Zernio »", () => expect(raisonPasChezZernio(carte, AUJ)).toMatch(/Pas chez Zernio/));
});

describe("un envoi refusé couvre la ligne locale", () => {
  const base = { reseau: "pinterest", date: "2026-12-02T11:30:00.000Z", texte: "t", creeLe: "x", modifieLe: "x", visuelId: "vis_1" };
  const ligne = { ...base, id: "pub_envoi:vis_1:pinterest:v0", statut: "programmee", via: "manuel" };
  const refuse = { ...base, id: "pub-r1", statut: "brouillon", via: "zernio", etatEnvoi: "refuse" };
  it("ligne locale + envoi refusé = 1 carte", () => {
    expect(ecarterDoublonsEnvoi([ligne, refuse] as never, [refuse] as never).map((p) => p.id)).toEqual(["pub-r1"]);
  });
  it("envoi retiré : la ligne locale reste", () => {
    expect(ecarterDoublonsEnvoi([ligne] as never, [{ ...refuse, retireeLe: "2026-12-01T00:00:00.000Z" }] as never).length).toBe(1);
  });
  it("envoi hors plage (non affiché) : la ligne locale reste", () => {
    const horsPlage = { ...refuse, id: "pub-hors", date: "2027-01-20T11:30:00.000Z" };
    expect(ecarterDoublonsEnvoi([ligne] as never, [horsPlage] as never).map((p) => p.id)).toEqual([ligne.id]);
  });
  it("envoi refusé non affiché : la ligne locale reste", () => {
    expect(ecarterDoublonsEnvoi([ligne] as never, [refuse] as never).map((p) => p.id)).toEqual([ligne.id]);
  });
  it("envoi d'un autre jour absent de la plage : la ligne locale reste", () => {
    const autreJour = { ...refuse, id: "pub-autre", date: "2026-12-20T09:00:00.000Z", etatEnvoi: "echec" };
    expect(ecarterDoublonsEnvoi([ligne] as never, [autreJour] as never).length).toBe(1);
  });
  it("envoi visible dans la plage : il couvre la ligne locale", () => {
    const visible = { ...refuse, id: "pub-ok", etatEnvoi: "envoye" };
    expect(ecarterDoublonsEnvoi([ligne, visible] as never, [visible] as never).map((p) => p.id)).toEqual(["pub-ok"]);
  });
});
