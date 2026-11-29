/**
 * P-12A : interrupteur « Retouche de la prise (face caméra animée) », réglage `facecamAnimee.ameliorerPrise`.
 * Service (défaut éteint, seul `true` exact allume, lecture en échec = éteint), action (session, booléen exact,
 * journal, revalidation) et composant (état optimiste, bascule, erreur). 0 €, aucun appel réseau.
 * Pas d'environnement DOM dans le dépôt : les crochets de React sont remplacés par un mini banc d'essai.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

const banc = vi.hoisted(() => ({ cases: [] as unknown[], i: 0, transitions: [] as Promise<unknown>[], enCours: false }));
vi.mock("react", async (importOriginal) => {
  const reel = await importOriginal<typeof import("react")>();
  const crochets = {
    useState: (init: unknown) => {
      const k = banc.i++;
      if (!(k in banc.cases)) banc.cases[k] = typeof init === "function" ? (init as () => unknown)() : init;
      return [banc.cases[k], (v: unknown) => void (banc.cases[k] = typeof v === "function" ? (v as (x: unknown) => unknown)(banc.cases[k]) : v)];
    },
    useTransition: () =>
      [
        banc.enCours,
        (f: () => Promise<unknown>) => {
          banc.enCours = true;
          const p = Promise.resolve()
            .then(f)
            .finally(() => {
              banc.enCours = false;
            });
          banc.transitions.push(p);
        },
      ] as const,
  };
  return { ...reel, ...crochets, default: { ...reel, ...crochets } };
});

const cache = vi.hoisted(() => ({ revalidatePath: vi.fn() }));
const navigation = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => ({ ...mockNavigation, useRouter: () => ({ refresh: navigation.refresh }) }));
vi.mock("next/cache", () => ({ revalidatePath: cache.revalidatePath, revalidateTag: vi.fn() }));
vi.mock("@/components/ui/Interrupteur", () => ({ Interrupteur: () => null }));
const toast = vi.hoisted(() => ({ succes: vi.fn(), erreur: vi.fn() }));
vi.mock("@/components/ui/Toast", () => ({ notifier: toast }));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { ecrireParametre, ErreurStudio, lireParametre } = await import("@/services/_commun");
const { lireRetouchePriseActive, ecrireRetouchePriseActive } = await import("@/services/reglage-retouche-prise");
const { definirRetouchePriseActiveAction } = await import("@/app/(studio)/retouche-prise/actions");
const { default: PageRetouchePrise } = await import("@/app/(studio)/retouche-prise/page");
const { InterrupteurRetouchePrise } = await import("@/components/retouche-prise/InterrupteurRetouchePrise");
const { Interrupteur: InterrupteurDoublure } = await import("@/components/ui/Interrupteur");
const { PARAM_AMELIORER_PRISE_FA } = await import("@/services/facecam-animee");

const MDP = "essai-retouche-prise";
const appelsReseau: string[] = [];

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});
beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  banc.cases = [];
  banc.i = 0;
  banc.transitions = [];
  banc.enCours = false;
  cache.revalidatePath.mockClear();
  navigation.refresh.mockClear();
  toast.succes.mockClear();
  toast.erreur.mockClear();
  appelsReseau.length = 0;
  vi.stubGlobal("fetch", (async (u: string | URL | Request) => {
    appelsReseau.push(String(u));
    throw new Error("réseau interdit");
  }) as typeof fetch);
  await auth.seConnecter(MDP, false);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  expect(appelsReseau).toEqual([]);
});

const lignes = async () => (await depots().evenements.lister()).filter((e) => e.type === "reglages");

describe("service : lecture", () => {
  it("éteint par défaut (clé absente)", async () => {
    expect(await lireRetouchePriseActive()).toBe(false);
  });
  it('"true", 1 et null sont lus éteints ; seul `true` exact allume', async () => {
    for (const valeur of ["true", 1, null, "oui", {}, 0, "", NaN]) {
      await ecrireParametre(PARAM_AMELIORER_PRISE_FA, valeur);
      expect(await lireRetouchePriseActive(), String(valeur)).toBe(false);
    }
    await ecrireParametre(PARAM_AMELIORER_PRISE_FA, true);
    expect(await lireRetouchePriseActive()).toBe(true);
  });
  it("une lecture qui lève rend éteint", async () => {
    vi.spyOn(depots().parametres, "obtenir").mockRejectedValueOnce(new Error("lecture"));
    expect(await lireRetouchePriseActive()).toBe(false);
  });
});

describe("service : écriture", () => {
  it("écrit puis relit true, puis false", async () => {
    await ecrireRetouchePriseActive(true);
    expect(await lireRetouchePriseActive()).toBe(true);
    await ecrireRetouchePriseActive(false);
    expect(await lireRetouchePriseActive()).toBe(false);
  });
  it("refuse une valeur non booléenne sans écrire", async () => {
    await expect(ecrireRetouchePriseActive("true" as unknown as boolean)).rejects.toThrow(TypeError);
    expect(await lireParametre(PARAM_AMELIORER_PRISE_FA, "absent")).toBe("absent");
  });
});

describe("action", () => {
  it("allume puis éteint, journalise et revalide /retouche-prise", async () => {
    expect(await definirRetouchePriseActiveAction(true)).toEqual({ ok: true, donnees: { valeur: true } });
    expect(await lireRetouchePriseActive()).toBe(true);
    expect(cache.revalidatePath).toHaveBeenCalledWith("/retouche-prise");
    expect((await lignes()).map((e) => e.message)).toContain("Retouche de la prise allumée");

    expect(await definirRetouchePriseActiveAction(false)).toEqual({ ok: true, donnees: { valeur: false } });
    expect(await lireRetouchePriseActive()).toBe(false);
    expect((await lignes()).map((e) => e.message)).toContain("Retouche de la prise éteinte");
  });

  it("n'ajoute pas de ligne au journal quand la valeur ne change pas", async () => {
    await definirRetouchePriseActiveAction(true);
    const avant = (await lignes()).length;
    await definirRetouchePriseActiveAction(true);
    expect((await lignes()).length).toBe(avant);
  });

  it.each([["true"], [1], [null], [undefined], [{}], [[]], [0], [""], [NaN]])("refuse %j sans écrire", async (v) => {
    const r = await definirRetouchePriseActiveAction(v);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.code).toBe("CHOIX_INCONNU");
      expect(r.message).toBe("Ce choix n'existe pas.");
    }
    expect(await lireParametre(PARAM_AMELIORER_PRISE_FA, "absent")).toBe("absent");
    expect(await lignes()).toHaveLength(0);
    expect(cache.revalidatePath).not.toHaveBeenCalled();
  });

  it("sans session : refusé, rien écrit", async () => {
    reinitialiserRequete();
    await expect(definirRetouchePriseActiveAction(true)).rejects.toBeTruthy();
    expect(await lireParametre(PARAM_AMELIORER_PRISE_FA, "absent")).toBe("absent");
    expect(await lignes()).toHaveLength(0);
  });
});

type ProprietesInterrupteur = { libelle: string; detail?: string; coche: boolean; desactive?: boolean; onChange: (v: boolean) => void };
type Noeud = { type?: unknown; props?: { children?: unknown } & Record<string, unknown> } | string | null | undefined | false | Noeud[];

/** Premier élément dont le type est l'interrupteur d'interface (jamais rendu : on lit ses propriétés). */
function chercher(n: Noeud): { props: ProprietesInterrupteur } | null {
  if (Array.isArray(n)) {
    for (const x of n) {
      const r = chercher(x);
      if (r) return r;
    }
    return null;
  }
  if (n && typeof n === "object") {
    if (n.type === InterrupteurDoublure) return n as { props: ProprietesInterrupteur };
    return chercher(n.props?.children as Noeud);
  }
  return null;
}

