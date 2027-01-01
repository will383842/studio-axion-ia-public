/**
 * X-16 : le décor fait par IA, les effets réalistes, le fond flouté et le zoom progressif ne s'allument plus en face
 * caméra, même quand la commande et les dépendances les demandent. Tout simulé.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { EFFETS_RYTHME_REFUSES, VERROUS_FACECAM } from "@/domaine/facecam-verrous";
import { MOUVEMENTS_CONTINUS_ACTIF } from "@/briques/realisation/mouvements-continus";
import { EFFETS_PAR_GENERATEUR, NIVEAUX_EFFECTIFS } from "@/briques/rythme-video/effets/par-generateur";
import { etapesOptionnellesPermises } from "@/moteurs/montage-facecam/accroches";
import { creerMoteurMontageFacecam } from "@/moteurs/montage-facecam";
import { commandeEssai, passerCommande, scenarioComplet, TOURS_MAX, type Scenario } from "./aide-chaine";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("@/services/fabrication", async (original) => ({
  ...(await original<typeof import("@/services/fabrication")>()),
  lancerRetouche: vi.fn(async () => ({ retoucheId: "ret-1", travailId: "trav-1" })),
}));
vi.mock("@/moteurs/montage-facecam/monteur", async (original) => {
  const vrai = await original<typeof import("@/moteurs/montage-facecam/monteur")>();
  return { ...vrai, piloterMonteur: vi.fn(vrai.piloterMonteur) };
});

/** La chaîne complète, avec la commande qui demande le décor (réglage resté allumé). */
const scenarioDecorDemande: Scenario = () => {
  const m = scenarioComplet();
  (m.commande.entrees as Record<string, unknown>).facecamDecorIa = true;
  return m;
};

describe("X-16 · la chaîne", () => {
  it("les trois verrous sont fermés", () => {
    expect(etapesOptionnellesPermises()).toEqual({ decor: false, effetsRealistes: false, logoRecolore: false });
    expect(VERROUS_FACECAM).toEqual(etapesOptionnellesPermises());
  });

  it("décor demandé et effet confirmé : jamais appelés, aucune dépense, la vidéo va au bout sans message", async () => {
    const r = await passerCommande(scenarioDecorDemande);
    expect(r.etat.echec).toBeUndefined();
    expect(r.etat.fini).toBe(true);
    expect(r.tours).toBeLessThan(TOURS_MAX);
    expect(r.etat.decor).toEqual({ statut: "ignore" });
    expect(r.etat.effetsRealistes?.resultats.map((x) => [x.statut, "creditsDebites" in x ? x.creditsDebites : 0])).toEqual([["non-lance", 0]]);
    const appels = (JSON.parse(r.sortie).demandes as [string][]).map((d) => d[0]);
    expect(appels).not.toContain("decor");
    expect(appels).not.toContain("effets");
    expect(r.etat.sauts.map((s) => s.brique)).not.toContain("Le décor");
    expect(r.etat.sauts.map((s) => s.brique)).not.toContain("Un effet réaliste");
  });

  it("pas d'étape « Le décor » à l'écran, même quand la commande le demande", () => {
    const cles = creerMoteurMontageFacecam().etapes(commandeEssai({ facecamDecorIa: true })).map((e) => e.cle);
    expect(cles).toContain("montage");
    expect(cles).not.toContain("decor");
  });
});

describe("X-16 · la matrice du rythme", () => {
  it("aucun effet refusé dans la ligne face caméra, aux quatre niveaux ; l'escalier tient", () => {
    const ligne = EFFETS_PAR_GENERATEUR.facecam;
    NIVEAUX_EFFECTIFS.forEach((niveau, i) => {
      for (const id of EFFETS_RYTHME_REFUSES) expect(ligne[niveau], `${niveau} · ${id}`).not.toContain(id);
      if (i) for (const id of ligne[NIVEAUX_EFFECTIFS[i - 1]]) expect(ligne[niveau]).toContain(id);
    });
    expect(ligne.dynamique).toContain("zoom-impact");
  });

  it("les lignes des autres générateurs n'ont pas bougé", () => {
    const empreinte = (l: unknown) => createHash("sha256").update(JSON.stringify(l)).digest("hex").slice(0, 16);
    const autres = Object.entries(EFFETS_PAR_GENERATEUR).filter(([g]) => g !== "facecam");
    expect(Object.fromEntries(autres.map(([g, l]) => [g, empreinte(l)]))).toEqual({
      "demo-facecam": "e298d5904ffb4a6e",
      avocat: "c4abcdbc00c1a1d8",
      "cas-concret": "4f9fcc12c8bb78a4",
      "tableau-anime": "fd8e09a52b23ea63",
      "image-video": "99e5313c32d5a89d",
      "tutoriel-outil": "4a9414a54e27c1f0",
      "facecam-animee": "76c273878bb72dc6",
      neutre: "97dc1bb400ca2891",
    });
  });
});

