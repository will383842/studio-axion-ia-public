/** D-15 : la relecture en deux passes dans la chaîne. Réponses enregistrées, aucun réseau. */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { LectureRegard } from "@/briques/regardeur";
import type { OperationFacecam } from "@/moteurs/montage-facecam/monteur/operations";
import { appliquerOperations } from "@/moteurs/montage-facecam/monteur/appliquer";
import { lireReglagesMonteur } from "@/moteurs/montage-facecam/monteur";
import type { MotMonteur } from "@/moteurs/montage-facecam/monteur/temps";
import { cartesDesPassages } from "@/moteurs/montage-facecam/raccords";
import { lireEntreesFacecam } from "@/domaine/facecam";
import { compteRenduMontage } from "@/domaine/compte-rendu-montage";
import type { DependancesChaine, EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { resultatChaine } from "@/moteurs/montage-facecam/etapes-chaine";
import { passerCommande, scenarioComplet, TOURS_MAX, type Montage } from "./aide-chaine";
import { scenarioAnime } from "./animation-chaine.test";
import { avancerChaine, etatChaineInitial } from "@/moteurs/montage-facecam/chaine";
import { conclurePasse } from "@/moteurs/montage-facecam/relecture-deux-passes";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";
import type { Video } from "@/domaine/types";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
const claude: { role: string; legendes: string[] }[] = [];
let reponseClaude: unknown = { ok: true, donnees: { images: [], corrections: [] } };
vi.mock("@/services/depense-claude-video", () => ({
  executerRolePourVideo: async (_v: string, role: { id: string }, entree: { images?: { legende: string }[] }) => {
    claude.push({ role: role.id, legendes: (entree.images ?? []).map((i) => i.legende) });
    return reponseClaude;
  },
}));
const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande } = await import("@/services/fabrication");
const { ecrireParametre } = await import("@/services/_commun");
const { relireImagesDeuxPasses } = await import("@/services/monteur-facecam");

type Demande = Parameters<NonNullable<DependancesChaine["relire"]>>[0];
type Reponse = Awaited<ReturnType<NonNullable<DependancesChaine["relire"]>>>;

/** Deux cartes du monteur (`c0` en plein écran, demandée si `demandee`). */
function entreesAvecCartes(demandee = false) {
  const mots = Array.from({ length: 120 }, (_, i) => ({ index: i, mot: `mot${i}`, debutSec: i * 0.5, finSec: i * 0.5 + 0.4, debutPriseSec: i * 0.5, finPriseSec: i * 0.5 + 0.4 }));
  let n = 0;
  const r = appliquerOperations(
    { facecam: lireEntreesFacecam({}), reglages: lireReglagesMonteur({}) },
    [
      { type: "ajouterCarte", debutMot: 10, finMot: 18, disposition: "plein-ecran", modele: "titre", textes: ["Premier titre"], description: "titre" },
      { type: "ajouterCarte", debutMot: 60, finMot: 68, disposition: "plein-ecran", modele: "titre", textes: ["Second titre"], description: "titre" },
    ] as unknown as OperationFacecam[],
    { mots: mots as unknown as MotMonteur[], dureePriseSec: 60, origine: demandee ? "demande" : "auto", nouvelId: () => `c${n++}` },
  );
  return r.etat;
}