let courant: ProprietesInterrupteur;

/** Nouveau rendu SANS perdre les transitions en cours (état optimiste / désactivation observables). */
function relire(props: { actif: boolean }): ProprietesInterrupteur {
  banc.i = 0;
  const trouve = chercher(InterrupteurRetouchePrise(props) as Noeud);
  if (!trouve) throw new Error("Interrupteur introuvable dans le rendu");
  courant = trouve.props;
  return courant;
}

function rendre(props: { actif: boolean }): ProprietesInterrupteur {
  banc.transitions = [];
  banc.enCours = false;
  return relire(props);
}

async function basculer(v: boolean): Promise<void> {
  courant.onChange(v);
  await Promise.all(banc.transitions.splice(0));
}

describe("composant : l'interrupteur", () => {
  it("rend l'interrupteur éteint par défaut, avec le libellé et le détail attendus", () => {
    const p = rendre({ actif: false });
    expect(p.coche).toBe(false);
    expect(p.desactive).toBe(false);
    expect(p.libelle).toBe("Retouche de la prise (face caméra animée)");
    expect(p.detail).toBe("Adoucit la peau et nettoie le son de votre prise face caméra.");
  });

  it("affiche l'état allumé quand la page transmet actif=true", () => {
    const p = rendre({ actif: true });
    expect(p.coche).toBe(true);
    expect(p.desactive).toBe(false);
  });

  it("bascule tout de suite l'affichage (état optimiste) puis enregistre", async () => {
    rendre({ actif: false });
    courant.onChange(true);
    const pendant = relire({ actif: false });
    expect(pendant.coche).toBe(true);
    expect(pendant.desactive).toBe(true);
    await Promise.all(banc.transitions.splice(0));
    const apres = relire({ actif: false });
    expect(apres.coche).toBe(true);
    expect(apres.desactive).toBe(false);
    expect(await lireRetouchePriseActive()).toBe(true);
    expect(toast.succes).toHaveBeenCalledWith("Allumée");
    expect(navigation.refresh).toHaveBeenCalledTimes(1);
  });

  it("désactive l'interrupteur pendant l'enregistrement puis le réactive", async () => {
    rendre({ actif: false });
    let liberer!: () => void;
    const attente = new Promise<void>((r) => {
      liberer = r;
    });
    vi.spyOn(depots().parametres, "enregistrer").mockImplementationOnce(async (p) => {
      await attente;
      return p;
    });
    courant.onChange(true);
    const pendant = relire({ actif: false });
    expect(pendant.desactive).toBe(true);
    expect(pendant.coche).toBe(true);
    liberer();
    await Promise.all(banc.transitions.splice(0));
    const apres = relire({ actif: false });
    expect(apres.desactive).toBe(false);
    expect(apres.coche).toBe(true);
  });

  it("revient à l'état d'avant et dit l'échec quand l'action échoue", async () => {
    rendre({ actif: false });
    vi.spyOn(depots().parametres, "enregistrer").mockRejectedValueOnce(new ErreurStudio("PANNE", "L'enregistrement a échoué."));
    await basculer(true);
    expect(relire({ actif: false }).coche).toBe(false);
    expect(toast.erreur).toHaveBeenCalledWith("L'enregistrement a échoué.");
    expect(toast.succes).not.toHaveBeenCalled();
    expect(navigation.refresh).not.toHaveBeenCalled();
  });

  it("revient à l'état d'avant quand l'action lève (session expirée)", async () => {
    rendre({ actif: false });
    reinitialiserRequete();
    await basculer(true);
    expect(relire({ actif: false }).coche).toBe(false);
    expect(toast.erreur).toHaveBeenCalledWith("Le choix n'a pas été enregistré. Réessayez.");
    expect(toast.succes).not.toHaveBeenCalled();
    expect(navigation.refresh).not.toHaveBeenCalled();
  });
});

