/**
 * T1c · Réglages › Pinterest : saisir la correspondance « thème → tableau ». Carte (client) et action serveur.
 * Mini-moteur de crochets (le dépôt n'a ni jsdom ni testing-library) : le composant est appelé comme une fonction.
 * Aucun appel réel ; noms de tableaux fictifs.
 */
import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", async (o) => ({
  ...(await o<typeof import("react")>()),
  ...(await import("../aides/crochets-factices")).crochets,
}));

const { action, notifierMock, refresh } = vi.hoisted(() => ({
  action: vi.fn(),
  notifierMock: { succes: vi.fn(), erreur: vi.fn() },
  refresh: vi.fn(),
}));
vi.mock("@/app/(studio)/reglages/actions-tableaux-theme", () => ({
  definirTableauxParThemeAction: (...a: unknown[]) => action(...a),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/components/ui/Toast", () => ({ notifier: notifierMock }));

import { CarteTableauxParTheme } from "@/components/reglages/CarteTableauxParTheme";
import { Bouton } from "@/components/ui/Bouton";
import { attendre, monter, texteDe, trouver } from "../aides/crochets-factices";

type Props = { texteInitial: string; tableauxConnus: string[]; erreurLecture?: string };
type El = ReactElement<Record<string, unknown>>;
const TABLEAUX = ["Tableau Fictif Un", "Tableau Fictif Deux"];
const TEXTE = "Gestion = Tableau Fictif Un\nVente = Tableau Fictif Deux";

function carte(props: Partial<Props> = {}) {
  const m = monter(CarteTableauxParTheme as (p: Props) => ReactNode, { texteInitial: TEXTE, tableauxConnus: TABLEAUX, ...props });
  const arbre = () => m.rendre();
  const zone = () => trouver(arbre(), (e) => e.type === "textarea")[0] as El;
  const bouton = () => trouver(arbre(), (e) => e.type === Bouton)[0] as El;
  const cliquer = () => (bouton().props.onClick as () => void)();
  const saisir = (v: string) => (zone().props.onChange as (e: unknown) => void)({ target: { value: v } });
  return { arbre, zone, bouton, cliquer, saisir };
}
const alertes = (arbre: ReactNode) => trouver(arbre, (e) => e.props.role === "alert");

beforeEach(() => {
  action.mockReset();
  action.mockResolvedValue({ ok: true, donnees: undefined });
  notifierMock.succes.mockReset();
  notifierMock.erreur.mockReset();
  refresh.mockReset();
});

describe("T1c · carte des tableaux par thème", () => {
  it("a) zone pré-remplie, libellé relié, aide reliée, tableaux connus listés ; liste vide : phrase d'aide", () => {
    const c = carte();
    const zone = c.zone();
    expect(zone.props.value).toBe(TEXTE);
    const arbre = c.arbre();
    const etiquette = trouver(arbre, (e) => e.type === "label")[0];
    expect(etiquette?.props.htmlFor).toBe(zone.props.id);
    expect(texteDe(etiquette)).not.toBe("");
    const aide = trouver(arbre, (e) => e.props.id === zone.props["aria-describedby"])[0];
    expect(aide).toBeDefined();
    for (const t of TABLEAUX) expect(texteDe(aide)).toContain(t);
    expect(texteDe(arbre)).toContain("Une ligne par thème d'article : Thème = Nom du tableau.");
    expect(texteDe(arbre)).not.toContain("Aucun tableau public relié");

    const vide = carte({ tableauxConnus: [] });
    expect(texteDe(vide.arbre())).toContain("Aucun tableau public relié : utilisez « Tester » dans « Vos comptes de publication ».");
  });

  it("b) ligne sans « = » : erreur affichée, action jamais appelée", async () => {
    const c = carte();
    c.saisir("Gestion Tableau Fictif Un");
    c.cliquer();
    await attendre();
    const a = alertes(c.arbre());
    expect(a).toHaveLength(1);
    expect(texteDe(a[0])).toContain("ligne 1");
    expect(action).not.toHaveBeenCalled();
  });

  it("c) tableau inconnu : avertissement affiché, mais l'action est appelée (non bloquant)", async () => {
    const c = carte({ texteInitial: "Gestion = Tableau Inconnu" });
    expect(texteDe(c.arbre())).toContain(
      "« Tableau Inconnu » n'est pas un tableau public relié : les épingles de ce thème seront refusées à l'import.",
    );
    c.cliquer();
    await attendre();
    expect(action).toHaveBeenCalledTimes(1);
    expect(action).toHaveBeenCalledWith("Gestion = Tableau Inconnu");
    expect(alertes(c.arbre())).toHaveLength(0);
  });

  it("c bis) tableau connu (casse différente) : aucun avertissement", () => {
    const c = carte({ texteInitial: "Gestion = tableau fictif un" });
    expect(texteDe(c.arbre())).not.toContain("n'est pas un tableau public relié");
  });

  it("d) double clic rapide : l'action n'est appelée qu'une fois ; elle l'est de nouveau après la fin", async () => {
    let finir: (v: unknown) => void = () => undefined;
    action.mockReturnValue(new Promise((r) => (finir = r)));
    const c = carte();
    c.cliquer();
    c.cliquer();
    await attendre();
    expect(action).toHaveBeenCalledTimes(1);
    finir({ ok: true, donnees: undefined });
    await attendre();
    expect(notifierMock.succes).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    action.mockResolvedValue({ ok: true, donnees: undefined });
    c.cliquer();
    await attendre();
    expect(action).toHaveBeenCalledTimes(2);
  });

  it("e) lecture impossible : message affiché, bouton désactivé, action jamais appelée", async () => {
    const c = carte({ erreurLecture: "Réglage illisible : rien n'est enregistré." });
    expect(c.bouton().props.disabled).toBe(true);
    expect(
      alertes(c.arbre())
        .map((n) => texteDe(n))
        .join(" "),
    ).toContain("Réglage illisible");
    c.cliquer();
    await attendre();
    expect(action).not.toHaveBeenCalled();
  });

  it("e bis) sans erreur de lecture, le bouton est actif", () => {
    expect(carte().bouton().props.disabled).toBe(false);
  });

  it("f) l'action refuse : notifier.erreur reçoit son message, pas de succès ni de rafraîchissement", async () => {
    action.mockResolvedValue({ ok: false, message: "Refus fictif." });
    const c = carte();
    c.cliquer();
    await attendre();
    expect(notifierMock.erreur).toHaveBeenCalledWith("Refus fictif.");
    expect(notifierMock.succes).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("f bis) l'action lève : message d'erreur, et on peut réessayer", async () => {
    action.mockRejectedValueOnce(new Error("panne"));
    const c = carte();
    c.cliquer();
    await attendre();
    expect(notifierMock.erreur).toHaveBeenCalledTimes(1);
    c.cliquer();
    await attendre();
    expect(action).toHaveBeenCalledTimes(2);
  });

  it("h) le texte rendu ne contient ni Zernio, ni API, ni € ni $ (avec ou sans tableaux, avec erreur de lecture)", () => {
    // Un seul composant monté à la fois (le mini-moteur garde un état global) : on crée puis on rend chaque cas.
    const cas: Partial<Props>[] = [
      {},
      { tableauxConnus: [] },
      { texteInitial: "Gestion = Tableau Inconnu" },
      { erreurLecture: "Réglage illisible." },
    ];
    for (const p of cas) {
      const t = texteDe(carte(p).arbre());
      expect(t).not.toMatch(/zernio/i);
      expect(t).not.toMatch(/\bAPI\b/i);
      expect(t).not.toMatch(/[€$]/);
    }
  });
});

describe("T1c · action serveur (sans le mock de l'action)", () => {
  const definir = vi.fn();
  const revalider = vi.fn();
  let exiger: () => Promise<unknown>;

  async function charger() {
    vi.resetModules();
    vi.doMock("@/services/auth", () => ({ exigerSession: () => exiger() }));
    vi.doMock("@/services/epingles/tableau-theme", () => ({ definirTableauxParTheme: (t: unknown) => definir(t) }));
    vi.doMock("next/cache", () => ({ revalidatePath: (p: string) => revalider(p) }));
    return vi.importActual<typeof import("@/app/(studio)/reglages/actions-tableaux-theme")>(
      "@/app/(studio)/reglages/actions-tableaux-theme",
    );
  }

  beforeEach(() => {
    definir.mockReset();
    revalider.mockReset();
    exiger = async () => ({ id: "s1" });
  });

  it("g) session refusée : le service n'est jamais appelé, rien n'est rafraîchi", async () => {
    exiger = async () => {
      throw new Error("pas de session");
    };
    const { definirTableauxParThemeAction } = await charger();
    await expect(definirTableauxParThemeAction("Gestion = Tableau Fictif Un")).rejects.toThrow("pas de session");
    expect(definir).not.toHaveBeenCalled();
    expect(revalider).not.toHaveBeenCalled();
  });

  it("g bis) session valide : le texte part au service, puis /reglages est rafraîchi", async () => {
    definir.mockResolvedValue({ themes: 1 });
    const { definirTableauxParThemeAction } = await charger();
    const r = await definirTableauxParThemeAction("Gestion = Tableau Fictif Un");
    expect(r.ok).toBe(true);
    expect(definir).toHaveBeenCalledWith("Gestion = Tableau Fictif Un");
    expect(revalider).toHaveBeenCalledWith("/reglages");
  });

  it("g ter) le service refuse : résultat { ok: false } avec le message, pas de rafraîchissement", async () => {
    const { definirTableauxParThemeAction } = await charger();
    // Même registre de modules que l'action (après resetModules) : sinon instanceof échouerait.
    const { ErreurStudio } = await import("@/services/_commun");
    definir.mockRejectedValue(new ErreurStudio("TABLEAUX_THEME", "Refus fictif : rien n'a été enregistré."));
    const r = await definirTableauxParThemeAction("x");
    expect(r.ok).toBe(false);
    expect(r.ok ? "" : r.message).toContain("Refus fictif");
    expect(revalider).not.toHaveBeenCalled();
  });
});
