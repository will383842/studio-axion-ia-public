/**
 * X-43 : un seul chat pour la face caméra. Le tableau des actions de l'ancien chat (chacune a une réponse), la règle
 * des chats d'une fiche et le lecteur du réglage `retoucheChat.facecamMonteur` (éteint).
 * Les exemples « faisables » passent par `discuterAvecMonteur` avec un Claude doublé : aucun appel réel, aucune dépense.
 * Limite de cet essai : le double rend l'opération attendue ; il prouve que la phrase arrive au monteur sans être refusée
 * ni détournée, et que l'opération lance une nouvelle version, pas que le vrai Claude la choisira.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";
import { CLE_ESSAI_CLAUDE, fluxReussi, reponseFlux } from "../helpers/g0";
import type { OperationRetouche } from "@/briques/operations";
import { TYPES_OPERATIONS_RETOUCHE } from "@/briques/operations";
import { chatsDeLaFiche, reponseSansEquivalent, SORTS_ACTIONS, type ActionAncienChat } from "@/domaine/un-seul-chat-facecam";
import { trierDemande } from "@/moteurs/montage-facecam/monteur/interdits";
import { TYPES_OPERATION_FACECAM } from "@/moteurs/montage-facecam/monteur/operations";
import { CLE_REGLAGE_PONT_MONTEUR, unSeulChatFacecam } from "@/services/retouche-chat/pont-monteur";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const versions: string[] = [];
vi.mock("@/services/fabrication", async (original) => ({
  ...(await original<typeof import("@/services/fabrication")>()),
  lancerRetouche: async (_videoId: string, _plans: string[], consigne: string) => (versions.push(consigne), { retoucheId: "ret-x43", travailId: "trav-x43" }),
}));
const recalques: string[] = [];
vi.mock("@/services/recalque", async (original) => ({
  ...(await original<typeof import("@/services/recalque")>()),
  appliquerSousTitres: async (videoId: string) => (recalques.push(videoId), { travailId: "trav-st", versionId: "ver-st" }),
}));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const credits = await import("@/services/credits");
const gc = await import("@/services/generation-claude");
const { ecrireParametre } = await import("@/services/_commun");
const { creerLecteurAnthropic } = await import("@/fournisseurs/credits/suivis");
const { discuterAvecMonteur, deposerJsonGz } = await import("@/services/monteur-facecam");

const EN_PLUS = ["plaquette-retirer", "plaquette-decaler", "changer-extrait"] as const;
const TOUTES: ActionAncienChat[] = [...TYPES_OPERATIONS_RETOUCHE, ...EN_PLUS];

const PAS_ENCORE: Partial<Record<ActionAncienChat, string>> = {
  "decaler-scene": "Pas encore possible par message : déplacez-la dans « Cartes et effets ».",
  "plaquette-decaler": "Pas encore possible par message : déplacez-la dans « Cartes et effets ».",
  "changer-transition": "Vos plans changent par une coupe nette : il n'y a pas de transition à choisir.",
  "changer-habillage": "Pas encore possible : les couleurs sont celles de la charte.",
  deplacer: "Pas encore possible : je garde l'ordre de votre prise.",
  "modifier-script": "Votre voix est votre prise : je peux couper un passage, pas changer vos mots.",
  "changer-extrait": "Cette vidéo ne montre aucun extrait : il n'y a rien à changer.",
};

describe("X-43 · le tableau des actions de l'ancien chat", () => {
  it("a une ligne par type d'OperationRetouche, plus trois, et rien d'autre", () => {
    expectTypeOf<ActionAncienChat>().toEqualTypeOf<OperationRetouche["type"] | (typeof EN_PLUS)[number]>();
    expect(Object.keys(SORTS_ACTIONS).sort()).toEqual([...TOUTES].sort());
  });

  it.each(TOUTES)("%s : le bon sort", (action) => {
    const sort = SORTS_ACTIONS[action];
    const phrase = PAS_ENCORE[action];
    if (phrase === undefined) expect(sort.fait).toBe(true);
    else expect(sort).toMatchObject({ fait: false, phrase });
  });
});

const PHRASES_SANS_EQUIVALENT: [string, ActionAncienChat][] = [
  ["Déplace la carte plus tôt", "decaler-scene"],
  ["décale cette animation à 0:20", "decaler-scene"],
  ["déplace la plaquette", "plaquette-decaler"],
  ["Change la transition.", "changer-transition"],
  ["mets une transition entre les plans", "changer-transition"],
  ["change les couleurs de la vidéo", "changer-habillage"],
  ["peux-tu changer le fond ?", "changer-habillage"],
  ["change l'ordre des phrases", "deplacer"],
  ["mets la fin au début", "deplacer"],
  ["change mes mots", "modifier-script"],
  ["réécris mon script", "modifier-script"],
  ["change l'extrait", "changer-extrait"],
];

describe("X-43 · réponse aux demandes sans équivalent", () => {
  it.each(PHRASES_SANS_EQUIVALENT)("« %s » : la phrase de %s", (demande, action) => {
    const sort = SORTS_ACTIONS[action];
    expect(sort.fait).toBe(false);
    expect(reponseSansEquivalent(demande)).toBe(sort.fait ? null : sort.phrase);
  });

  it.each([
    "change le fond de la carte",
    "change la couleur du fond de la carte",
    "coupe la transition où je dis euh",
    "change la transition et coupe le début",
    "retire la carte à 0:20",
    "change mes sous-titres",
    "Que puis-je demander ?",
    "",
  ])("« %s » : laissée au monteur", (demande) => {
    expect(reponseSansEquivalent(demande)).toBeNull();
  });

  it("aucun exemple faisable n'est pris pour une demande sans équivalent", () => {
    for (const action of TOUTES) {
      const sort = SORTS_ACTIONS[action];
      if (sort.fait) expect(reponseSansEquivalent(sort.exemple), action).toBeNull();
    }
  });
});

describe("X-43 · la règle des chats d'une fiche", () => {
  it("allumée : un seul chat pour les deux formats face caméra", () => {
    expect(chatsDeLaFiche({ formatId: "facecam", unSeul: true })).toEqual({ commun: false, demander: "lecture", monteur: true });
    expect(chatsDeLaFiche({ formatId: "facecam-animee", unSeul: true })).toEqual({ commun: false, demander: "formulaire", monteur: false });
  });
  it("éteinte : comme aujourd'hui", () => {
    expect(chatsDeLaFiche({ formatId: "facecam", unSeul: false })).toEqual({ commun: true, demander: "aucun", monteur: true });
    expect(chatsDeLaFiche({ formatId: "facecam-animee", unSeul: false })).toEqual({ commun: true, demander: "formulaire", monteur: false });
  });
  it("les autres formats ne changent pas, allumé ou non", () => {
    for (const formatId of ["avocat", "image-video", "tutoriel-outil", "video-longue", "demo-facecam", "tableau-anime", "cas-concret"]) {
      for (const unSeul of [true, false]) expect(chatsDeLaFiche({ formatId, unSeul }), formatId).toEqual({ commun: true, demander: "formulaire", monteur: false });
    }
  });
});

describe("X-43 · le lecteur du réglage", () => {
  it("seul true allume ; une lecture en panne éteint", async () => {
    const lues: [string, unknown][] = [];
    expect(await unSeulChatFacecam(async (id, defaut) => (lues.push([id, defaut]), true))).toBe(true);
    expect(lues).toEqual([[CLE_REGLAGE_PONT_MONTEUR, false]]);
    expect(CLE_REGLAGE_PONT_MONTEUR).toBe("retoucheChat.facecamMonteur");
    for (const valeur of [undefined, null, false, "true", 1]) expect(await unSeulChatFacecam(async () => valeur), String(valeur)).toBe(false);
    expect(await unSeulChatFacecam(async () => Promise.reject(new Error("base")))).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* Les exemples « faisables », envoyés au monteur                       */