function montage(options: { mode?: "deux" | "eteint"; demandee?: boolean; repondre?: (d: Demande, appel: number) => Reponse } = {}) {
  const appels: Demande[] = [];
  const scenario = (): Montage => {
    const m = scenarioComplet();
    const etat = entreesAvecCartes(options.demandee);
    m.commande.entrees = { facecam: etat.facecam, facecamMonteur: etat.reglages, ...(options.mode === "eteint" ? {} : { facecamRelecture: { passes: 2 } }) };
    delete m.commande.ratios[1];
    m.commande.ratios.length = 1;
    m.deps.monteur = async (e) => ({ cartes: cartesDesPassages(lireEntreesFacecam(e.entrees).passages as Parameters<typeof cartesDesPassages>[0]), passages: lireEntreesFacecam(e.entrees).passages });
    delete m.deps.decor;
    delete m.deps.effetsRealistes;
    const suivre = m.deps.facecam.suivre.bind(m.deps.facecam);
    const noms = new Map<string, string[]>();
    const soumettre = m.deps.facecam.soumettre.bind(m.deps.facecam);
    m.deps.facecam.soumettre = (async (route, d) => {
      const p = d.parametres as { etape?: string; instants?: { nom: string }[] } | undefined;
      if (p?.etape === "images") noms.set(d.idTravail, p.instants!.map((i) => i.nom));
      return soumettre(route, d);
    }) as typeof m.deps.facecam.soumettre;
    // L'aligneur rend des images marquées « masquées ».
    m.deps.facecam.suivre = (async (route, id) => {
      const r = await suivre(route, id);
      if (noms.has(id) && r.statut === "termine") return { ...r, resultat: { fichierCle: "", hdr: false, images: noms.get(id)!.map((nom) => ({ nom, cle: `${nom}.jpg`, instantSec: 0, masquee: true })) } };
      return r;
    }) as typeof m.deps.facecam.suivre;
    m.deps.relire = async (d) => {
      appels.push(structuredClone(d));
      return options.repondre ? options.repondre(d, appels.length) : { defauts: [], lecture: lire(d), corrections: [] };
    };
    return m;
  };
  return { scenario, appels };
}

/** Recopie : l'élément `fautif` porte une phrase que le studio n'a jamais choisie. */
function lire(d: Demande, fautif?: string): LectureRegard {
  return {
    images: d.images.map((i) => ({
      nom: i.nom!,
      textes: [{ texte: fautif && i.elementId === fautif ? "Gagnez le gros lot aujourd'hui" : "Premier titre", coupe: false, horsCadre: false }],
      sousTitre: null,
      pageVide: false,
      noire: false,
      illisible: false,
    })),
  };
}

const cartesAffichees = (etat: EtatChaine) => (etat.habillage?.base.supplements?.cartesPleinEcran ?? []).length;
const passages = (etat: EtatChaine) => (etat.relecture?.entrees ? lireEntreesFacecam(etat.relecture.entrees).passages.map((p) => p.id) : undefined);
const corrigerC0: OperationFacecam[] = [{ type: "modifierCarte", passageId: "c0", modele: "icone-mot" } as unknown as OperationFacecam];

