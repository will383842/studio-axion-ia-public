/** Modèle et effort Claude du face caméra, réglés en base. Aucun appel réel : la base et le chemin de dépense sont doublés. */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const base = new Map<string, unknown>();
let enPanne = false;
const journal: { type: string; message: string; entite?: { type: string; id: string } }[] = [];
let journalEnPanne = false;

vi.mock("server-only", () => ({}));
vi.mock("@/services/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/auth")>()),
  exigerSession: async () => ({ id: "s-1" }),
}));
vi.mock("@/services/_commun", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/_commun")>()),
  lireParametre: async (id: string, defaut: unknown) => {
    if (enPanne) throw new Error("base illisible");
    return base.get(id) ?? defaut;
  },
  journaliser: async (type: string, message: string, entite?: { type: string; id: string }) => {
    if (journalEnPanne) throw new Error("journal illisible");
    journal.push({ type, message, entite });
  },
}));

type Role = import("@/generateur/roles/types").DefinitionRole;
const appels: { role: Role; etape: string }[] = [];
let reponse: Record<string, unknown> = {};
vi.mock("@/services/depense-claude-video", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/depense-claude-video")>()),
  executerRolePourVideo: async (_videoId: string, role: Role, _entree: unknown, options: { etape: string }) => {
    appels.push({ role, etape: options.etape });
    return reponse;
  },
}));

const { MODELES_PERMIS, modelePour, effortPour, roleRegle, surveillerCout } = await import("@/services/modele-facecam");
const { MODELE_ECRITURE, TARIFS_CLAUDE, tarifConnu, tarifDe } = await import("@/fournisseurs/claude/tarifs");
const { MODELE_RETOUCHE_CHAT } = await import("@/services/retouche-chat/comprendre");
const { MODELE_CLAUDE_VIDEO } = await import("@/services/demo-facecam-claude");
const { construireRequete } = await import("@/generateur/roles/types");
const { roleRealisateurV4, entreeRoleRealisateurV4 } = await import("@/moteurs/montage-facecam-animee/realisateur/role-v4");
const { roleMonteurFacecam } = await import("@/moteurs/montage-facecam/monteur");
const { outilsFacecamAnimee } = await import("@/services/facecam-animee");
const { discuterAvecMonteur, monteurPourFabrication } = await import("@/services/monteur-facecam");
const { ID_FORMAT_FACECAM } = await import("@/services/monteur-facecam");
const { depots, reinitialiserDepots } = await import("@/donnees/memoire");

const NOUVEAU = "claude-opus-5-6";
const alertes = () => journal.filter((e) => e.type === "budget");
const reussi = (plus: Record<string, unknown> = {}) => ({ ok: true, simule: false, coutUsd: 0.01, modele: MODELE_ECRITURE, ...plus });

beforeEach(async () => {
  base.clear();
  enPanne = false;
  journalEnPanne = false;
  journal.length = 0;
  appels.length = 0;
  reponse = reussi();
  reinitialiserDepots();
  await depots().videos.enregistrer({ id: "v-1" } as never);
});

