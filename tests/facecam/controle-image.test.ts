/** C-17 : seuils, écart de teinte et enveloppe du fournisseur face caméra. */
import { describe, expect, it, vi } from "vitest";
import { couleurPresence, couleurPeau, couleurPerte, ecartE00, SEUILS_IMAGE } from "@/domaine/controle-image";
import type { FournisseurFacecam } from "@/fournisseurs/facecam/client";
import { facecamAvecBilanImage } from "@/moteurs/montage-facecam/bilan-image";

const oui = async () => true;
const non = async () => false;
const casse = async () => {
  throw new Error("illisible");
};
const CIBLE = { L: 60, a: 15, b: 20, mesure: "apres-lut-bt709" as const, version: 1 as const };

function faux(resultat: Record<string, unknown> = {}) {
  const soumises: unknown[] = [];
  const annuler = vi.fn();
  const f = { id: "x", mode: "reel", soumettre: async (_r: string, d: unknown) => (soumises.push(d), { idTravail: "t" }), suivre: async () => ({ statut: "termine", resultat: structuredClone(resultat) }), annuler } as unknown as FournisseurFacecam & { annuler: () => void };
  return { f, soumises, annuler };
}
const demande = (etape: string) => ({ idTravail: "t", source: "s", depots: {}, parametres: { etape } }) as never;

describe("seuils de l'image", () => {
  it("les seuils sont ceux-là, gelés", () => {
    expect(SEUILS_IMAGE).toEqual({ peau: { vert: 3, orange: 5 }, nettetePct: { vert: 10, orange: 20 }, presencePct: { vert: 98, orange: 90 } });
    expect(Object.isFrozen(SEUILS_IMAGE)).toBe(true);
    expect([10, 10.1, 20, 20.1].map(couleurPerte)).toEqual(["vert", "orange", "orange", "rouge"]);
    expect([3, 5, 6].map(couleurPeau)).toEqual(["vert", "orange", "rouge"]);
    expect([98, 97.9, 90, 89.9].map(couleurPresence)).toEqual(["vert", "orange", "orange", "rouge"]);
  });
  it("ΔE00 : zéro sur soi, valeur de référence publiée", () => {
    expect(ecartE00([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 3);
    expect(ecartE00([60, 15, 20], [60, 15, 20])).toBe(0);
  });
});

describe("enveloppe du bilan d'image", () => {
  it("allumé et capable : la demande de cadrage porte bilanImage, la passe non", async () => {
    const { f, soumises } = faux();
    const e = facecamAvecBilanImage(f, oui, oui);
    await e.soumettre("image", demande("cadrage"));
    await e.soumettre("image", demande("passe"));
    expect(soumises.map((d) => (d as { parametres: unknown }).parametres)).toEqual([{ etape: "cadrage", bilanImage: true }, { etape: "passe" }]);
  });
  it.each([
    ["éteint", non, oui],
    ["aligneur ancien", oui, non],
    ["réglage illisible", casse, oui],
    ["capacité illisible", oui, casse],
  ])("%s : la demande part telle quelle (même objet)", async (_cas, allume, capable) => {
    const { f, soumises } = faux();
    const d = demande("cadrage");
    await facecamAvecBilanImage(f, allume, capable).soumettre("image", d);
    expect(soumises[0]).toBe(d);
  });
  it("garde « Arrêter » quand le fournisseur l'a", () => {
    const { f, annuler } = faux();
    (facecamAvecBilanImage(f, oui, oui) as unknown as { annuler: () => void }).annuler();
    expect(annuler).toHaveBeenCalled();
  });
  it("le teint visé rejoint la mesure au retour, sans rien toucher aux autres résultats", async () => {
    const avec = faux({ controles: { bilanImage: { nettete: null } } });
    const r = await facecamAvecBilanImage(avec.f, oui, oui, CIBLE).suivre("image", "t");
    expect((r as unknown as { resultat: { controles: { bilanImage: unknown } } }).resultat.controles.bilanImage).toEqual({ nettete: null, peauCible: { L: 60, a: 15, b: 20 } });
    const sans = faux({ controles: {} });
    expect(await facecamAvecBilanImage(sans.f, oui, oui, CIBLE).suivre("image", "t")).toEqual({ statut: "termine", resultat: { controles: {} } });
  });
});
