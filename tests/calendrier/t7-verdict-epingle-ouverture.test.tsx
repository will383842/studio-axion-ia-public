/**
 * T7 · verdict du contrôle de l'épingle, lancé SEULEMENT à l'ouverture de la fiche Pinterest (jamais pour un autre réseau,
 * jamais en masse). Sans DOM : crochets factices, avec un useEffect qui garde l'effet pour que le test le joue (et son nettoyage).
 */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const effets: { f: () => void | (() => void) }[] = [];
vi.mock("react", async (o) => {
  const base = { ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets };
  return { ...base, useEffect: (f: () => void | (() => void)) => { effets.push({ f }); } };
});
type Rep = { ok: true; donnees: unknown } | { ok: false; message: string };
const action = vi.fn(async (...args: string[]): Promise<Rep> => (void args, { ok: true, donnees: null }));
vi.mock("@/app/(studio)/calendrier/actions/controle-epingle", () => ({ controlerEpingleFicheAction: (id: string) => action(id) }));
vi.mock("@/app/(studio)/calendrier/actions/retirer", () => ({ annulerRetraitAction: vi.fn(), retirerProgrammationAction: vi.fn(), retirerDuCalendrier: vi.fn() }));
vi.mock("@/app/(studio)/calendrier/actions/deplacer", () => ({ retirerProgrammationDepuisApercuAction: vi.fn() }));
vi.mock("@/app/(studio)/calendrier/actions/decaler", () => ({ decalerEntree: vi.fn() }));
vi.mock("@/services/auth", () => ({ exigerSession: async () => ({}) }));

const { monter, attendre, trouver } = await import("../aides/crochets-factices");
const { ControleEpingleFiche } = await import("@/components/calendrier/ControleEpingleFiche");
const { ApercuPublication } = await import("@/components/calendrier/ApercuPublication");
type Entree = import("@/components/calendrier/apercu-reseau").EntreeApercu;

const lisible = (n: unknown) => renderToStaticMarkup(n as ReactElement).replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const joue = () => effets.splice(0).map((e) => e.f());
const monterFiche = (id: string) => {
  effets.length = 0;
  action.mockClear();
  const m = monter(ControleEpingleFiche, { creneauId: id });
  const rendu = () => m.rendre() as ReactElement;
  rendu();
  return { rendu };
};
const verdict = (v: Partial<{ ok: boolean; bloquants: unknown[]; avertissements: unknown[] }>) => ({ ok: true, bloquants: [], avertissements: [], incertain: false, ...v });

describe("ControleEpingleFiche (T7)", () => {
  it("à l'ouverture : un seul appel, « Contrôle en cours… » annoncé poliment, puis « Prête »", async () => {
    action.mockResolvedValueOnce({ ok: true, donnees: verdict({}) });
    const { rendu } = monterFiche("cre_1");
    expect(effets).toHaveLength(1);
    joue();
    expect(action).toHaveBeenCalledTimes(1);
    expect(action).toHaveBeenCalledWith("cre_1");
    expect(lisible(rendu())).toContain("Contrôle en cours…");
    const zone = trouver(rendu(), (e) => e.props.role === "status")[0];
    expect(zone.props["aria-live"]).toBe("polite");
    await attendre();
    expect(lisible(rendu())).toContain("Prête");
    expect(lisible(rendu())).not.toContain("Contrôle en cours");
  });
  it("à corriger : les raisons sont listées", async () => {
    action.mockResolvedValueOnce({ ok: true, donnees: verdict({ ok: false, bloquants: [{ regle: 3, gravite: "bloquant", message: "Le texte alternatif est trop court." }] }) });
    const { rendu } = monterFiche("cre_2");
    joue();
    await attendre();
    const t = lisible(rendu());
    expect(t).toContain("À corriger");
    expect(t).toContain("Le texte alternatif est trop court.");
  });
  it("action en échec ou qui lève : « Contrôle indisponible », sans planter", async () => {
    action.mockResolvedValueOnce({ ok: false, message: "x" });
    const a = monterFiche("cre_3");
    joue();
    await attendre();
    expect(lisible(a.rendu())).toContain("Contrôle indisponible");
    action.mockRejectedValueOnce(new Error("panne"));
    const b = monterFiche("cre_4");
    joue();
    await attendre();
    expect(lisible(b.rendu())).toContain("Contrôle indisponible");
  });
  it("fermeture avant la réponse : la réponse tardive est ignorée", async () => {
    let finir: (r: Rep) => void = () => undefined;
    action.mockImplementationOnce(() => new Promise<Rep>((r) => { finir = r; }));
    const { rendu } = monterFiche("cre_5");
    const nettoyages = joue();
    (nettoyages[0] as () => void)();
    finir({ ok: true, donnees: verdict({}) });
    await attendre();
    expect(lisible(rendu())).toContain("Contrôle en cours…");
    expect(lisible(rendu())).not.toContain("Prête");
  });
  it("jetons du thème seulement : ni hexadécimal ni bleu", () => {
    const { rendu } = monterFiche("cre_6");
    const html = renderToStaticMarkup(rendu());
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(html).not.toMatch(/blue|bleu|sky|indigo/i);
  });
});

const entree = (sur: Partial<Entree>): Entree => ({ cle: "creneau:cre_9|pinterest", jour: "2026-11-16", reseau: "pinterest", type: "epingle", etat: "programme", heure: "08:30", titre: "Épingle", texte: "Un texte.", epingle: { imageUrl: "https://exemple.fr/a.png", titre: "T", texteAlternatif: "alt", lien: "https://exemple.fr/p" }, ...sur } as Entree);
const panneau = (e: Entree) => monter(ApercuPublication, { entree: e, aujourdhui: "2026-11-14", onPrecedente: () => {}, onSuivante: () => {}, onFermer: () => {}, onChangerDate: () => {} }).rendre();

describe("ApercuPublication (T7) : où le contrôle se pose", () => {
  it("épingle Pinterest d'un créneau : la zone de contrôle est là, avec son identifiant", () => {
    const f = trouver(panneau(entree({})) as never, (e) => e.type === ControleEpingleFiche);
    expect(f).toHaveLength(1);
    expect(f[0].props.creneauId).toBe("cre_9");
  });
  it("autre réseau : aucune zone de contrôle, aucun appel", () => {
    action.mockClear();
    const e = entree({ cle: "creneau:cre_9|linkedin", reseau: "linkedin", type: "carrousel", epingle: undefined });
    expect(trouver(panneau(e) as never, (x) => x.type === ControleEpingleFiche)).toHaveLength(0);
    expect(action).not.toHaveBeenCalled();
  });
});