describe("modèle et effort d'un rôle", () => {
  const AUJOURDHUI = [
    ["realisateur", MODELE_ECRITURE, "low"],
    ["plan-scenes", MODELE_CLAUDE_VIDEO, "high"],
    ["monteur", MODELE_ECRITURE, "high"],
    ["retouche", MODELE_RETOUCHE_CHAT, "high"],
  ] as const;

  it.each(AUJOURDHUI)("%s sans réglage : la valeur d'aujourd'hui, aucune alerte", async (role, modele, effort) => {
    expect(await modelePour(role)).toBe(modele);
    expect(await effortPour(role)).toBe(effort);
    expect(journal).toEqual([]);
  });

  it("réglage posé : il l'emporte, pour ce rôle seulement", async () => {
    base.set("facecam.modele.monteur", NOUVEAU);
    base.set("facecam.effort.monteur", "medium");
    expect(await modelePour("monteur")).toBe(NOUVEAU);
    expect(await effortPour("monteur")).toBe("medium");
    expect(await modelePour("realisateur")).toBe(MODELE_ECRITURE);
    expect(journal).toEqual([]);
  });

  it("modèles permis : ceux de la table des tarifs sauf Haiku 4.5, plus le nouveau", () => {
    expect([...MODELES_PERMIS].sort()).toEqual([...Object.keys(TARIFS_CLAUDE).filter((m) => m !== "claude-haiku-4-5"), NOUVEAU].sort());
  });

  it.each([["claude-haiku-4-5"], ["claude-haiku-4-5-20251001"]])("%s refuse le paramètre effort : valeur d'aujourd'hui et alerte", async (modele) => {
    base.set("facecam.modele.monteur", modele);
    expect(await modelePour("monteur")).toBe(MODELE_ECRITURE);
    expect(alertes()).toHaveLength(1);
  });

  it.each([["modele-inconnu"], [42], [{ nom: NOUVEAU }], [false], [""]])("modèle hors liste ou illisible (%j) : valeur d'aujourd'hui et alerte sans la valeur reçue", async (valeur) => {
    base.set("facecam.modele.realisateur", valeur);
    expect(await modelePour("realisateur")).toBe(MODELE_ECRITURE);
    expect(alertes()).toHaveLength(1);
    expect(alertes()[0].message).toContain("facecam.modele.realisateur");
    expect(alertes()[0].message).not.toContain("modele-inconnu");
  });

  it("effort hors liste : valeur d'aujourd'hui et alerte", async () => {
    base.set("facecam.effort.realisateur", "enorme");
    expect(await effortPour("realisateur")).toBe("low");
    expect(alertes()).toHaveLength(1);
  });

  it("lecture en échec : valeurs d'aujourd'hui, alerte, et un journal en panne n'empêche rien", async () => {
    enPanne = true;
    expect(await modelePour("monteur")).toBe(MODELE_ECRITURE);
    expect(alertes()).toHaveLength(1);
    journalEnPanne = true;
    expect(await effortPour("monteur")).toBe("high");
  });

  it("roleRegle sans réglage : la requête est identique à celle d'aujourd'hui", async () => {
    const entree = { contexte: {}, variable: "message" };
    for (const [nom, definition] of [["realisateur", roleRealisateurV4()], ["monteur", roleMonteurFacecam]] as const) {
      const regle = await roleRegle(nom, definition as Role);
      expect(construireRequete(regle, entree)).toEqual(construireRequete(definition as Role, entree));
    }
  });

  it("roleRegle ne modifie pas la définition d'origine", async () => {
    base.set("facecam.modele.monteur", NOUVEAU);
    expect((await roleRegle("monteur", roleMonteurFacecam)).modele).toBe(NOUVEAU);
    expect(roleMonteurFacecam.modele).toBe(MODELE_ECRITURE);
  });
});

describe("tarif", () => {
  it("tarifConnu : la table, avec ou sans date ; le nouveau modèle n'y est pas mais reste compté au tarif prudent", () => {
    expect(tarifConnu(MODELE_ECRITURE)).toBe(true);
    expect(tarifConnu(`${MODELE_ECRITURE}-20270101`)).toBe(true);
    expect(tarifConnu(NOUVEAU)).toBe(false);
    expect(tarifConnu("toString")).toBe(false);
    expect(tarifDe(NOUVEAU).sortie).toBe(Math.max(...Object.values(TARIFS_CLAUDE).map((t) => t.sortie)));
  });
});

