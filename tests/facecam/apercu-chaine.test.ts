/**
 * X-22c : la chaîne en aperçu (petite image, mention), et surtout : un aperçu n'est JAMAIS repris comme la vraie vidéo.
 * Doubles de simulation : aucun réseau, aucun appel payant. Publication et téléchargement : `apercu-jamais-livre`.
 */
import { describe, expect, it, vi } from "vitest";
import type { CommandeFabrication, Travail } from "@/domaine/types";
import type { DemandeRendu, EtatRendu } from "@/fournisseurs/types";
import { creerFacecamSimule } from "@/fournisseurs/facecam";
import { creerServiceRenduSimule } from "@/fournisseurs/simulation/rendu";
import type { OutilsMontage } from "@/briques/composition/montage";
import type { DependancesChaine } from "@/moteurs/montage-facecam/chaine";
import { creerMoteurMontageFacecam } from "@/moteurs/montage-facecam";
import { RECETTE_COMPOSITION_FACECAM } from "@/moteurs/montage-facecam/habillage";
import { cartesDesPassages } from "@/moteurs/montage-facecam/raccords";
import { signatureMontage, type RepriseChaine } from "@/moteurs/montage-facecam/retouche";
import type { PassageMonteur } from "@/moteurs/montage-facecam/monteur";

const TEXTE = "Bonjour à tous. Aujourd'hui je vous parle de la formation. Beaucoup de dirigeants pensent que l'intelligence artificielle est réservée aux grands groupes. C'est faux. Avec un financement, la formation peut être prise en charge.";
const LISTE = { id: "pas-1", type: "ecran-partage", debutSec: 4, finSec: 9, origine: "demande", ancre: { debutPriseSec: 4, finPriseSec: 9 }, operation: { type: "ajouterCarte", debutMot: 8, finMot: 18, modele: "liste", textes: ["Trois raisons", "Gagner du temps", "Former l'équipe", "Financement"], html: null, disposition: "ecran-partage", description: "Les trois raisons", animationGardeeId: null } };

function commande(facecam: Record<string, unknown> = {}, monteur?: Record<string, unknown>, entrees: Record<string, unknown> = {}): CommandeFabrication {
  return {
    videoId: "v-fc",
    formatId: "facecam",
    moteurId: "montage-facecam",
    ratios: ["9:16"],
    dureeCibleSec: 60,
    script: { blocs: [], texteComplet: TEXTE },
    distribution: [{ role: "Face caméra", source: "rush" }],
    prises: [{ id: "p1", partie: "version", cle: "studio/prod/rush/v-fc/prise-1.mov", mime: "video/quicktime", dureeSec: 60, segmentIds: [] }],
    briques: { etalonnage: true, "sous-titres": true, "mention-ia": false },
    styles: { lut: null },
    entrees: { facecam: { passages: [LISTE], ...facecam }, ...(monteur ? { facecamMonteur: monteur } : {}), ...entrees },
    reglages: {},
    plans: [],
    prononciations: [],
    sousTitres: { base: "simple", intensite: "equilibre" },
  } as unknown as CommandeFabrication;
}

