/**
 * Raccords réels du tableau de bord (G4-09c-b-1). DOUBLES partout : aucun appel réel, 0 €. DONNÉE ENTIÈREMENT FICTIVE.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandeFabrication } from "@/domaine/types";
import { chaineMontageDonnees } from "@/moteurs/montage-donnees/chaine";
import { definitionDonnees } from "@/moteurs/montage-donnees";
import { brancherTableauDeBord, dependancesDonnees, type BranchementsTdb, type PortsTableauDeBord } from "@/services/tableau-de-bord-branchements";

const donnee = {
  version: "tableau-de-bord.v1",
  titre: "Tableau exemple",
  periode: { debut: "2026-01-01", fin: "2026-03-31", libelle: "premier trimestre exemple" },
  source: "Outil exemple",
  indicateurs: [
    { id: "ca-fevrier", libelle: "Chiffre d'affaires de février", valeur: 10200, unite: "€", precision: 0, sens: "hausse-bonne" },
    { id: "ca-mars", libelle: "Chiffre d'affaires de mars", valeur: 12480, unite: "€", precision: 0, sens: "hausse-bonne" },
  ],
  series: [],
  comparaisons: [{ avant: "ca-fevrier", apres: "ca-mars" }],
  alertes: [],
  calculs: [{ id: "evolution", formule: "ca-mars / ca-fevrier * 100 - 100", resultat: (12480 / 10200) * 100 - 100 }],
};

const commande = (surcharge: Record<string, unknown> = {}): CommandeFabrication =>
  ({ videoId: "v-test", origine: "studio", ratios: ["4:5"], distribution: [{ personnageId: "p-1", role: "voix" }], entrees: { montageDonnees: { donnee } }, ...surcharge }) as unknown as CommandeFabrication;

function double(etats: ({ statut: string; sortieCle?: string; erreur?: { message: string } })[] = [{ statut: "en_cours" }, { statut: "termine", sortieCle: "cle/sortie.mp4" }]) {
  const lire = vi.fn(async (e: { texte: string }) => ({ fichierCle: "cle/voix.mp3", dureeSec: 5, mots: e.texte.split(/\s+/).filter(Boolean).map((mot, i) => ({ mot, debutSec: i * 0.4, finSec: (i + 1) * 0.4 })) }));
  const soumettre = vi.fn(async (d: { idRendu: string }) => ({ idRendu: d.idRendu }));
  const suite = [...etats];
  const etat = vi.fn(async () => (suite.length > 1 ? suite.shift()! : suite[0]!));
  const signer = vi.fn(async (lectures: Record<string, string>, depots: { cle: string }[]) => ({
    lectures: Object.fromEntries(Object.entries(lectures).map(([n, c]) => [n, `https://signe.invalide/${c}`])),
    depots: Object.fromEntries(depots.map((d) => [d.cle, `https://depot.invalide/${d.cle}`])),
  }));
  const b = {
    env: "dev",
    voix: { voix: () => ({ lire }), idVoix: "id-ext", reglages: undefined, tauxUsdEur: 1, fournisseurVoix: "heygen" },
    montage: { rendu: () => ({ soumettre, etat }), signer, cle: (c: { videoId: string }, nom: string) => `studio/dev/videos/${c.videoId}/${nom}`, garde: { delaiMs: 60_000 } },
  } as unknown as BranchementsTdb;
  const branchements = vi.fn(async () => b);
  const reserverCredits = vi.fn(async () => {});
  const engage = vi.fn(async () => 0);
  const narration = vi.fn(async () => null);
  const ports: PortsTableauDeBord = { branchements, reserverCredits, engage, narration: narration as never, lecturesMax: async () => 2, attendre: async () => {}, tarifCentimesParCaractere: 0.03 };
  return { lire, soumettre, etat, signer, branchements, reserverCredits, engage, narration, ports };
}

const ancien = process.env.STUDIO_RENDU_URL;
beforeEach(() => {
  process.env.STUDIO_RENDU_URL = "http://studio-rendu.invalide";
});
afterEach(() => {
  if (ancien === undefined) delete process.env.STUDIO_RENDU_URL;
  else process.env.STUDIO_RENDU_URL = ancien;
});

describe("dépendances : pause et refus", () => {
  it("entrées absentes ou STUDIO_RENDU_URL vide : null (pause, rien n'est payé)", () => {
    const d = double();
    expect(dependancesDonnees(commande({ entrees: {} }), { voixActive: true }, d.ports)).toBeNull();
    process.env.STUDIO_RENDU_URL = "";
    expect(dependancesDonnees(commande(), { voixActive: true }, d.ports)).toBeNull();
    expect(d.branchements).not.toHaveBeenCalled();
  });

  it("personnage absent : refus de l'étape (voix), 0 réservation, 0 lecture", async () => {
    const d = double();
    const deps = dependancesDonnees(commande({ distribution: [] }), { voixActive: true }, d.ports)!;
    expect(deps).not.toBeNull();
    await expect(deps.voix!.lire("Bonjour à tous")).rejects.toThrow(/personnage/);
    expect(d.reserverCredits).not.toHaveBeenCalled();
    expect(d.lire).not.toHaveBeenCalled();
  });

  it("voix non résolue (lève) : refus de l'étape, 0 réservation", async () => {
    const d = double();
    d.ports.branchements = async () => {
      throw new Error("La voix n'est pas reliée.");
    };
    const deps = dependancesDonnees(commande(), { voixActive: true }, d.ports)!;
    await expect(deps.voix!.lire("Bonjour")).rejects.toThrow(/reliée/);
    expect(d.reserverCredits).not.toHaveBeenCalled();
  });

  it("voixActive false : vidéo muette, aucune voix proposée, 0 réservation", async () => {
    const d = double();
    const deps = dependancesDonnees(commande(), { voixActive: false }, d.ports)!;
    expect(deps.voix).toBeUndefined();
    const r = await chaineMontageDonnees(commande().entrees as Record<string, unknown>, { ...(deps.voix ? { voix: deps.voix } : {}) });
    expect(r.ok && r.muette).toBe(true);
    expect(d.reserverCredits).not.toHaveBeenCalled();
  });
});

describe("voix : réservation ; coût calculé et affiché, jamais bloquant", () => {
  it("réservée UNE fois, AVANT la lecture, plafond cumulé lu avant", async () => {
    const d = double();
    const ordre: string[] = [];
    d.engage.mockImplementation(async () => (ordre.push("engage"), 0));
    d.reserverCredits.mockImplementation(async () => void ordre.push("reserver"));
    d.lire.mockImplementation(async () => (ordre.push("lire"), { fichierCle: "k", dureeSec: 1, mots: [] }));
    const deps = dependancesDonnees(commande(), { voixActive: true }, d.ports)!;
    await deps.voix!.lire("a".repeat(500));
    await deps.voix!.lire("a".repeat(500));
    expect(d.reserverCredits).toHaveBeenCalledTimes(1);
    expect(ordre.slice(0, 3)).toEqual(["engage", "reserver", "lire"]);
    const [origine, e, demande] = d.reserverCredits.mock.calls[0] as unknown as [string, { total: number; fournisseur: string }, { videoId: string; travailId: string }];
    expect(origine).toBe("studio");
    expect(e.total).toBe(30); // ⌈500 × 0,03⌉ × 2 lectures
    expect(demande.travailId.startsWith("tbvoix-")).toBe(true);
  });

  it("au-dessus de 100 ¢ : AUCUN refus, le coût est affiché, réservé puis lu (décision du 02/12)", async () => {
    const d = double();
    const afficherCout = vi.fn();
    const deps = dependancesDonnees(commande(), { voixActive: true }, { ...d.ports, afficherCout })!;
    await deps.voix!.lire("a".repeat(2000)); // ⌈2000 × 0,03⌉ = 60 × 2 lectures = 120 ¢
    expect(afficherCout).toHaveBeenCalledWith({ videoId: "v-test", demandeCentimes: 120, engageCentimes: 0, totalCentimes: 120, indicationCentimes: 100 });
    expect(d.reserverCredits).toHaveBeenCalledTimes(1);
    expect(d.lire).toHaveBeenCalledTimes(1);
  });

  it("2e fabrication : 50 ou 80 ¢ déjà engagés, la voix passe dans les deux cas et le total cumulé est affiché", async () => {
    for (const engage of [50, 80]) {
      const d = double();
      d.engage.mockImplementation(async () => engage);
      const afficherCout = vi.fn();
      const deps = dependancesDonnees(commande(), { voixActive: true }, { ...d.ports, afficherCout })!;
      await deps.voix!.lire("a".repeat(800)); // 24 ¢ × 2 = 48 ¢
      expect(afficherCout).toHaveBeenCalledWith(expect.objectContaining({ demandeCentimes: 48, engageCentimes: engage, totalCentimes: engage + 48 }));
      expect(d.reserverCredits).toHaveBeenCalledTimes(1);
      expect(d.lire).toHaveBeenCalledTimes(1);
    }
  });

  it("déjà engagé négatif, illisible ou en échec : compté pour 0, la voix passe", async () => {
    for (const faux of [async () => -10, async () => Number.NaN, async () => { throw new Error("dépôt illisible"); }]) {
      const d = double();
      d.engage.mockImplementation(faux);
      const afficherCout = vi.fn();
      await dependancesDonnees(commande(), { voixActive: true }, { ...d.ports, afficherCout })!.voix!.lire("Bonjour");
      expect(afficherCout).toHaveBeenCalledWith(expect.objectContaining({ engageCentimes: 0 }));
      expect(d.lire).toHaveBeenCalledTimes(1);
    }
  });
});

describe("voix : le cumul RÉEL est lu dans les dépôts (sans port `engage`)", () => {
  const ligne = (etape: string, nature: string, centimes: number) => ({ etape, nature, total: { centimes } });
  const depense = (videoId: string, lignes: ReturnType<typeof ligne>[]) => ({ videoId, lignes });
  const reservation = (videoId: string, travailId: string | undefined, statut: string, centimes: number) => ({ videoId, travailId, statut, centimes });
  function fauxDepots(depenses: unknown[], reservations: unknown[]) {
    vi.resetModules();
    vi.doMock("@/services/_commun", () => ({
      depots: () => ({
        depenses: { lister: async (f: (x: never) => boolean) => depenses.filter((x) => f(x as never)) },
        reservations: { lister: async (f: (x: never) => boolean) => reservations.filter((x) => f(x as never)) },
      }),
    }));
  }
  afterEach(() => {
    vi.doUnmock("@/services/_commun");
    vi.resetModules();
  });
  // 800 caractères × 0,03 = 24 ¢ × 2 lectures = 48 ¢.
  const TEXTE = "a".repeat(800);
  const sansEngage = (d: ReturnType<typeof double>) => {
    const reste: PortsTableauDeBord = { ...d.ports };
    delete reste.engage;
    return dependancesDonnees(commande(), { voixActive: true }, reste)!;
  };

  it("(a) 50 ¢ réels (ligne « Voix tableau de bord · lecture ») + 30 ¢ réservés tbvoix- = 80 engagés : la voix passe, 128 ¢ au total sont affichés", async () => {
    const d = double();
    fauxDepots([depense("v-test", [ligne("Voix tableau de bord · lecture", "reel", 50)])], [reservation("v-test", "tbvoix-v-test-abc", "active", 30)]);
    const afficherCout = vi.fn();
    await dependancesDonnees(commande(), { voixActive: true }, (({ engage: _e, ...r }) => ({ ...r, afficherCout }))(d.ports))!.voix!.lire(TEXTE);
    expect(afficherCout).toHaveBeenCalledWith(expect.objectContaining({ engageCentimes: 80, totalCentimes: 128 }));
    expect(d.reserverCredits).toHaveBeenCalledTimes(1);
  });

  it("(a bis) 50 ¢ réels seuls : 98 ¢ au total, la voix passe (le cumul n'est pas exagéré)", async () => {
    const d = double();
    fauxDepots([depense("v-test", [ligne("Voix tableau de bord · lecture", "reel", 50)])], []);
    await sansEngage(d).voix!.lire(TEXTE);
    expect(d.reserverCredits).toHaveBeenCalledTimes(1);
    expect(d.lire).toHaveBeenCalledTimes(1);
  });

  it("(b) ne comptent PAS : autre vidéo, autre préfixe, nature estime, réservation libérée ou consommée, travailId sans tbvoix-", async () => {
    const d = double();
    fauxDepots(
      [
        depense("autre-video", [ligne("Voix tableau de bord · lecture", "reel", 90)]),
        depense("v-test", [ligne("Narration · lecture", "reel", 90), ligne("Voix tableau de bord · lecture", "estime", 90)]),
      ],
      [
        reservation("v-test", "tbvoix-v-test-a", "liberee", 90),
        reservation("v-test", "tbvoix-v-test-b", "consommee", 90),
        reservation("v-test", "autre-travail", "active", 90),
        reservation("v-test", undefined, "active", 90),
        reservation("autre-video", "tbvoix-autre-a", "active", 90),
      ],
    );
    await sansEngage(d).voix!.lire(TEXTE);
    expect(d.reserverCredits).toHaveBeenCalledTimes(1);
    expect(d.lire).toHaveBeenCalledTimes(1);
  });
});

describe("ports par défaut : la VRAIE porte d'argent et la narration réelle (modules doublés)", () => {
  afterEach(() => {
    vi.doUnmock("@/services/credits");
    vi.doUnmock("@/services/narration-tableau-claude");
    vi.resetModules();
  });

  it("sans ports.reserverCredits : verifierEtReserverSelonOrigine(origine de la commande, lignes préfixées estimées, travailId tbvoix-), lecture APRÈS", async () => {
    const ordre: string[] = [];
    const verifier = vi.fn(async () => void ordre.push("reserver"));
    vi.resetModules();
    vi.doMock("@/services/credits", () => ({ verifierEtReserverSelonOrigine: verifier }));
    const mod = await import("@/services/tableau-de-bord-branchements");
    const d = double();
    d.lire.mockImplementation(async () => (ordre.push("lire"), { fichierCle: "k", dureeSec: 1, mots: [] }));
    const reste: PortsTableauDeBord = { ...d.ports };
    delete reste.reserverCredits;
    await mod.dependancesDonnees(commande({ origine: "usine" }), { voixActive: true }, reste)!.voix!.lire("a".repeat(500));
    expect(verifier).toHaveBeenCalledTimes(1);
    const a = verifier.mock.calls[0] as unknown as [string, { lignes: { etape: string; nature: string; quantite: number; unite: string; fournisseur: string; prixUnitaire: { centimes: number } }[]; total: { centimes: number } }, number, string, { videoId: string; travailId: string }];
    expect(a[0]).toBe("usine");
    expect(a[1].lignes[0]!.etape.startsWith(mod.PREFIXE_ETAPE_VOIX_TDB)).toBe(true);
    expect(a[1].lignes[0]!.nature).toBe("estime");
    // Ces lignes nourrissent le plafond CUMULÉ par vidéo (credits.ts les convertit en montant) : quantité, unité et fournisseur sont tenus.
    expect(a[1].lignes[0]!.quantite).toBe(1000);
    expect(a[1].lignes[0]!.unite).toBe("caractere");
    expect(a[1].lignes[0]!.fournisseur).toBe("heygen");
    expect(a[1].lignes[0]!.prixUnitaire.centimes).toBe(Math.round(0.03));
    expect(a[1].total.centimes).toBe(30);
    expect(a[2]).toBe(30);
    expect(a[4].videoId).toBe("v-test");
    expect(a[4].travailId.startsWith(mod.PREFIXE_TRAVAIL_VOIX_TDB)).toBe(true);
    expect(ordre).toEqual(["reserver", "lire"]);
  });

  it("sans ports.narration : portNarrationClaude(videoId, origine de la commande) appelé une fois", async () => {
    const port = vi.fn(() => vi.fn(async () => null));
    vi.resetModules();
    vi.doMock("@/services/narration-tableau-claude", () => ({ portNarrationClaude: port }));
    const mod = await import("@/services/tableau-de-bord-branchements");
    const d = double();
    const reste: PortsTableauDeBord = { ...d.ports };
    delete reste.narration;
    mod.dependancesDonnees(commande({ origine: "usine" }), { voixActive: false }, reste);
    expect(port).toHaveBeenCalledTimes(1);
    expect(port).toHaveBeenCalledWith("v-test", "usine");
  });
});

describe("narration et chaîne", () => {
  it("narration appelée une fois ; null ⇒ texte gratuit, la chaîne réussit avec la voix réservée une fois", async () => {
    const d = double();
    const deps = dependancesDonnees(commande(), { voixActive: true }, d.ports)!;
    const r = await chaineMontageDonnees(commande().entrees as Record<string, unknown>, { voix: deps.voix, narration: deps.narration as never });
    expect(r.ok).toBe(true);
    expect(d.narration).toHaveBeenCalledTimes(1);
    expect(d.reserverCredits).toHaveBeenCalledTimes(1);
    expect(d.lire).toHaveBeenCalledTimes(1);
  });

  it("retouche : l'état repart après « plan », ni voix ni narration rappelées", () => {
    const d = double();
    dependancesDonnees(commande(), { voixActive: true }, d.ports);
    const def = definitionDonnees(() => null);
    const reprise = { plan: { plan: {} } as never, proprietes: { plan: {} } as never };
    expect(def.reprise!.etatPourRetouche(reprise, {} as never, []).faites).toEqual(["reception", "plan"]);
    expect(d.lire).not.toHaveBeenCalled();
    expect(d.narration).not.toHaveBeenCalled();
    expect(d.reserverCredits).not.toHaveBeenCalled();
  });
});

describe("rendu", () => {
  it("soumis sous un idRendu stable, adresse de la voix SIGNÉE dans les propriétés, entrees vide, suivi en_cours puis termine", async () => {
    const d = double();
    const deps = dependancesDonnees(commande(), { voixActive: true }, d.ports)!;
    const sortie = await deps.monter("4:5", { plan: {} as never, audio: "studio/dev/audio/v-test/voix.mp3" });
    expect(sortie).toEqual({ fichierCle: "cle/sortie.mp4" });
    expect(d.soumettre).toHaveBeenCalledTimes(1);
    const demande = d.soumettre.mock.calls[0]![0] as unknown as { idRendu: string; entrees: unknown; operation: string; parametres: { composition: string; proprietes: { audio?: string } } };
    expect(demande.idRendu).toMatch(/^tdb-tbvoix-v-test-[a-z0-9]+-45-0$/);
    expect(demande.entrees).toEqual({});
    expect(demande.operation).toBe("composition");
    expect(demande.parametres.composition).toBe("MontageDonnees");
    expect(demande.parametres.proprietes.audio).toBe("https://signe.invalide/studio/dev/audio/v-test/voix.mp3");
    expect(d.etat).toHaveBeenCalledTimes(2);
    expect(d.reserverCredits).not.toHaveBeenCalled(); // le rendu ne coûte rien
  });

  it("échec du rendu : refus de l'étape avec une phrase", async () => {
    const d = double([{ statut: "echec", erreur: { message: "Rendu refusé." } }]);
    const deps = dependancesDonnees(commande(), { voixActive: false }, d.ports)!;
    await expect(deps.monter("4:5", { plan: {} as never })).rejects.toThrow(/Rendu refusé/);
  });
});

describe("chargement : seul boucle.ts charge le service ; voix éteinte par défaut (seul true exact allume)", () => {
  it("boucle.ts est le seul importeur ; brancherTableauDeBord n'est appelée que par son propre fichier", () => {
    const racine = join(process.cwd(), "src");
    const fichiers: string[] = [];
    const parcourir = (d: string) => {
      for (const n of readdirSync(d)) {
        const f = join(d, n);
        if (statSync(f).isDirectory()) parcourir(f);
        else if (/\.(ts|tsx)$/.test(n)) fichiers.push(f);
      }
    };
    parcourir(racine);
    const propre = (f: string) => f.endsWith("tableau-de-bord-branchements.ts");
    expect(fichiers.filter((f) => !propre(f) && /tableau-de-bord-branchements/.test(readFileSync(f, "utf8"))).map((f) => f.slice(racine.length - 3).replaceAll("\\", "/"))).toEqual(["src/services/boucle.ts"]);
    expect(fichiers.filter((f) => !propre(f) && /brancherTableauDeBord\s*\(/.test(readFileSync(f, "utf8")))).toEqual([]);
    expect(typeof brancherTableauDeBord).toBe("function");
  });

  it("réglage tableauDeBord.voix : défaut false, comparé à true exact", () => {
    const source = readFileSync(join(process.cwd(), "src", "services", "tableau-de-bord-branchements.ts"), "utf8");
    expect(source).toMatch(/lireParametre<unknown>\("tableauDeBord\.voix", false\)/);
    expect(source).toMatch(/etatVoix\.vu = v === true/);
    expect(source).not.toMatch(/PLAFOND_VOIX|plafondCentimes/);
  });
});