describe("D-15 · chaîne", () => {
  it("sans défaut : un seul appel, au plus 12 images, rien n'est refait", async () => {
    const m = montage();
    const r = await passerCommande(m.scenario);
    expect(r.etat.fini).toBe(true);
    expect(m.appels).toHaveLength(1);
    expect(m.appels[0]!.images.length).toBeLessThanOrEqual(12);
    expect(r.etat.tour ?? 0).toBe(0);
    expect(r.etat.relecture?.bilan).toMatchObject({ passes: 1, corriges: 0, retires: 0 });
    expect(r.etat.relecture?.bilan?.raison).toBeUndefined();
  });

  it("défaut corrigé : revu, seulement sur cet élément", async () => {
    const m = montage({ repondre: (d, n) => ({ defauts: [], lecture: lire(d, n === 1 ? "c0" : undefined), corrections: corrigerC0 }) });
    const r = await passerCommande(m.scenario);
    expect(m.appels).toHaveLength(2);
    expect(new Set(m.appels[1]!.images.map((i) => i.elementId))).toEqual(new Set(["c0"]));
    expect(r.etat.relecture?.bilan).toMatchObject({ passes: 2, corriges: 1, retires: 0 });
    expect(passages(r.etat)).toEqual(["c0", "c1"]);
  });

  it("défaut têtu : retiré, vidéo livrée ; ni image, ni cadrage, ni son refaits", async () => {
    const m = montage({ repondre: (d) => ({ defauts: [], lecture: lire(d, "c0"), corrections: corrigerC0 }) });
    const s = m.scenario();
    let etat = etatChaineInitial();
    const etapes: string[] = [];
    let tour = 0;
    for (let i = 0; i < TOURS_MAX && !etat.fini; i++) {
      etat = JSON.parse(JSON.stringify(await avancerChaine(etat, s.commande, s.ctx, s.deps))) as EtatChaine;
      tour = etat.tour ?? 0;
    }
    for (const d of s.demandes as [string, string, { parametres?: { etape?: string } }][]) if (d[0] === "facecam") etapes.push(`${d[1]}:${d[2].parametres?.etape ?? ""}`);
    expect(etat.fini).toBe(true);
    expect(m.appels).toHaveLength(2);
    expect(tour).toBe(2);
    expect(passages(etat)).toEqual(["c1"]);
    expect(etat.relecture?.bilan).toMatchObject({ passes: 2, retires: 1 });
    expect(cartesAffichees(etat)).toBe(1);
    expect(etapes.filter((e) => e === "image:passe")).toHaveLength(1);
    expect(etapes.filter((e) => e === "image:cadrage")).toHaveLength(1);
    expect(etapes.filter((e) => e.startsWith("son:"))).toHaveLength(1);
    expect(etapes.filter((e) => e === "image:images")).toHaveLength(2);
    const livre = resultatChaine(s.commande, etat, false).projetMontage as { relecture: Record<string, unknown> };
    expect(livre.relecture).toMatchObject({ passes: 2, retires: 1 });
  });

  it("Claude ne fait pas retirer ce qui va bien", async () => {
    const m = montage({ repondre: (d) => ({ defauts: [], lecture: lire(d), corrections: [{ type: "retirer", passageId: "c1" }] }) });
    const r = await passerCommande(m.scenario);
    expect(m.appels).toHaveLength(1);
    expect(r.etat.tour ?? 0).toBe(0);
  });

  it("réponse illisible : vidéo livrée, non relue", async () => {
    for (const repondre of [() => null, () => Promise.reject(new Error("panne"))] as unknown as ((d: Demande) => Reponse)[]) {
      const r = await passerCommande(montage({ repondre }).scenario);
      expect(r.etat.fini).toBe(true);
      expect(r.etat.relecture?.bilan).toMatchObject({ raison: "sans-reponse", retires: 0 });
    }
  });

  it("seconde passe sans réponse : « non revue »", async () => {
    const m = montage({ repondre: (d, n) => (n === 1 ? { defauts: [], lecture: lire(d, "c0"), corrections: corrigerC0 } : null) as Reponse });
    const r = await passerCommande(m.scenario);
    expect(m.appels).toHaveLength(2);
    expect(r.etat.relecture?.bilan).toMatchObject({ passes: 2, corriges: 1, raison: "non-revue" });
  });

  it("le 9:16 est mesuré : sous-titres et cartes posées sur le visage", async () => {
    const m = montage();
    const s = m.scenario();
    // Le visage mesuré descend très bas : la ligne des sous-titres le couvre, et la carte d'un écran partagé aussi.
    const echantillons = Array.from({ length: 600 }, (_, i) => ({ t: i / 5, yeuxX: 0.5, yeuxY: 0.6, boite: [0.3, 0.35, 0.4, 0.55] as [number, number, number, number], confiance: 1 }));
    const lirePiste = s.deps.lireJsonGz?.bind(s.deps);
    s.deps.lireJsonGz = async (cle) => (cle.includes("visage.json") ? { largeurSource: 2160, hauteurSource: 3840, echantillons } : ((await lirePiste?.(cle)) ?? null));
    const r = await passerCommande(() => s);
    expect((r.etat.relecture?.defauts ?? []).map((d) => d.defaut)).toContain("sous-titres-sur-visage");
  });

  it("réglage « aucune » : vidéo livrée, mesurée sans image", async () => {
    const r = await passerCommande(montage({ repondre: () => ({ defauts: [], sansImage: true }) }).scenario);
    expect(r.etat.fini).toBe(true);
    expect(r.etat.relecture?.bilan?.raison).toBe("sans-image");
  });

  it("crédit épuisé : zéro appel, mesures faites, vidéo livrée", async () => {
    const m = montage();
    const s = m.scenario;
    const r = await passerCommande(() => {
      const x = s();
      x.commande.plafondClaudeAtteint = true;
      return x;
    });
    expect(r.etat.fini).toBe(true);
    expect(m.appels).toHaveLength(0);
    expect(r.etat.relecture?.bilan).toMatchObject({ passes: 1, raison: "sans-image" });
  });

  it("reprise entre la réponse et la correction : un seul appel par passe", async () => {
    const m = montage({ repondre: (d, n) => ({ defauts: [], lecture: lire(d, n === 1 ? "c0" : undefined), corrections: corrigerC0 }) });
    await passerCommande(m.scenario);
    expect(m.appels.map((a) => a.deuxPasses?.passe)).toEqual([1, 2]);
  });

  it("une carte demandée par la personne, retirée : c'est dit", async () => {
    const m = montage({ demandee: true, repondre: (d) => ({ defauts: [], lecture: lire(d, "c0"), corrections: [] }) });
    const s = m.scenario();
    const r = await passerCommande(() => s);
    expect(r.etat.relecture?.bilan?.demandeesRetirees).toBe(1);
    const qualite = resultatChaine(s.commande, r.etat, false).noteQualite!;
    expect(qualite.alertes.map((a) => a.message).join(" ")).toContain("vous aviez demandé");
  });

  it("éteint : le chemin d'avant, une seule passe, aucune image redemandée", async () => {
    const m = montage({ mode: "eteint", repondre: () => ({ defauts: [] }) });
    const r = await passerCommande(m.scenario);
    expect(m.appels).toHaveLength(1);
    expect(m.appels[0]).not.toHaveProperty("deuxPasses");
    expect(r.etat.relecture).toEqual(expect.objectContaining({ statut: "faite", correction: null }));
    expect(r.etat.relecture).not.toHaveProperty("bilan");
    const livre = resultatChaine(m.scenario().commande, r.etat, false).projetMontage as { relecture: Record<string, unknown> };
    expect(Object.keys(livre.relecture)).toEqual(["defauts", "correction"]);
  });
});