describe("réalisateur branché", () => {
  const requete = { systeme: "", message: "message", schema: {} };
  const outils = (plus: Record<string, unknown> = {}) =>
    outilsFacecamAnimee({ videoId: "v-1", travailId: "t-1", production: false, planScenes: null, signer: { lecture: async (c: string) => c, depot: async (c: string) => c }, rendu: { soumettre: vi.fn(), etat: vi.fn() }, ...plus } as never);

  it("un réglage posé change le modèle et l'effort de la requête envoyée (chemin de dépense)", async () => {
    base.set("facecam.modele.realisateur", NOUVEAU);
    base.set("facecam.effort.realisateur", "medium");
    reponse = reussi({ donnees: { a: 1 }, modele: NOUVEAU });
    expect(await (await outils()).appelerRealisateur!(requete)).toEqual({ ok: true, donnees: { a: 1 } });
    const envoyee = construireRequete(appels[0].role, entreeRoleRealisateurV4(requete));
    expect(envoyee.modele).toBe(NOUVEAU);
    expect(envoyee.effort).toBe("medium");
    expect(envoyee.maxTokens).toBe(roleRealisateurV4().maxTokens);
  });

  it("le chemin doublé reçoit aussi le rôle réglé", async () => {
    base.set("facecam.modele.realisateur", NOUVEAU);
    const vus: Role[] = [];
    const appelerRoleClaude = async (role: Role) => (vus.push(role), { ok: true as const, simule: false, donnees: {} });
    await (await outils({ appelerRoleClaude })).appelerRealisateur!(requete);
    expect(vus[0].modele).toBe(NOUVEAU);
    expect(journal).toEqual([]);
  });

  it("coût au-dessus du seuil : la réponse est rendue et une alerte est journalisée", async () => {
    reponse = reussi({ donnees: { a: 1 }, coutUsd: 2 });
    expect(await (await outils()).appelerRealisateur!(requete)).toEqual({ ok: true, donnees: { a: 1 } });
    expect(alertes()).toHaveLength(1);
    expect(alertes()[0].entite).toEqual({ type: "video", id: "v-1" });
  });
});

describe("monteur branché", () => {
  const commande = { entrees: { facecam: { consignes: [{ id: "k1", origine: "ecrite", texte: "ajoute un zoom sur mot2", etat: "comprise" }] } } };
  const options = { titre: "Essai", mots: Array.from({ length: 20 }, (_, i) => ({ mot: `mot${i}`, debutSec: i, finSec: i + 0.5 })), dureePriseSec: 20 };

  /** Réponse valide et chère : le tour aboutit sans rien changer au montage. */
  const chere = (consigneId: string) => reussi({ coutUsd: 2, donnees: { reponse: "Pouvez-vous préciser ?", operations: [], consignes: [{ consigneId, comprise: false, operations: [], resume: "Pouvez-vous préciser ?" }] } });

  it("consignes : le coût de l'appel est surveillé", async () => {
    reponse = chere("k1");
    const { resultat } = await monteurPourFabrication("v-1", commande, options);
    expect(resultat.version).toBe("complete");
    expect(appels.map((a) => a.etape)).toEqual(["Monteur · consignes"]);
    expect(alertes().map((a) => a.entite)).toEqual([{ type: "video", id: "v-1" }]);
  });

  it("discussion : le coût de l'appel est surveillé", async () => {
    await depots().videos.enregistrer({ id: "v-1", titre: "Essai", dureeCibleSec: 20, versionChoisieId: "ver-1" } as never);
    await depots().versions.enregistrer({ id: "ver-1", videoId: "v-1", numero: 1, statut: "prete", commande: { formatId: ID_FORMAT_FACECAM, entrees: {} } } as never);
    reponse = chere("fil");
    await discuterAvecMonteur("v-1", "ajoute un zoom sur mot2");
    expect(appels.map((a) => a.etape)).toEqual(["Monteur · discussion"]);
    expect(alertes().map((a) => a.entite)).toEqual([{ type: "video", id: "v-1" }]);
  });

  it("consignes : un réglage posé change le modèle de l'appel", async () => {
    base.set("facecam.modele.monteur", NOUVEAU);
    base.set("facecam.effort.monteur", "low");
    reponse = { ok: false, arret: "indisponible", message: "panne" };
    await monteurPourFabrication("v-1", commande, options);
    expect(appels.map((a) => [a.etape, a.role.modele, a.role.effort])).toContainEqual(["Monteur · consignes", NOUVEAU, "low"]);
    expect(alertes()).toEqual([]);
  });

  it.each([
    ["sans les ordres d'habillage", false],
    ["avec les ordres d'habillage (autre rôle)", true],
  ])("discussion %s : un réglage posé change le modèle et l'effort de l'appel", async (_nom, ordres) => {
    base.set("facecam.chat.ordresHabillage", ordres);
    base.set("facecam.modele.monteur", NOUVEAU);
    base.set("facecam.effort.monteur", "low");
    await depots().videos.enregistrer({ id: "v-1", titre: "Essai", dureeCibleSec: 20, versionChoisieId: "ver-1" } as never);
    await depots().versions.enregistrer({ id: "ver-1", videoId: "v-1", numero: 1, statut: "prete", commande: { formatId: ID_FORMAT_FACECAM, entrees: {} } } as never);
    reponse = chere("fil");
    await discuterAvecMonteur("v-1", "ajoute un zoom sur mot2");
    expect(appels.map((a) => [a.etape, a.role.modele, a.role.effort])).toEqual([["Monteur · discussion", NOUVEAU, "low"]]);
    // Preuve que chaque cas prend bien son rôle : seul celui de l'habillage connaît « styleSousTitres ».
    expect(appels[0].role.consigne.includes("styleSousTitres")).toBe(ordres);
  });

  it("les deux appels du monteur sont réglés ; la relecture ne change pas", () => {
    const source = readFileSync("src/services/monteur-facecam.ts", "utf8");
    // D-24b : le rôle du tour de discussion dépend des réglages (`role`) ; les deux appels restent réglés.
    expect(source.match(/await roleRegle\("monteur", (role|roleMonteurFacecam)\)/g)).toHaveLength(2);
    expect(source).toContain("executerRolePourVideo(videoId, roleRelectureFacecam,");
  });
});

