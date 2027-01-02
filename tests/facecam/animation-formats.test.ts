/**
 * A-10b · les animations en 4:5, en carré et en 16:9 : un seul plan payé, un rendu par format, une panne par format.
 * Tout est simulé.
 */
import { describe, expect, it } from "vitest";
import type { DemandeRendu } from "@/fournisseurs/types";
import { blocDuFormat } from "@/moteurs/montage-facecam/animation";
import { avancerChaine, etatChaineInitial } from "@/moteurs/montage-facecam/chaine";
import { bilanDeLaChaine } from "@/moteurs/montage-facecam/controle-fin";
import { TOURS_MAX } from "./aide-chaine";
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

describe("D-08 étape 6 · la chaîne", () => {
  const plaquette = (modele: string) => ({ id: modele, modele, motDebut: 25, motFin: 28, dureeSec: 2, decalageDebutSec: 0, decalageFinSec: 0, ancres: [], contenu: {} });
  const bloc = { version: 1 as const, moteur: "plaquettes-v4" as const, niveau: "dynamique" as const, numeroStyle: 1, plaquettes: [plaquette("EtiquetteTete"), plaquette("FenetreTelephone"), plaquette("EclatChiffre"), plaquette("MosaiqueVideos")] };
  const modeles = (b: { plaquettes: { modele: string }[] }) => b.plaquettes.map((p) => p.modele);

  it("sans le droit au plein écran : retirées comme avant ; avec lui : celles qui ont un aplat restent", () => {
    expect(modeles(blocDuFormat(bloc, "1:1"))).toEqual(["EtiquetteTete"]);
    expect(modeles(blocDuFormat(bloc, "1:1", true))).toEqual(["EtiquetteTete", "FenetreTelephone", "EclatChiffre"]);
  });

  it.each([
    ["marque et capacité", { incrustation: 1 }, true, true],
    ["sans la marque", {}, true, false],
    ["sans la capacité", { incrustation: 1 }, false, false],
  ])("%s", async (_n, plus, capacite, attendu) => {
    const s = scenarioAnime({ formats: ["1:1"], entrees: { facecamAnimation: { etape: 1, ...plus } } });
    s.deps.animation = { ...s.deps.animation!, pleinEcran: async () => capacite };
    const choix = [{ modele: "EtiquetteTete", mot: 25, motFin: 28, mots: ["formation"], idee: "outil", raison: "Le sujet se retient écrit." }];
    s.deps.animation.appeler = async () => ({ ok: true as const, donnees: { choix } });
    let etat = etatChaineInitial();
    for (let i = 0; i < TOURS_MAX && !etat.animation?.bloc; i++) etat = await avancerChaine(etat, s.commande, s.ctx, s.deps);
    // La plaquette est posée à la main dans le bloc : le 9:16 la garde, la question porte sur l'autre format.
    etat.animation!.bloc!.plaquettes = [{ ...plaquette("FenetreTelephone") }];
    etat.animation!.reserve = [];
    const fin = await jusquAuBout(s, etat);
    const carre = s.rendus.filter((r) => r.operation === "facecam-animation" && r.parametres.largeur === 1080 && r.parametres.hauteur === 1080);
    expect(carre.length > 0).toBe(attendu);
    expect(fin.animation!.formats!["1:1"]!.gardees ?? 0).toBe(attendu ? 1 : 0);
  });
});