describe("D-15 · textes permis et visage couvert", () => {
  const juger = async (texte: string, visageCache: { elementId: string }[] = []) => {
    const m = montage();
    const s = m.scenario();
    const { etat } = await passerCommande(() => s);
    const regard = [{ nom: "i01", instantSec: 6, partieId: "c0", sorte: "partie" as const, legende: "x", texteAttendu: true, motsDits: [] }];
    const lecture: LectureRegard = { images: [{ nom: "i01", textes: [{ texte, coupe: false, horsCadre: false }], sousTitre: null, pageVide: false, noire: false, illisible: false }] };
    etat.relecture = { statut: "images", passe: 1, regard, reponse: { lecture, corrections: [{ type: "modifierCarte", passageId: "c0", modele: "icone-mot" } as unknown as OperationFacecam] } };
    etat.visageCache = visageCache;
    return conclurePasse({ etat, entrees: s.commande.entrees!, format: null, dureePriseSec: 60, nouvelId: (p) => p });
  };

  it("une phrase des sous-titres recopiée n'est pas un défaut", async () => {
    expect((await juger("l'intelligence artificielle est réservée")).entrees).toBeUndefined();
  });

  it("visage couvert : retrait direct dès la première passe, aucune correction suivie", async () => {
    const r = await juger("Premier titre", [{ elementId: "c0" }]);
    expect(r.relecture.bilan).toMatchObject({ passes: 1, corriges: 0, retires: 1 });
    expect(r.relecture.aRevoir).toEqual([]);
  });
});