describe("surveillance du coût", () => {
  it("sous le seuil (10 centimes par défaut) ou égal : rien", async () => {
    base.set("taux.usdEur", 1);
    const r = reussi({ coutUsd: 0.1 });
    expect(await surveillerCout("monteur", "v-1", r)).toBe(r);
    expect(journal).toEqual([]);
  });

  it("au-dessus : une ligne sans montant ; le chiffre, au taux du studio, reste en console", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    base.set("taux.usdEur", 0.5);
    base.set("facecam.seuilAlerteCentimes", 20);
    await surveillerCout("monteur", "v-1", reussi({ coutUsd: 0.4 }));
    expect(journal).toEqual([]);
    await surveillerCout("monteur", "v-1", reussi({ coutUsd: 0.5 }));
    expect(alertes()).toHaveLength(1);
    expect(alertes()[0].message).toContain("un appel a dépassé le seuil d'alerte");
    expect(alertes()[0].message).not.toMatch(/\d|centime|€|\$/);
    expect(info).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("25 centimes"));
    info.mockRestore();
  });

  it.each([["dix"], [-1]])("seuil illisible (%j) : le défaut et une alerte", async (seuil) => {
    base.set("facecam.seuilAlerteCentimes", seuil);
    await surveillerCout("monteur", "v-1", reussi({ coutUsd: 0 }));
    expect(alertes()).toHaveLength(1);
    expect(alertes()[0].message).toContain("facecam.seuilAlerteCentimes");
  });

  it("modèle sans tarif : « coût non connu », aucun chiffre", async () => {
    await surveillerCout("realisateur", "v-1", reussi({ coutUsd: 9, modele: NOUVEAU }));
    expect(alertes()).toHaveLength(1);
    expect(alertes()[0].message).toContain("coût non connu");
    expect(alertes()[0].message).not.toContain("centime");
  });

  it("simulation, échec, vidéo supprimée : rien", async () => {
    await surveillerCout("monteur", "v-1", reussi({ simule: true, coutUsd: 0, modele: "simulation" }));
    await surveillerCout("monteur", "v-1", { ok: false });
    await surveillerCout("monteur", "v-absente", reussi({ coutUsd: 2 }));
    expect(journal).toEqual([]);
  });

  it("un journal en panne ne lève jamais", async () => {
    journalEnPanne = true;
    const r = reussi({ coutUsd: 2 });
    expect(await surveillerCout("monteur", "v-1", r)).toBe(r);
  });
});
