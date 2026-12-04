/** D3 : les entrées du calendrier reçoivent le repère de leur compte (canaux lus une fois) ; seuls LinkedIn et Facebook en ont un. */
import { describe, expect, it } from "vitest";
import { avecRepereCompte, entreeDepuisPublication, type PublicationApercu } from "@/components/calendrier/apercu-reseau";
import type { CanalRepere } from "@/components/calendrier/comptes-calendrier";

const canaux: CanalRepere[] = [
  { id: "x:li:page", nom: "Axion IA", service: "linkedin" },
  { id: "x:li:profil", nom: "Prénom Test", service: "linkedin", genre: "profile" },
  { id: "x:fb:2", nom: "Page de Prénom Test", service: "facebook" },
  { id: "ig-1", nom: "Axion IA", service: "instagram" },
];
const pub = (extra: Partial<PublicationApercu> = {}): PublicationApercu => ({ id: "p1", reseau: "linkedin", statut: "programmee", via: "zernio", date: "2026-12-07T09:00:00.000Z", texte: "t", canalId: "x:li:page", canalNom: "Axion IA", ...extra });

describe("repère de compte des entrées", () => {
  it("entreeDepuisPublication garde l'identifiant du compte et, avec les canaux, le repère complet", () => {
    const e = entreeDepuisPublication(pub(), undefined, canaux);
    expect(e).toMatchObject({ compteId: "x:li:page", compteFamille: "marque", compteInitiales: "AI", compteNomComplet: "Axion IA", compte: "Axion IA · Page" });
  });
  it("profil LinkedIn sans « axion » : famille personne", () => {
    expect(entreeDepuisPublication(pub({ canalId: "x:li:profil", canalNom: "Prénom Test" }), undefined, canaux)).toMatchObject({ compteFamille: "personne", compte: "Prénom Test · Profil" });
  });
  it("sans canaux : aucun repère inventé (comportement d'avant)", () => {
    const e = entreeDepuisPublication(pub());
    expect(e.compteFamille).toBeUndefined();
    expect(e.compte).toBeUndefined();
  });
  it("Instagram : aucun repère", () => {
    const e = entreeDepuisPublication(pub({ reseau: "instagram", canalId: "ig-1" }), undefined, canaux);
    expect(e.compteFamille).toBeUndefined();
    expect(e.compte).toBeUndefined();
  });
  it("Facebook sans compte connu : « Compte à choisir »", () => {
    expect(entreeDepuisPublication(pub({ reseau: "facebook", canalId: undefined, canalNom: undefined }), undefined, canaux)).toMatchObject({ compteFamille: "a-choisir", compte: "Compte à choisir" });
  });
  it("avecRepereCompte complète une entrée déjà construite, sans rien changer d'autre", () => {
    const sans = entreeDepuisPublication(pub());
    const avec = avecRepereCompte(sans, canaux);
    expect(avec).toMatchObject({ ...sans, compteFamille: "marque" });
    expect(avecRepereCompte({ ...sans, reseau: "tiktok" }, canaux)).toEqual({ ...sans, reseau: "tiktok" });
  });
});
