/** D-10 : une capture retirée ne reste pas à l'image après une retouche sans rapport. Tout est simulé, textes inventés. */
import { describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";
import type { CaptureFacecam } from "@/domaine/captures-facecam";
import { etatPourRetouche, partiesARefaire, repriseDeLaChaine, signatureMontage } from "@/moteurs/montage-facecam/retouche";
import { jusquAuBout, scenarioAnime } from "./animation-chaine.test";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const CAPTURE: CaptureFacecam & { cle: string } = { id: "a", fichierId: "f-a", nom: "Écran", phrase: "la formation", largeur: 600, hauteur: 400, rienACacher: true, zonesCachees: 0, valideLe: "2026-01-01T00:00:00.000Z", cle: "studio/dev/element/v/a.png" };
const marque = { etape: 1, captures: 1 };

describe("D-10 · l'empreinte", () => {
  it("les captures validées comptent ; sans la marque ou sans capture, empreinte inchangée", () => {
    const avec = { facecamAnimation: marque, facecamCaptures: [CAPTURE] };
    const retiree = { facecamAnimation: marque, facecamCaptures: [{ ...CAPTURE, retireLe: "2026-01-02T00:00:00.000Z" }] };
    expect(signatureMontage(avec).animation).not.toBe(signatureMontage(retiree).animation);
    expect(signatureMontage(retiree)).toEqual(signatureMontage({ facecamAnimation: marque }));
    expect(partiesARefaire(signatureMontage(avec), signatureMontage(retiree)).has("animation")).toBe(true);
    const sans = { facecamAnimation: { etape: 1 } };
    expect(signatureMontage({ ...sans, facecamCaptures: [CAPTURE] })).toEqual(signatureMontage(sans));
    expect(signatureMontage({ facecamCaptures: [CAPTURE] })).toEqual(signatureMontage({}));
  });

  it("capture retirée : la plaquette sort du bloc, du rendu, des places posées et du bilan", async () => {
    const s = scenarioAnime({ entrees: { facecamAnimation: marque, facecamCaptures: [CAPTURE] } });
    let liste = [CAPTURE];
    s.deps.animation = { ...s.deps.animation!, captures: async () => liste };
    const etat = await jusquAuBout(s);
    expect(etat.animation?.bloc?.plaquettes.map((p) => p.modele)).toContain("capture-inclinee");
    expect(etat.animation?.phrasesCaptures).toContain("1 capture montrée.");
    const avant = signatureMontage(s.commande.entrees);
    const reprise = repriseDeLaChaine(etat, avant, 20);
    liste = [];
    s.commande = { ...s.commande, entrees: { ...s.commande.entrees, facecamCaptures: [{ ...CAPTURE, retireLe: "2026-01-02T00:00:00.000Z" }] } };
    const depart = etatPourRetouche(reprise, s.commande, partiesARefaire(avant, signatureMontage(s.commande.entrees)), []);
    depart.travaux.transcrire = etat.travaux.transcrire;
    const apres = await jusquAuBout(s, depart);
    expect(apres.animation?.bloc?.plaquettes.map((p) => p.modele) ?? []).not.toContain("capture-inclinee");
    expect((apres.animation?.posees ?? []).map((p) => p.id)).not.toContain("capture-inclinee");
    expect(apres.animation?.phrasesCaptures ?? []).not.toContain("1 capture montrée.");
    const dernier = s.rendus.filter((r) => r.operation === "facecam-animation").at(-1)!;
    expect(JSON.stringify(dernier.parametres)).not.toContain("capture-inclinee");
    expect(s.rendus.filter((r) => r.operation === "facecam-animation")).toHaveLength(2);
  });
});