describe("X-16 · gardes de lecture", () => {
  const DOSSIER = resolve(__dirname, "../../src/moteurs/montage-facecam");
  const fichiers = (readdirSync(DOSSIER, { recursive: true }) as string[]).filter((f) => f.endsWith(".ts"));

  it("le zoom progressif n'est pas rebranché", () => {
    expect(MOUVEMENTS_CONTINUS_ACTIF).toBe(false);
    expect(fichiers.length).toBeGreaterThan(10);
    for (const f of fichiers) {
      const texte = readFileSync(join(DOSSIER, f), "utf8");
      expect(texte, f).not.toMatch(/from\s+"[^"]*mouvements-continus"/);
      expect(texte, f).not.toMatch(/facecamAnimee\??\.zoomGratuit/);
    }
  });

});

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { ecrireParametre, lireParametre } = await import("@/services/_commun");
const { PARAM_DEMANDES } = await import("@/services/options-payantes");
const { discuterAvecMonteur, deposerJsonGz } = await import("@/services/monteur-facecam");
const { piloterMonteur } = await import("@/moteurs/montage-facecam/monteur");
const { MODELES_ABSENTS } = await import("@/moteurs/montage-facecam/monteur/interdits");

const VIDEO = "v-04";
const MDP = "essai-verrous";
const MOTS = "Bonjour à tous, voici la formation gratuite pour vos équipes.".split(" ").map((mot, i) => ({ mot, debutSec: 0.4 + i * 0.4, finSec: 0.7 + i * 0.4 }));

describe("X-16 · le chat", () => {
  beforeAll(async () => preparerMotDePasse(MDP));
  beforeEach(async () => {
    reinitialiserDepots();
    reinitialiserRequete();
    vi.mocked(piloterMonteur).mockClear();
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("réseau interdit")));
    await auth.seConnecter(MDP, false);
    const v = (await depots().videos.obtenir(VIDEO))!;
    const ver = (await depots().versions.obtenir(v.versionChoisieId!))!;
    await deposerJsonGz("facecam/v-04/transcription.json.gz", { mots: MOTS });
    await depots().videos.modifier(VIDEO, { estDemo: false, formatId: "facecam" });
    await depots().versions.modifier(ver.id, { commande: { ...ver.commande, formatId: "facecam", entrees: { facecam: { transcriptionCle: "facecam/v-04/transcription.json.gz", coupes: { auto: [], retablies: [] }, passages: [], consignes: [], image: {} } } }, estDemo: false });
    await ecrireParametre("budget.mensuel", { centimes: 15_000, devise: "EUR" });
  });
  afterEach(() => vi.unstubAllGlobals());

    it.each(["mets-moi un effet réaliste", "change le décor", "floute le fond"])("« %s » : refus, aucune carte à confirmer, aucun appel à Claude", async (phrase) => {
      const r = await discuterAvecMonteur(VIDEO, phrase);
      expect(r.monteur.confirmation).toBeUndefined();
      expect(piloterMonteur).not.toHaveBeenCalled();
      expect(await lireParametre(PARAM_DEMANDES, [])).toEqual([]);
    });

    it("« zoome doucement » : pas de zoom lent, aucune carte à confirmer", async () => {
      const r = await discuterAvecMonteur(VIDEO, "zoome doucement");
      expect(r.monteur.confirmation).toBeUndefined();
      expect(r.monteur.texte).toMatch(/plan serré|net/i);
      expect(await lireParametre(PARAM_DEMANDES, [])).toEqual([]);
    });

    it("les modèles absents sont toujours 12, sans le texte derrière la tête", () => {
      expect(MODELES_ABSENTS).toHaveLength(12);
      expect(MODELES_ABSENTS as readonly string[]).not.toContain("mot-derriere");
    });
});
