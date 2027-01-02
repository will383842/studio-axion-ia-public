/**
 * A-11b · retoucher l'animation seule, sur la chaîne entière : zéro appel à Claude, zéro travail d'aligneur. Tout est simulé.
 */
import { describe, expect, it } from "vitest";
import type { EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { etapesRetouche, etatPourRetouche, lireReprise, partiesARefaire, repriseDeLaChaine, signatureMontage } from "@/moteurs/montage-facecam/retouche";
import { jusquAuBout, scenarioAnime } from "./animation-chaine.test";

type Scenario = ReturnType<typeof scenarioAnime>;
const style = (s: Scenario) => s.commande.styles.styleVerrouille!;
const signature = (s: Scenario) => signatureMontage(s.commande.entrees, style(s));
const aligneur = (s: Scenario) => (s.demandes as unknown[][]).filter((d) => d[0] === "facecam").length;

async function fabriquer(s: Scenario) {
  const etat = await jusquAuBout(s);
  return { etat, reprise: repriseDeLaChaine(etat, signature(s), 20) };
}

async function retoucher(s: Scenario, etat: EtatChaine, reprise: ReturnType<typeof repriseDeLaChaine>) {
  const parties = partiesARefaire(reprise.signature, signature(s));
  const depart = etatPourRetouche(reprise, s.commande, parties, []);
  // En simulation la transcription n'est pas relue sur le stockage : ses mots sont rendus à la retouche.
  depart.travaux.transcrire = etat.travaux.transcrire;
  return { parties, etat: await jusquAuBout(s, depart) };
}

describe("A-11b · la retouche", () => {
  it("changer le niveau ne refait que l'animation ; « Aucune » puis retour rend les mêmes plaquettes, sans payer", async () => {
    const s = scenarioAnime();
    const { etat, reprise } = await fabriquer(s);
    const plaquettes = etat.animation!.bloc!.plaquettes;
    const appels = s.compteur.claude;
    const travaux = aligneur(s);

    style(s).animation.niveauParDefaut = "aucun";
    const sans = await retoucher(s, etat, reprise);
    expect([...sans.parties].sort()).toEqual(["animation", "habillage"]);
    expect(sans.etat.animation?.statut).toBe("sans");
    expect(sans.etat.animation?.bloc).toBeDefined();

    style(s).animation.niveauParDefaut = "dynamique";
    const reprise2 = repriseDeLaChaine(sans.etat, { ...reprise.signature, style: signature(s).style && { ...reprise.signature.style!, animation: "autre" } }, 20);
    const retour = await retoucher(s, etat, reprise2);
    expect(retour.etat.animation?.statut).toBe("fait");
    expect(retour.etat.animation?.bloc?.plaquettes).toEqual(plaquettes);
    expect(s.compteur.claude).toBe(appels);
    expect(aligneur(s)).toBe(travaux);
  });

  it("retirer une plaquette : elle n'est plus demandée au rendu ; un identifiant inconnu est ignoré", async () => {
    const s = scenarioAnime();
    const { etat, reprise } = await fabriquer(s);
    const avant = etat.animation!.bloc!.plaquettes;
    s.commande.entrees = { ...s.commande.entrees, facecamAnimationRetouches: [{ type: "retirer", id: avant[0].id }, { type: "retirer", id: "p999" }] };
    const apres = await retoucher(s, etat, reprise);
    expect(apres.parties.has("animation")).toBe(true);
    expect(apres.etat.fini).toBe(true);
    expect(apres.etat.animation?.bloc?.plaquettes.map((p) => p.id)).not.toContain(avant[0].id);
  });

  it("sans la marque : la table d'aujourd'hui, et le niveau refait les plans", () => {
    const s = scenarioAnime({ marque: false });
    const avant = signature(s);
    style(s).animation.niveauParDefaut = "sobre";
    const apres = signature(s);
    expect(apres).not.toHaveProperty("animation");
    expect([...partiesARefaire(avant, apres)].sort()).toEqual(["habillage", "plans"]);
  });

  it("une reprise sans empreinte d'animation reste lisible et n'est pas refaite pour elle", () => {
    const s = scenarioAnime();
    const { animation, ...ancienne } = signature(s);
    void animation;
    expect(partiesARefaire(ancienne, signature(s)).has("animation")).toBe(false);
    expect(lireReprise({ moteur: "montage-facecam", reprise: { version: 1, signature: ancienne, travaux: {}, cartes: [], dureeSec: 10 } })).not.toBeNull();
  });

  it("l'étape « Les animations » n'est montrée que si l'animation est refaite", () => {
    expect(etapesRetouche(new Set(["habillage", "animation"]), 20, 0).map((e) => e.cle)).toContain("animations");
    expect(etapesRetouche(new Set(["habillage"]), 20, 0).map((e) => e.cle)).not.toContain("animations");
  });
});

describe("LOT-O · les retouches du chat ne sont rejouées qu'une fois", () => {
  it("déplacée, puis les coupes changent : l'ancien numéro de mot n'est pas rejoué sur les nouveaux mots", async () => {
    const s = scenarioAnime();
    const { etat, reprise } = await fabriquer(s);
    const p = etat.animation!.bloc!.plaquettes[0];
    s.commande.entrees = { ...s.commande.entrees, facecamAnimationRetouches: [{ type: "retirer", id: p.id }] };
    const une = await retoucher(s, etat, reprise);
    expect(une.etat.animation?.rejouees).toBe(1);
    expect(une.etat.animation?.retirees?.map((x) => x.id)).toEqual([p.id]);

    // Le même ordre reste dans les entrées : une version de plus ne retire pas la plaquette qui aurait repris cet identifiant.
    const reprise2 = repriseDeLaChaine(une.etat, signature(s), 20);
    expect(reprise2.animation).toMatchObject({ rejouees: 1, retirees: [{ id: p.id }] });
    const depart = etatPourRetouche(reprise2, s.commande, new Set(["animation", "habillage"]), []);
    depart.travaux.transcrire = etat.travaux.transcrire;
    depart.animation!.bloc!.plaquettes.unshift({ ...p });
    const deux = await jusquAuBout(s, depart);
    expect(deux.animation?.bloc?.plaquettes.map((x) => x.id)).toContain(p.id);
  });
});