describe("D-15 · la porte des images et le réglage figé", () => {
  beforeAll(async () => {
    await preparerMotDePasse("essai-relecture-deux-passes");
  });
  beforeEach(async () => {
    reinitialiserDepots();
    reinitialiserRequete();
    await auth.seConnecter("essai-relecture-deux-passes", false);
    claude.length = 0;
    reponseClaude = { ok: true, donnees: { images: [], corrections: [] } };
  });
  const image = (nom: string, masquee?: boolean) => ({ nom, elementId: "c0", legende: nom, type: "image/jpeg" as const, base64: "AA==", ...(masquee ? { masquee } : {}) });

  it("« aucune » ou image non masquée : zéro appel", async () => {
    expect(await relireImagesDeuxPasses("v-1", [], [image("i01", true)], { passe: 1 })).toEqual({ sansImage: true });
    await ecrireParametre("facecam.imagesClaude", "masquees");
    expect(await relireImagesDeuxPasses("v-1", [], [image("i01")], { passe: 1 })).toEqual({ sansImage: true });
    expect(claude).toHaveLength(0);
  });

  it("« masquees » : les seules images masquées partent, sous leur nom ; sans réponse : null", async () => {
    await ecrireParametre("facecam.imagesClaude", "masquees");
    expect(await relireImagesDeuxPasses("v-1", [], [image("i01", true), image("i02")], { passe: 1 })).toEqual({ lecture: { images: [] }, corrections: [] });
    expect(claude).toEqual([{ role: "relecture-deux-passes-facecam", legendes: ["i01 [c0]"] }]);
    reponseClaude = { ok: false };
    expect(await relireImagesDeuxPasses("v-1", [], [image("i01", true)], { passe: 2 })).toBeNull();
  });

  it("la marque n'est figée que si le réglage est allumé", async () => {
    const modele = (await depots().videos.obtenir("v-04"))!;
    const v: Video = { ...modele, id: "v-d15", formatId: "facecam" };
    await depots().videos.enregistrer(v);
    expect((await construireCommande(v.id)).entrees).not.toHaveProperty("facecamRelecture");
    await ecrireParametre("facecam.relectureDeuxPasses", true);
    expect((await construireCommande(v.id)).entrees).toMatchObject({ facecamRelecture: { passes: 2 } });
  });
});

describe("D-15 · étape 5 : la ligne « Relue avant vous » du compte rendu", () => {
  const notes = (relecture: Record<string, unknown> | undefined) => compteRenduMontage({ entrees: {}, projet: relecture ? { relecture } : {}, effetsRates: [], phraseCout: null }).notes;
  const bilan = (x: Record<string, unknown>) => ({ defauts: [], correction: null, passes: 1, relues: 6, corriges: 0, retires: 0, ...x });

  it("dit ce qui a été fait, sans montant", () => {
    expect(notes(bilan({ corriges: 2, retires: 1 }))).toEqual(["Relue avant vous : 2 défauts corrigés, 1 élément retiré."]);
    expect(notes(bilan({}))).toEqual(["Relue avant vous : aucun défaut."]);
    expect(notes(bilan({ defauts: [{}] }))).toEqual(["Relue avant vous : aucune correction faite."]);
    expect(notes(bilan({ relues: 0, raison: "sans-image" }))).toEqual(["Mesurée par le studio, pas regardée en image."]);
    expect(notes(bilan({ relues: 0, raison: "sans-reponse" }))).toEqual(["Non relue : Claude n'a pas répondu."]);
    expect(notes(bilan({ passes: 2, corriges: 1, raison: "non-revue" }))).toEqual(["Relue avant vous : 1 défaut corrigé. La dernière correction n'a pas été relue."]);
  });

  it("relecture éteinte ou en une passe : aucune note, la clé est absente", () => {
    for (const r of [undefined, { defauts: [], correction: null }]) {
      expect(compteRenduMontage({ entrees: {}, projet: r ? { relecture: r } : {}, effetsRates: [], phraseCout: null })).not.toHaveProperty("notes");
    }
  });
});

