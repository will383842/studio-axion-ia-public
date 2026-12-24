/**
 * QUAL-5 · Le tutoriel SANS VOIX sort en plan composé : la chaîne le déduit du script (0 appel HeyGen / Claude, 0 €),
 * le contrôle de composition (QUAL-4) est rangé avec lui, et les propriétés de rendu portent le plan composé au format
 * du ratio, avec la bande des sous-titres du calque réel. Aucun réseau, aucun fournisseur réel.
 */
import { describe, expect, it } from "vitest";
import type { Ratio } from "@/domaine/types";
import { entreeModeVoix, MODE_SANS_VOIX } from "@/formats/tutoriel-outil/mode-sans-voix";
import { avancerEtape, etatInitial, proprietesTutoriel, type CleEtapeTutoriel, type EtatTutoriel } from "@/moteurs/montage-tutoriel-outil/chaine";
import { ENTREE_TUTORIEL, estSansVoix } from "@/moteurs/montage-tutoriel-outil/entrees";
import { commandeTutoriel, outilsDoubles, SCRIPT, type Journal } from "./doubles";

const journalVide = (): Journal => ({ voix: [], claude: [], rendus: [] });

async function jusquAuPlan(ratios: Ratio[]) {
  const commande = commandeTutoriel({
    distribution: [],
    ratios,
    entrees: { [ENTREE_TUTORIEL]: { scriptColle: true, ...entreeModeVoix(MODE_SANS_VOIX) } },
  });
  const journal = journalVide();
  const outils = outilsDoubles(journal);
  let etat: EtatTutoriel = { ...etatInitial(commande), script: { texte: SCRIPT, source: "colle", remarques: [] } };
  for (const cle of ["voix", "calage", "plan"] as CleEtapeTutoriel[]) {
    const pas = await avancerEtape(cle, etat, commande, outils, "t-quality-5");
    expect(pas.statut, cle).toBe("faite");
    etat = pas.etat;
  }
  return { commande, journal, outils, etat };
}

describe("QUAL-5 · chaîne du tutoriel sans voix", () => {
  it("le mode sans voix est bien lu, et le plan ne paie AUCUN service (voix ni Claude)", async () => {
    const { commande, journal, etat } = await jusquAuPlan(["4:5", "9:16", "1:1"]);
    expect(estSansVoix(commande.entrees)).toBe(true);
    expect(journal.voix).toEqual([]);
    expect(journal.claude).toEqual([]);
    expect(etat.appelsClaude?.plan ?? 0).toBe(0);
    expect(etat.audio?.fournisseur).toBe("aucune");
    expect(etat.audio?.coutCentimes).toBe(0);
  });

  it("le plan composé et son contrôle de composition sont rangés dans l'état", async () => {
    const { etat } = await jusquAuPlan(["4:5", "9:16", "1:1"]);
    expect(etat.compositionSansVoix?.version).toBe("sans-voix-1");
    expect(etat.compositionSansVoix?.format).toMatchObject({ largeur: 1080, hauteur: 1350 });
    expect(etat.compositionSansVoix!.scenes.length).toBeGreaterThan(0);
    expect(etat.composition).toBeDefined();
    expect(etat.composition!.mesures.echantillons).toBeGreaterThan(0);
    expect(etat.plan?.source).toBe("repli");
    expect(etat.plan?.plan.scenes).toEqual([]);
  });

  it("la demande de rendu porte le plan composé (le rendu ne dessine plus le plan nu vide)", async () => {
    const { commande, outils, etat, journal } = await jusquAuPlan(["4:5"]);
    const pas = await avancerEtape("montage", etat, commande, outils, "t-quality-5");
    expect(pas.statut).toBe("en-cours");
    const demande = journal.rendus[0]!;
    const proprietes = demande.parametres.proprietes as { compositionSansVoix?: { format: unknown }; plan?: { scenes?: unknown[] } };
    expect(proprietes.compositionSansVoix).toBeDefined();
    expect(proprietes.compositionSansVoix!.format).toMatchObject({ largeur: 1080, hauteur: 1350 });
    expect(proprietes.plan?.scenes).toEqual([]);
  });

  it("les propriétés de rendu portent le plan composé au format du ratio, avec la bande des sous-titres réelle", async () => {
    const { commande, outils, etat } = await jusquAuPlan(["4:5", "9:16", "1:1"]);
    for (const ratio of ["4:5", "9:16", "1:1"] as const) {
      const p = proprietesTutoriel(etat, ratio, commande.briques["sous-titres"] !== false, outils, undefined, commande);
      expect(p.compositionSansVoix, ratio).toBeDefined();
      expect(p.compositionSansVoix!.format, ratio).toMatchObject({ largeur: p.plan.format.largeur, hauteur: p.plan.format.hauteur });
      expect(p.compositionSansVoix!.basPct, ratio).toBe(p.sousTitres!.positions.basPct);
    }
  });
});