/* ------------------------------------------------------------------ */

const MDP = "essai-x43-un-seul-chat";
const VIDEO = "v-04";
const CLE_TRANSCRIPTION = "facecam/v-04/transcription.json.gz";
const MOTS = Array.from({ length: 80 }, (_, i) => ({ mot: i === 4 ? "bonsoir" : `mot${i}`, debutSec: i * 0.5, finSec: i * 0.5 + 0.4 }));
const env = (type: string, p: Record<string, unknown>) => ({ type, parametres: JSON.stringify(p) });
const carteEnPlace = { id: "pas-x43", type: "carte", debutMot: 40, finMot: 44, operation: { type: "ajouterCarte", debutMot: 40, finMot: 44, modele: "chiffre", textes: ["3", "clients"], html: null, disposition: "ecran-partage", description: "chiffre 3", animationGardeeId: null } };

/** Ce que le double de Claude rend pour chaque action faite par Claude. */
const OPERATIONS: Partial<Record<ActionAncienChat, { type: string; parametres: string }>> = (() => {
  const carte = env("ajouterCarte", { debutMot: 10, finMot: 14, modele: "chiffre", textes: ["3", "clients"], html: null, disposition: "ecran-partage", description: "chiffre 3", animationGardeeId: null });
  const retirer = env("retirer", { passageId: "pas-x43" });
  const modifier = env("modifierCarte", { passageId: "pas-x43", modele: "titre" });
  return {
    "ajouter-chiffre": carte,
    "ajouter-piece": carte,
    "retirer-piece": retirer,
    "retirer-scene": retirer,
    "plaquette-retirer": retirer,
    "changer-brique": modifier,
    "remplacer-piece": modifier,
    "couper-mots": env("couper", { debutMot: 20, finMot: 24, raison: "passage demandé" }),
    "changer-son": env("son", { action: "bruitage", precision: "whoosh", debutMot: 24, mot: 24 }),
    "ajuster-zoom": env("zoom", { debutMot: 40, finMot: 44, style: "punch-in", cible: "visage" }),
  };
})();