function banc(mesures?: Record<string, number>) {
  const facecam = creerFacecamSimule();
  const reel: DependancesChaine["facecam"] = { ...facecam, mode: "reel", soumettre: (route, d) => facecam.soumettre(route, route === "transcrire" ? { ...d, parametres: { ...d.parametres, texte: TEXTE } } : d) };
  let t = 0;
  const rendu = creerServiceRenduSimule(() => (t += 6_000));
  const rendus: DemandeRendu[] = [];
  const outils: OutilsMontage = {
    rendu: () => ({
      soumettre: async (d) => (rendus.push(d), rendu.soumettre(d)),
      etat: async (id) => {
        const e: EtatRendu = await rendu.etat(id);
        return mesures && e.statut === "termine" ? { ...e, mesures } : e;
      },
    }),
    recette: RECETTE_COMPOSITION_FACECAM,
    signer: async (lectures, depots) => ({ lectures: Object.fromEntries(Object.entries(lectures).map(([n, c]) => [n, `https://r2.exemple/lire/${c}`])), depots: Object.fromEntries(depots.map((d) => [d.cle, `https://r2.exemple/deposer/${d.cle}`])) }),
    cle: (c, nom) => `facecam/${c.videoId}/${nom}`,
  };
  const relire = vi.fn(async () => null);
  const planScenes = vi.fn(async () => undefined);
  const effetsRealistes = vi.fn(async () => []);
  const multicamera = vi.fn(async () => null);
  const deps: DependancesChaine = {
    facecam: reel,
    habillage: outils,
    lireJsonGz: async (cle) => (cle.includes("transcription") ? { mots: TEXTE.split(/\s+/).map((mot, i) => ({ mot, debutSec: i * 0.4, finSec: i * 0.4 + 0.35 })) } : null),
    monteur: async ({ entrees }) => ({ cartes: cartesDesPassages(((entrees.facecam as { passages: PassageMonteur[] }).passages ?? []) as PassageMonteur[]), entrees: { facecam: entrees.facecam } }),
    relire,
    planScenes,
    effetsRealistes,
    multicamera,
  };
  return { facecam, rendus, deps, relire, planScenes, effetsRealistes, multicamera, moteur: creerMoteurMontageFacecam({ chaine: () => deps }) };
}
type Banc = ReturnType<typeof banc>;

async function tourner(b: Banc, travail: Travail, c: CommandeFabrication) {
  let resultat;
  for (let i = 0; i < 80 && !resultat && travail.statut !== "echec"; i++) ({ travail, resultat } = await b.moteur.avancer(travail, c, 1_000 * i));
  return { travail, resultat };
}

type Projet = { entrees: { facecam: Record<string, unknown> }; reprise: RepriseChaine; [k: string]: unknown };

async function fabriquer(b: Banc) {
  const c = commande();
  const { resultat } = await tourner(b, await b.moteur.lancer(c, { travailId: "t-1", versionId: "ver-1", titre: "Essai", maintenant: 0 }), c);
  return resultat!.projetMontage as unknown as Projet;
}

async function retoucher(b: Banc, c: CommandeFabrication, parent: Projet, n: number) {
  const travail = await b.moteur.retoucher({ commande: c, contexte: { travailId: `t-${n}`, versionId: `ver-${n}`, titre: "Retouche", maintenant: Date.parse("2026-10-09T12:00:00Z") }, planIds: [], consigne: "essai", parent: { versionId: `ver-${n - 1}`, projetMontage: parent as unknown as Record<string, unknown>, pistes: [] } });
  return tourner(b, travail, c);
}

const APERCU = { facecamQualite: "apercu" };
const coupe = { coupesDemandees: [{ id: "cpd-1", debutSec: 30, finSec: 33 }] };
const compositions = (d: DemandeRendu[]) => d.filter((x) => (x.parametres as { mode?: string }).mode === "complet");
type Compo = { export: Record<string, unknown>; texte: Record<string, unknown>; controleCouleurs?: unknown };
const compo = (d: DemandeRendu[]) => compositions(d)[0].parametres as unknown as Compo;
const cartes = (d: DemandeRendu[]) => d.filter((x) => !(x.parametres as { mode?: string }).mode).map((x) => x.parametres);
const cadrages = (b: Banc, depuis: number) => b.facecam.soumises.slice(depuis).filter((s) => s.demande.parametres?.etape === "cadrage");