describe("D-15 · étape 4 : les animations sont relues, et retirées sans rappeler le choix", () => {
  const anime = (fautive: boolean) => {
    const appels: Demande[] = [];
    const s = scenarioAnime({ entrees: { facecamRelecture: { passes: 2 } } });
    s.ctx.relecture = true;
    const noms = new Map<string, string[]>();
    const soumettre = s.deps.facecam.soumettre.bind(s.deps.facecam);
    const suivre = s.deps.facecam.suivre.bind(s.deps.facecam);
    s.deps.facecam.soumettre = (async (route, d) => {
      const p = d.parametres as { etape?: string; instants?: { nom: string }[] } | undefined;
      if (p?.etape === "images") noms.set(d.idTravail, p.instants!.map((i) => i.nom));
      return soumettre(route, d);
    }) as typeof s.deps.facecam.soumettre;
    s.deps.facecam.suivre = (async (route, id) => {
      const r = await suivre(route, id);
      if (noms.has(id) && r.statut === "termine") return { ...r, resultat: { fichierCle: "", hdr: false, images: noms.get(id)!.map((nom) => ({ nom, cle: `${nom}.jpg`, instantSec: 0, masquee: true })) } };
      return r;
    }) as typeof s.deps.facecam.suivre;
    let choix = 0;
    const plaquette = { modele: "EtiquetteTete", mot: 25, motFin: 28, mots: ["formation"], idee: "outil", raison: "Le sujet se retient écrit." };
    s.deps.animation = { appeler: async () => (choix++, { ok: true as const, donnees: { choix: [plaquette] } }) };
    s.deps.relire = async (d) => {
      appels.push(structuredClone(d));
      return {
        defauts: [],
        corrections: [],
        lecture: { images: d.images.map((i) => ({ nom: i.nom!, textes: fautive && i.elementId?.startsWith("anim:") ? [{ texte: "Gagnez le gros lot", coupe: false, horsCadre: false }] : [], sousTitre: null, pageVide: false, noire: false, illisible: false })) },
      };
    };
    return { s, appels, choix: () => choix };
  };

  /** En simulation la transcription n'est pas relue sur le stockage : ses mots sont rendus après la correction. */
  const jusquALaFin = async (s: ReturnType<typeof scenarioAnime>) => {
    let etat = etatChaineInitial();
    let transcrire: EtatChaine["travaux"]["transcrire"];
    for (let i = 0; i < TOURS_MAX * 2 && !etat.fini && !etat.echec; i++) {
      etat = JSON.parse(JSON.stringify(await avancerChaine(etat, s.commande, s.ctx, s.deps))) as EtatChaine;
      if ((etat.travaux.transcrire?.resultat as { mots?: unknown[] } | undefined)?.mots) transcrire = etat.travaux.transcrire;
      else if (transcrire) etat.travaux.transcrire = transcrire;
      s.horloge.ms += 120_000;
    }
    return etat;
  };

  it("sans défaut : l'animation est montrée à la relecture et reste", async () => {
    const m = anime(false);
    const etat = await jusquALaFin(m.s);
    expect(etat.fini).toBe(true);
    expect(m.appels).toHaveLength(1);
    expect(m.appels[0]!.images.map((i) => i.elementId)).toContain("anim:p1");
    expect(etat.animation?.bloc?.plaquettes).toHaveLength(1);
    expect(etat.relecture?.bilan).toMatchObject({ retires: 0 });
  });

  it("fautive : retirée par une retouche d'animation, vidéo livrée sans elle, aucun second choix", async () => {
    const m = anime(true);
    const etat = await jusquALaFin(m.s);
    expect(etat.fini).toBe(true);
    expect(m.choix()).toBe(1);
    expect(etat.relecture?.entrees?.facecamAnimationRetouches).toEqual([{ type: "retirer", id: "p1" }]);
    expect(etat.animation?.bloc?.plaquettes).toEqual([]);
    expect(etat.animation?.retirees?.map((p) => p.id)).toEqual(["p1"]);
    expect(etat.relecture?.bilan).toMatchObject({ retires: 1 });
  });
});
