/** D-24c · « relis la vidéo » : une retouche demandée est relue par le moteur. Réponses simulées, aucun réseau. */
import { describe, expect, it } from "vitest";
import type { CommandeFabrication, Travail } from "@/domaine/types";
import type { DependancesChaine, EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { creerMoteurMontageFacecam } from "@/moteurs/montage-facecam";
import { avecRelectureDemandee, relectureDemandee, sansRelectureDemandee } from "@/moteurs/montage-facecam/relecture-deux-passes";
import { scenarioComplet } from "./aide-chaine";

function montage() {
  const m = scenarioComplet();
  const appels: string[][] = [];
  m.commande.ratios.length = 1;
  m.commande.entrees = { facecam: { coupes: { auto: [], retablies: [] }, passages: [], consignes: [], image: {} } };
  delete m.deps.decor;
  delete m.deps.effetsRealistes;
  const noms = new Map<string, string[]>();
  const soumettre = m.deps.facecam.soumettre.bind(m.deps.facecam);
  const suivre = m.deps.facecam.suivre.bind(m.deps.facecam);
  m.deps.facecam.soumettre = (async (route, d) => {
    const p = d.parametres as { etape?: string; instants?: { nom: string }[] } | undefined;
    if (p?.etape === "images") noms.set(d.idTravail, p.instants!.map((i) => i.nom));
    return soumettre(route, d);
  }) as typeof m.deps.facecam.soumettre;
  m.deps.facecam.suivre = (async (route, id) => {
    const r = await suivre(route, id);
    if (noms.has(id) && r.statut === "termine") return { ...r, resultat: { fichierCle: "", hdr: false, images: noms.get(id)!.map((nom) => ({ nom, cle: `${nom}.jpg`, instantSec: 0, masquee: true })) } };
    return r;
  }) as typeof m.deps.facecam.suivre;
  m.deps.relire = (async (d: Parameters<NonNullable<DependancesChaine["relire"]>>[0]) => {
    appels.push(d.images.map((i) => i.nom!));
    return { defauts: [], lecture: { images: d.images.map((i) => ({ nom: i.nom!, textes: [], sousTitre: null, pageVide: false, noire: false, illisible: false })) }, corrections: [] };
  }) as DependancesChaine["relire"];
  const moteur = creerMoteurMontageFacecam({ chaine: () => m.deps });
  return { ...m, appels, moteur };
}

async function jusquAuBout(moteur: ReturnType<typeof montage>["moteur"], travail: Travail, c: CommandeFabrication) {
  for (let i = 0; i < 120; i++) {
    const r = await moteur.avancer(travail, c, 1_000 * i);
    travail = r.travail;
    if (r.resultat) return { travail, resultat: r.resultat };
  }
  throw new Error("la chaîne ne finit pas");
}

async function versionUn() {
  const m = montage();
  const lance = await m.moteur.lancer(m.commande, { travailId: "t-1", versionId: "ver-1", titre: "Essai", maintenant: 0 });
  const { resultat } = await jusquAuBout(m.moteur, lance, m.commande);
  return { ...m, projet: resultat.projetMontage as Record<string, unknown> };
}

async function retoucher(m: Awaited<ReturnType<typeof versionUn>>, entrees: Record<string, unknown>) {
  const c = { ...m.commande, entrees };
  const debut = await m.moteur.retoucher({ commande: c, contexte: { travailId: "t-2", versionId: "ver-2", titre: "Retouche", maintenant: 0 }, planIds: [], consigne: "relis", parent: { versionId: "ver-1", projetMontage: m.projet, pistes: [] } });
  const avant = m.appels.length;
  const fin = await jusquAuBout(m.moteur, debut, c);
  return { debut, ...fin, appels: m.appels.length - avant, etat: fin.travail.parametres?.chaine as EtatChaine };
}

describe("D-24c · la marque", () => {
  const e = { facecam: {}, facecamRelecture: { passes: 2 } };
  it("seule `demandee: true` compte", () => {
    expect(relectureDemandee(avecRelectureDemandee({}))).toBe(true);
    for (const x of [undefined, {}, e, { facecamRelecture: { demandee: "oui" } }]) expect(relectureDemandee(x)).toBe(false);
  });
  it("l'enlever : rien à enlever rend le MÊME objet", () => {
    expect(sansRelectureDemandee(e)).toBe(e);
    expect(sansRelectureDemandee(avecRelectureDemandee({ facecam: {} }))).toEqual(e);
  });
});

describe("D-24c · le moteur", () => {
  it("retouche demandée : l'étape « La relecture » est annoncée, la vidéo est relue, deux passes au plus", async () => {
    const m = await versionUn();
    const r = await retoucher(m, avecRelectureDemandee(m.commande.entrees!));
    expect(r.debut.etapes.map((x) => x.cle)).toContain("relecture");
    expect(r.appels).toBeGreaterThanOrEqual(1);
    expect(r.appels).toBeLessThanOrEqual(2);
    expect(r.etat.relecture?.bilan?.passes).toBeGreaterThanOrEqual(1);
    expect(r.travail.statut).toBe("termine");
    expect(r.travail.etapes.find((x) => x.cle === "relecture")?.statut).toBe("terminee");
  });

  it("retouche avec la seule marque `passes: 2` : comme aujourd'hui, aucun appel", async () => {
    const m = await versionUn();
    const r = await retoucher(m, { ...m.commande.entrees, facecamRelecture: { passes: 2 } });
    expect(r.debut.etapes.map((x) => x.cle)).not.toContain("relecture");
    expect(r.appels).toBe(0);
  });

  it("le message suivant, la marque ôtée, ne relit pas", async () => {
    const m = await versionUn();
    const r = await retoucher(m, sansRelectureDemandee(avecRelectureDemandee(m.commande.entrees!)));
    expect(r.appels).toBe(0);
  });

  it("au-delà du plafond (version simple) : ni étape ni appel", async () => {
    const m = await versionUn();
    m.commande.plafondClaudeAtteint = true;
    const r = await retoucher(m, avecRelectureDemandee(m.commande.entrees!));
    expect(r.debut.etapes.map((x) => x.cle)).not.toContain("relecture");
    expect(r.appels).toBe(0);
  });
});
