/**
 * P-12B pièce B : page « Tester la retouche » (prise vidéo, avant / après).
 *
 * Page : session exigée, liste des prises vidéo (20 plus récentes), état vide exact.
 * Action : sans session refusée ; identifiant inconnu (dont une clé de stockage venue du navigateur) refusé SANS
 * appel au service ; identifiant connu → le service reçoit la clé de stockage relue côté serveur.
 * Composant : rien ne part sans clic, puis les trois états (en cours + « Actualiser », prêt avant/après, échec).
 * Doubles seulement : le service est doublé, aucun réseau, aucun appel payant.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

/* Mini banc des crochets : le dépôt n'a pas d'environnement DOM (même approche que retouche-prise.test.ts). */
const banc = vi.hoisted(() => ({ cases: [] as unknown[], i: 0 }));
vi.mock("react", async (importOriginal) => {
  const reel = await importOriginal<typeof import("react")>();
  const crochets = {
    useState: (init: unknown) => {
      const k = banc.i++;
      if (!(k in banc.cases)) banc.cases[k] = typeof init === "function" ? (init as () => unknown)() : init;
      return [banc.cases[k], (v: unknown) => void (banc.cases[k] = typeof v === "function" ? (v as (x: unknown) => unknown)(banc.cases[k]) : v)];
    },
  };
  return { ...reel, ...crochets, default: { ...reel, ...crochets } };
});

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

/** Le service est doublé : l'action réelle est testée, mais rien ne part au conteneur. */
const service = vi.hoisted(() => ({ suivre: vi.fn() }));
vi.mock("@/services/essai-retouche-prise", async (importOriginal) => {
  const orig = await importOriginal<typeof import("@/services/essai-retouche-prise")>();
  return { ...orig, suivreEssaiRetouche: service.suivre };
});

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { demanderEssaiRetoucheAction } = await import("@/app/(studio)/retouche-prise/essai/actions");
const { default: PageEssaiRetouche } = await import("@/app/(studio)/retouche-prise/essai/page");
const { EssaiRetouche } = await import("@/components/retouche-prise/EssaiRetouche");
const { Bouton } = await import("@/components/ui/Bouton");
const { EnTetePage } = await import("@/components/ui/EnTetePage");
const { LecteurVideo } = await import("@/components/ui/LecteurVideo");

const MDP = "essai-retouche-page";
const NOW = "2026-12-03T10:00:00.000Z";
const PRISE_ID = "f-prise-essai-1";
const PRISE_CLE = "studio/dev/entree/facecam-animee/f-prise-essai-1.mp4";

async function ajouterPrise(): Promise<void> {
  await depots().fichiers.enregistrer({
    id: PRISE_ID,
    cleStockage: PRISE_CLE,
    nom: "Ma prise.mp4",
    mime: "video/mp4",
    taille: 1,
    origine: "depot",
    statut: "pret",
    creeLe: NOW,
    modifieLe: NOW,
  } as never);
}

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});
beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  banc.cases = [];
  banc.i = 0;
  service.suivre.mockReset();
  service.suivre.mockResolvedValue({ etat: "en_cours" });
  await auth.seConnecter(MDP, false);
  await ajouterPrise();
});
afterEach(() => {
  vi.restoreAllMocks();
});

/* ------------------------------------------------------------------ */
/* Action                                                              */
/* ------------------------------------------------------------------ */

describe("action « Tester la retouche »", () => {
  it("sans session : refusée, le service n'est jamais appelé", async () => {
    reinitialiserRequete();
    await expect(demanderEssaiRetoucheAction(PRISE_ID)).rejects.toBeTruthy();
    expect(service.suivre).not.toHaveBeenCalled();
  });

  it("identifiant inconnu ou clé de stockage du navigateur : refusé sans appel au service", async () => {
    for (const identifiant of ["f-inconnu", PRISE_CLE, "", null, 42, { id: PRISE_ID }]) {
      const r = await demanderEssaiRetoucheAction(identifiant);
      expect(r.ok, String(identifiant)).toBe(false);
      if (!r.ok) expect(r.code).toBe("PRISE_INCONNUE");
    }
    expect(service.suivre).not.toHaveBeenCalled();
  });

  it("identifiant d'une prise listée : le service reçoit la clé de stockage relue côté serveur", async () => {
    service.suivre.mockResolvedValueOnce({ etat: "pret", avantUrl: "av", apresUrl: "ap", hdr: false });
    const r = await demanderEssaiRetoucheAction(PRISE_ID);
    expect(r).toEqual({ ok: true, donnees: { etat: "pret", avantUrl: "av", apresUrl: "ap", hdr: false } });
    expect(service.suivre).toHaveBeenCalledTimes(1);
    expect(service.suivre).toHaveBeenCalledWith(PRISE_CLE);
  });
});

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

type Noeud = { type?: unknown; props?: Record<string, unknown> } | string | number | null | undefined | false | Noeud[];

function parcourir(n: Noeud, f: (e: { type?: unknown; props: Record<string, unknown> }) => void): void {
  if (Array.isArray(n)) {
    for (const x of n) parcourir(x, f);
    return;
  }
  if (!n || typeof n !== "object") return;
  f(n);
  parcourir(n.props?.children as Noeud, f);
}

