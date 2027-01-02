/**
 * A-10b · les animations en 4:5, en carré et en 16:9 : un seul plan payé, un rendu par format, une panne par format.
 * Tout est simulé.
 */
import { describe, expect, it } from "vitest";
import type { DemandeRendu } from "@/fournisseurs/types";
import { bilanDeLaChaine } from "@/moteurs/montage-facecam/controle-fin";
import { completerAvecDeclinaisons, etatRepriseFormats } from "@/moteurs/montage-facecam/declinaisons";
import { lignesSousPlaquettes } from "@/moteurs/montage-facecam/animation-pure";
import { jusquAuBout, scenarioAnime } from "./animation-chaine.test";

const FORMATS = ["4:5", "1:1", "16:9"];
const animations = (rendus: DemandeRendu[]) => rendus.filter((r) => r.operation === "facecam-animation");
const tailles = (rendus: DemandeRendu[]) => animations(rendus).map((r) => `${r.parametres.largeur}x${r.parametres.hauteur}`);

describe("A-10b · quatre formats", () => {
  it("quatre fichiers animés, le 9:16 d'abord, et autant d'appels à Claude que pour un seul format", async () => {
    const seul = scenarioAnime();
    await jusquAuBout(seul);
    const s = scenarioAnime({ formats: FORMATS });
    const etat = await jusquAuBout(s);
    expect(etat.fini).toBe(true);
    expect(tailles(s.rendus)).toEqual(["1080x1920", "1080x1350", "1080x1080", "1920x1080"]);
    expect(s.compteur.claude).toBe(seul.compteur.claude);
    for (const r of FORMATS) expect(etat.animation?.formats?.[r as "4:5"]?.statut).toBe("fait");
    for (const r of FORMATS) expect(JSON.stringify(etat.declinaisons?.habillages?.[r as "4:5"]?.base.pistesDouble)).toContain("animation-");
    expect(bilanDeLaChaine(etat, { sousTitresDemandes: true, ratios: ["1:1"] }).lignes.find((l) => l.cle === "animation")?.message).toMatch(/^1:1 : \d+ animations? posées?/);
  });

  it("aucune plaquette plein cadre ou fenêtre hors 9:16 ; sans la marque, aucun format animé", async () => {
    const s = scenarioAnime({ formats: FORMATS });
    const etat = await jusquAuBout(s);
    for (const f of Object.values(etat.animation!.formats!)) expect(f!.gardees! + f!.retirees!).toBe(etat.animation!.bloc!.plaquettes.length);
    const sans = scenarioAnime({ marque: false, formats: FORMATS });
    await jusquAuBout(sans);
    expect(animations(sans.rendus)).toHaveLength(0);
  });

  it("le carré échoue : il sort sans animation, les autres sont animés", async () => {
    const s = scenarioAnime({ formats: FORMATS });
    const outils = s.deps.habillage!;
    const rendu = outils.rendu();
    s.deps.habillage = { ...outils, rendu: () => ({ soumettre: rendu.soumettre, etat: async (id) => (id.includes("animation-1x1") ? { statut: "echec" as const, erreur: { code: "refuse" as const, reessayable: false, message: "non" } } : rendu.etat(id)) }) };
    const etat = await jusquAuBout(s);
    expect(etat.fini).toBe(true);
    expect(etat.animation?.formats?.["1:1"]?.statut).toBe("sans");
    expect(etat.animation?.formats?.["4:5"]?.statut).toBe("fait");
    expect(etat.animation?.formats?.["16:9"]?.statut).toBe("fait");
    expect(etat.sauts.map((x) => x.brique)).toContain("Les animations en 1:1");
  });

  it("conteneur trop ancien : les formats sortent sans animation", async () => {
    const s = scenarioAnime({ formats: ["4:5"] });
    s.deps.animation = { ...s.deps.animation, formats: async () => false };
    const etat = await jusquAuBout(s);
    expect(etat.animation?.formats?.["4:5"]?.cause).toBe("format-non-anime");
    expect(tailles(s.rendus)).toEqual(["1080x1920"]);
  });

  it("la reprise d'un format garde le bloc : un format coché après coup ne repaie pas", async () => {
    const s = scenarioAnime();
    const etat = await jusquAuBout(s);
    const resultat = completerAvecDeclinaisons({ sorties: [], noteQualite: { globale: 1, alertes: [] }, lignesReelles: [], projetMontage: {} } as never, etat);
    expect(etatRepriseFormats(resultat.projetMontage, ["4:5"])?.animation).toMatchObject({ sansAppel: true, bloc: etat.animation!.bloc });
  });

  it("en carré, sous une carte haute, la ligne passe sous la carte agrandie", () => {
    const carte = [{ id: "CarteMessage", debut: 2, fin: 5 }] as never;
    const carre = lignesSousPlaquettes(carte, 80, "1:1");
    const vertical = lignesSousPlaquettes(carte, 66, "9:16");
    expect(carre.lignes.length).toBe(vertical.lignes.length);
    for (const [i, l] of carre.lignes.entries()) expect(l.centrePct).toBeGreaterThanOrEqual(vertical.lignes[i].centrePct);
  });
});