let appelsClaude = 0;
let reponseClaude: unknown = null;

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});
beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  versions.length = 0;
  recalques.length = 0;
  appelsClaude = 0;
  const interdit = (async () => {
    throw new Error("réseau interdit");
  }) as typeof fetch;
  vi.stubGlobal("fetch", interdit);
  await auth.seConnecter(MDP, false);
  credits.injecterLecteursPourEssai([creerLecteurAnthropic({ ANTHROPIC_API_KEY: CLE_ESSAI_CLAUDE }, interdit)], ["anthropic"]);
  await ecrireParametre("fournisseur.texte-reseaux", "claude");
  await ecrireParametre("budget.mensuel", { centimes: 15_000, devise: "EUR" });
  await credits.declarerRecharge("anthropic", 500);
  gc.injecterClaudePourEssai({
    cle: CLE_ESSAI_CLAUDE,
    attenteMs: () => 0,
    fetch: (async () => (appelsClaude++, reponseFlux(fluxReussi({ texte: JSON.stringify(reponseClaude), modele: "claude-opus-5-5" })))) as typeof fetch,
  });
  await deposerJsonGz(CLE_TRANSCRIPTION, { mots: MOTS });
  const v = (await depots().videos.obtenir(VIDEO))!;
  await depots().videos.modifier(VIDEO, { estDemo: false, formatId: "facecam" });
  const ver = (await depots().versions.obtenir(v.versionChoisieId!))!;
  const entrees = { facecam: { transcriptionCle: CLE_TRANSCRIPTION, passages: [carteEnPlace], coupes: { auto: [], retablies: [] } } };
  await depots().versions.modifier(ver.id, { commande: { ...ver.commande, formatId: "facecam", entrees }, estDemo: false, statut: "prete" });
});
afterEach(() => {
  vi.unstubAllGlobals();
  credits.injecterLecteursPourEssai(null);
  gc.injecterClaudePourEssai(null);
});

describe("X-43 · chaque exemple faisable est pris par le monteur", () => {
  it.each(["changer-mot", "changer-sous-titre"] as const)("%s : corrigé sans appel à Claude", async (action) => {
    const sort = SORTS_ACTIONS[action];
    if (!sort.fait) throw new Error("faisable attendu");
    const { monteur } = await discuterAvecMonteur(VIDEO, sort.exemple);
    expect(appelsClaude).toBe(0);
    expect(versions.length + recalques.length, monteur.texte).toBe(1);
  });

  it.each(Object.keys(OPERATIONS) as ActionAncienChat[])("%s : l'exemple arrive au monteur et lance une version", async (action) => {
    const sort = SORTS_ACTIONS[action];
    if (!sort.fait) throw new Error("faisable attendu");
    const op = OPERATIONS[action]!;
    expect(TYPES_OPERATION_FACECAM).toContain(op.type);
    expect(trierDemande(sort.exemple).permis).toBe(sort.exemple);
    reponseClaude = { reponse: "C'est fait.", operations: [op], consignes: [{ consigneId: "fil", comprise: true, resume: "fait", operations: [0] }] };
    const { monteur } = await discuterAvecMonteur(VIDEO, sort.exemple);
    expect(appelsClaude, monteur.texte).toBeGreaterThanOrEqual(1);
    expect(versions, monteur.texte).toHaveLength(1);
  });

  it("toute action faisable est essayée (sauf le niveau d'animation, plus bas)", () => {
    const essayees = [...Object.keys(OPERATIONS), "changer-mot", "changer-sous-titre", "ajouter-dynamisme"];
    expect(essayees.sort()).toEqual(TOUTES.filter((a) => SORTS_ACTIONS[a].fait).sort());
  });

  // D-23 : l'ordre `niveauAnimation` existe mais le chat ne le lit pas encore. Rougira quand il sera branché.
  it.fails("ajouter-dynamisme : « plus d'animations » est une opération du chat", () => {
    expect(TYPES_OPERATION_FACECAM).toContain("niveauAnimation");
  });
});

describe("X-33b · le début se choisit sur la page", () => {
  it("réglage allumé : « Commencer plus fort » ; éteint : la phrase d'aujourd'hui", () => {
    expect(reponseSansEquivalent("mets cette phrase au début", { ouverture: true })).toContain("Commencer plus fort");
    expect(reponseSansEquivalent("mets cette phrase au début")).toBe("Pas encore possible : je garde l'ordre de votre prise.");
  });
});