function textes(n: Noeud, acc: string[] = []): string[] {
  if (Array.isArray(n)) {
    for (const x of n) textes(x, acc);
    return acc;
  }
  if (typeof n === "string" || typeof n === "number") {
    acc.push(String(n));
    return acc;
  }
  if (!n || typeof n !== "object") return acc;
  textes(n.props?.children as Noeud, acc);
  return acc;
}

function elementDeType(arbre: Noeud, type: unknown): { props: Record<string, unknown> } | null {
  let trouve: { props: Record<string, unknown> } | null = null;
  parcourir(arbre, (e) => {
    if (!trouve && e.type === type) trouve = e;
  });
  return trouve;
}

describe("page « Tester la retouche »", () => {
  it("sans session : redirige vers /connexion", async () => {
    reinitialiserRequete();
    await expect(PageEssaiRetouche()).rejects.toMatchObject({ digest: expect.stringContaining("/connexion") });
  });

  it("affiche le titre et la prise vidéo la plus récente", async () => {
    const arbre = (await PageEssaiRetouche()) as Noeud;
    const entete = elementDeType(arbre, EnTetePage);
    expect(entete).not.toBeNull();
    expect(entete!.props.titre).toBe("Tester la retouche");
    const composant = elementDeType(arbre, EssaiRetouche);
    expect(composant).not.toBeNull();
    const prises = composant!.props.prises as { id: string; nom: string }[];
    expect(prises[0]).toEqual({ id: PRISE_ID, nom: "Ma prise.mp4" });
    expect(prises.length).toBeLessThanOrEqual(20);
  });

  it("aucune prise vidéo : affiche la phrase exacte", async () => {
    vi.spyOn(depots().fichiers, "lister").mockResolvedValueOnce([]);
    const arbre = (await PageEssaiRetouche()) as Noeud;
    expect(textes(arbre).join(" ")).toContain("Aucune prise vidéo pour le moment.");
    expect(elementDeType(arbre, EssaiRetouche)).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* Composant                                                           */
/* ------------------------------------------------------------------ */

const PRISES = [{ id: PRISE_ID, nom: "Ma prise.mp4" }];

function rendre(): Noeud {
  banc.i = 0;
  return EssaiRetouche({ prises: PRISES }) as Noeud;
}

function bouton(arbre: Noeud, libelle: string): Record<string, unknown> {
  let trouve: Record<string, unknown> | null = null;
  parcourir(arbre, (e) => {
    if (!trouve && e.type === Bouton) {
      const enfants = textes((e.props.children ?? null) as Noeud).join("");
      if (enfants === libelle) trouve = e.props;
    }
  });
  if (!trouve) throw new Error(`Bouton « ${libelle} » introuvable`);
  return trouve;
}

describe("composant : rien ne part sans clic, puis les trois états", () => {
  it("ne demande rien au premier rendu", () => {
    const arbre = rendre();
    expect(bouton(arbre, "Tester")).toBeTruthy();
    expect(service.suivre).not.toHaveBeenCalled();
  });

  it("« en cours » : affiche « Retouche en cours » et « Actualiser » rappelle le service", async () => {
    service.suivre.mockResolvedValue({ etat: "en_cours" });
    let arbre = rendre();
    await (bouton(arbre, "Tester").onClick as () => Promise<void>)();
    arbre = rendre();
    expect(textes(arbre).join(" ")).toContain("Retouche en cours");
    expect(service.suivre).toHaveBeenCalledTimes(1);

    await (bouton(arbre, "Actualiser").onClick as () => Promise<void>)();
    arbre = rendre();
    expect(service.suivre).toHaveBeenCalledTimes(2);
    expect(textes(arbre).join(" ")).toContain("Retouche en cours");
  });

  it("« prêt » : deux lecteurs vidéo « Avant » et « Après »", async () => {
    service.suivre.mockResolvedValue({ etat: "pret", avantUrl: "https://exemple/avant.mp4", apresUrl: "https://exemple/apres.mp4", hdr: false });
    const arbre = rendre();
    await (bouton(arbre, "Tester").onClick as () => Promise<void>)();
    const apres = rendre();
    const lecteurs: { props: Record<string, unknown> }[] = [];
    parcourir(apres, (e) => {
      if (e.type === LecteurVideo) lecteurs.push(e);
    });
    expect(lecteurs.map((l) => l.props.titre)).toEqual(["Avant", "Après"]);
    expect(lecteurs.map((l) => l.props.src)).toEqual(["https://exemple/avant.mp4", "https://exemple/apres.mp4"]);
  });

  it("« échec » : affiche la phrase du service", async () => {
    const message = "La retouche de votre prise n'a pas abouti. Vous pouvez réessayer.";
    service.suivre.mockResolvedValue({ etat: "echec", message });
    const arbre = rendre();
    await (bouton(arbre, "Tester").onClick as () => Promise<void>)();
    expect(textes(rendre()).join(" ")).toContain(message);
  });
});