type ElementRendu = { type?: unknown; props?: Record<string, unknown> } | string | number | null | undefined | false | ElementRendu[];

/** Parcourt tout l'arbre rendu (sans exécuter les composants) et rend les éléments qui intéressent. */
function dansPage(racine: ElementRendu) {
  const sortie: { titre?: unknown; paragraphe?: unknown; actif?: unknown } = {};
  const visiter = (n: ElementRendu): void => {
    if (Array.isArray(n)) {
      for (const x of n) visiter(x);
      return;
    }
    if (!n || typeof n !== "object") return;
    if ("titre" in (n.props ?? {})) sortie.titre = n.props!.titre;
    if (n.type === "p") sortie.paragraphe = n.props?.children;
    if (n.type === InterrupteurRetouchePrise) sortie.actif = n.props?.actif;
    visiter(n.props?.children as ElementRendu);
  };
  visiter(racine);
  return sortie;
}

describe("page « Retouche de la prise »", () => {
  it("sans session : redirige vers /connexion", async () => {
    reinitialiserRequete();
    await expect(PageRetouchePrise()).rejects.toMatchObject({ digest: expect.stringContaining("/connexion") });
  });

  it("affiche le titre et le paragraphe exacts, interrupteur éteint par défaut", async () => {
    const page = dansPage((await PageRetouchePrise()) as ElementRendu);
    expect(page.titre).toBe("Retouche de la prise");
    expect(page.paragraphe).toBe("Adoucit la peau et nettoie le son de votre prise face caméra. Éteinte par défaut.");
    expect(page.actif).toBe(false);
  });

  it("transmet actif=true quand le réglage est allumé en base", async () => {
    await ecrireParametre(PARAM_AMELIORER_PRISE_FA, true);
    const page = dansPage((await PageRetouchePrise()) as ElementRendu);
    expect(page.actif).toBe(true);
  });
});