describe("X-22c · la chaîne en aperçu", () => {
  it("piste en 540 × 960, fichiers préfixés, export réduit et mention, sans effet payant ni relecture", async () => {
    const b = banc();
    const v1 = await fabriquer(b);
    b.planScenes.mockClear();
    b.effetsRealistes.mockClear();
    b.multicamera.mockClear();
    b.relire.mockClear();
    const n = b.facecam.soumises.length;
    const r = b.rendus.length;
    const { resultat, travail } = await retoucher(b, commande(v1.entrees.facecam, coupe, APERCU), v1, 2);
    expect(travail.statut).toBe("termine");
    const cadrage = cadrages(b, n)[0].demande.parametres!;
    expect(cadrage.sortie).toEqual({ largeur: 540, hauteur: 960 });
    expect((cadrage.cles as { montage: string }).montage).toContain("/apercu-montage");
    const p = compo(b.rendus.slice(r));
    expect(p.export).toMatchObject({ apercu: { largeur: 540, hauteur: 960 }, crf: 28, vmafMin: 0 });
    expect(p.texte.mention).toBe("APERÇU");
    expect(p.controleCouleurs).toBeUndefined();
    expect(resultat!.sorties[0].fichierCle).toContain("/apercu-");
    // Aucune image sans mention ne sort avec la version : ni piste master, ni master au projet de montage.
    expect(resultat!.pistes).toBeUndefined();
    expect((resultat!.projetMontage as { habillage?: { masterCle?: string } }).habillage?.masterCle).toBeUndefined();
    for (const f of [b.planScenes, b.effetsRealistes, b.multicamera, b.relire]) expect(f).not.toHaveBeenCalled();
  });

  it("sans qualité (ou « finale ») : demandes identiques à l'octet, signature identique", async () => {
    const passer = async (entrees: Record<string, unknown>) => {
      const b = banc();
      const v1 = await fabriquer(b);
      await retoucher(b, commande(v1.entrees.facecam, coupe, entrees), v1, 2);
      return JSON.stringify([b.facecam.soumises.map((s) => s.demande), b.rendus]);
    };
    const sans = await passer({});
    expect(await passer({ facecamQualite: "finale" })).toBe(sans);
    expect(sans).not.toContain("apercu");
    expect(sans).not.toContain("APERÇU");
    expect(signatureMontage({ facecamQualite: "finale" })).toEqual(signatureMontage({}));
    expect(signatureMontage({})).not.toHaveProperty("qualite");
    expect(signatureMontage(APERCU)).toMatchObject({ qualite: "apercu" });
  });

  it("l'aperçu décide comme la finale : mêmes passages gardés, plans et cartes", async () => {
    const passer = async (entrees: Record<string, unknown>) => {
      const b = banc();
      const v1 = await fabriquer(b);
      const r = b.rendus.length;
      const { resultat } = await retoucher(b, commande(v1.entrees.facecam, coupe, entrees), v1, 2);
      const p = resultat!.projetMontage as { coupes: { gardes: unknown }; plans: unknown };
      return { gardes: p.coupes.gardes, plans: p.plans, segments: resultat!.sousTitres, cartes: cartes(b.rendus.slice(r)) };
    };
    expect(await passer(APERCU)).toEqual(await passer({}));
  });

  it("reprise : la version d'aperçu n'emporte aucun fichier d'aperçu, et sa signature le dit", async () => {
    const b = banc();
    const v1 = await fabriquer(b);
    const { resultat } = await retoucher(b, commande(v1.entrees.facecam, coupe, APERCU), v1, 2);
    const reprise = (resultat!.projetMontage as unknown as Projet).reprise;
    expect(reprise.signature.qualite).toBe("apercu");
    expect(JSON.stringify(reprise)).not.toContain("apercu-");
    expect(reprise.travaux.cadrage).toBeUndefined();
    expect(reprise.travaux.transcrire).toBeDefined();
    expect(reprise.travaux.visages).toBeDefined();
    // La passe image héritée de la version finale (pleine taille) reste.
    expect(reprise.travaux.passe).toEqual(v1.reprise.travaux.passe);
  });

  it("aperçu PUIS finale : cadrage redemandé en grand, aucune clé d'aperçu, mêmes cartes et mêmes passages", async () => {
    const direct = banc();
    const d1 = await fabriquer(direct);
    const rd = direct.rendus.length;
    const attendu = (await retoucher(direct, commande(d1.entrees.facecam, coupe), d1, 2)).resultat!;

    const b = banc();
    const v1 = await fabriquer(b);
    const v2 = (await retoucher(b, commande(v1.entrees.facecam, coupe, APERCU), v1, 2)).resultat!.projetMontage as unknown as Projet;
    const n = b.facecam.soumises.length;
    const r = b.rendus.length;
    const { resultat } = await retoucher(b, commande(v2.entrees.facecam, coupe), v2, 3);
    expect(cadrages(b, n)[0].demande.parametres!.sortie).toEqual({ largeur: 1080, hauteur: 1920 });
    expect(JSON.stringify(resultat!.projetMontage)).not.toContain("apercu");
    expect(JSON.stringify(resultat!.sorties)).not.toContain("apercu");
    const p = compo(b.rendus.slice(r));
    expect(p.export).toEqual(compo(direct.rendus.slice(rd)).export);
    expect(p.texte).not.toHaveProperty("mention");
    const projet = (x: unknown) => x as { coupes: { gardes: unknown }; plans: unknown };
    expect(projet(resultat!.projetMontage).coupes.gardes).toEqual(projet(attendu.projetMontage).coupes.gardes);
    expect(projet(resultat!.projetMontage).plans).toEqual(projet(attendu.projetMontage).plans);
    // La carte rendue à sa taille normale est reprise : aucune n'est refaite.
    expect(cartes(b.rendus.slice(r))).toEqual([]);
  });

  it("un rendu qui ignore l'aperçu (image en grand, donc sans mention) n'est jamais livré", async () => {
    const b = banc({ largeur: 1080, hauteur: 1920, audioCanaux: 2 });
    const v1 = await fabriquer(b);
    const { resultat, travail } = await retoucher(b, commande(v1.entrees.facecam, coupe, APERCU), v1, 2);
    expect(resultat).toBeUndefined();
    expect(travail.statut).toBe("echec");
  });

  it("habillage absent : la piste nue n'est pas livrée comme aperçu", async () => {
    const b = banc();
    const v1 = await fabriquer(b);
    delete b.deps.habillage;
    const { resultat, travail } = await retoucher(b, commande(v1.entrees.facecam, coupe, APERCU), v1, 2);
    expect(resultat).toBeUndefined();
    expect(travail.statut).toBe("echec");
  });
  it("autres formats demandés : aucun en aperçu, et la finale d'après les rend tous", async () => {
    const formats = (entrees: Record<string, unknown> = {}, facecam: Record<string, unknown> = {}) => ({ ...commande(facecam, coupe, entrees), ratios: ["9:16", "4:5"] }) as unknown as CommandeFabrication;
    const b = banc();
    const c1 = { ...commande(), ratios: ["9:16", "4:5"] } as unknown as CommandeFabrication;
    const v1 = (await tourner(b, await b.moteur.lancer(c1, { travailId: "t-1", versionId: "ver-1", titre: "Essai", maintenant: 0 }), c1)).resultat!;
    expect(v1.sorties.map((s) => s.ratio)).toEqual(["9:16", "4:5"]);
    const p1 = v1.projetMontage as unknown as Projet;
    const r = b.rendus.length;
    const v2 = (await retoucher(b, formats(APERCU, p1.entrees.facecam), p1, 2)).resultat!;
    expect(v2.sorties.map((s) => s.ratio)).toEqual(["9:16"]);
    expect(compositions(b.rendus.slice(r))).toHaveLength(1);
    const p2 = v2.projetMontage as unknown as Projet;
    const v3 = (await retoucher(b, formats({}, p2.entrees.facecam), p2, 3)).resultat!;
    expect(v3.sorties.map((s) => s.ratio)).toEqual(["9:16", "4:5"]);
    expect(JSON.stringify(v3.sorties)).not.toContain("apercu");
  });
});
