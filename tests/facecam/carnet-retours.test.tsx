/** X-19c : le carnet à l'écran. Sans DOM (crochets factices) : on lit l'arbre et on appelle nous-mêmes les gestes. */
import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VueRemarque } from "@/services/remarques-facecam";

const effets: (() => unknown)[] = [];
vi.mock("react", async (o) => {
  const vrai = await o<typeof import("react")>();
  const { crochets } = await import("../aides/crochets-factices");
  return { ...vrai, ...crochets, useEffect: (f: () => unknown) => void effets.push(f), useSyncExternalStore: vrai.useSyncExternalStore };
});
const lecteur = { sec: 12.4, duree: 60, pause: vi.fn(), aller: vi.fn() };
vi.mock("@/components/videos/tempsLecture", () => ({
  lireTemps: () => lecteur.sec,
  mettreEnPause: () => lecteur.pause(),
  allerAuTemps: (t: number) => lecteur.aller(t),
  useTempsLecture: () => lecteur.sec,
  useDureeLecture: () => lecteur.duree,
}));
vi.mock("@/components/facecam/dictee-maison", () => ({ DicteeMaison: () => null, ajouterTexte: (a: string, b: string) => (a ? `${a} ${b}` : b) }));

const { attendre, monter, texteDe, trouver } = await import("../aides/crochets-factices");
const { CarnetRetours } = await import("@/components/facecam/retours/CarnetRetours");
const { BarreRetours } = await import("@/components/facecam/retours/BarreRetours");
const { LecteurVideo } = await import("@/components/ui/LecteurVideo");

type Element = ReactElement<Record<string, unknown>>;
const bouton = (a: ReactNode, t: string): Element | undefined => trouver(a, (e) => e.type === "button" && texteDe(e) === t)[0];
const clic = async (e: Element) => {
  (e.props.onClick as () => unknown)();
  await attendre();
};
const zone = (a: ReactNode) => trouver(a, (e) => e.type === "textarea")[0];
const ecrire = (a: ReactNode, t: string) => (zone(a).props.onChange as (e: unknown) => void)({ target: { value: t } });
const remarque = (id: string, x: Partial<VueRemarque> = {}): VueRemarque => ({
  id, versionId: "ver", dansPriseSec: 10, dansMontageSec: 10, texte: `texte ${id}`, etat: "a_envoyer", creeLe: "2026-01-01", place: { sec: 10 }, ...x,
});
const ok = async () => ({ ok: true as const, donnees: [] as VueRemarque[] });
const props = (x: object = {}) => ({ versionId: "ver", remarques: [] as VueRemarque[], ajouter: vi.fn(ok), modifier: vi.fn(ok), retirer: vi.fn(ok), envoyer: vi.fn(async () => ({ ok: true as const, donnees: { remarques: [] as VueRemarque[] } })), possible: true, ...x });

beforeEach(() => {
  lecteur.sec = 12.4;
  lecteur.duree = 60;
  lecteur.pause.mockClear();
  lecteur.aller.mockClear();
  effets.length = 0;
});

describe("X-19c · « Une remarque ici »", () => {
  it("met en pause une fois, fige l'instant et l'envoie même si la lecture a bougé", async () => {
    const p = props();
    const ecran = monter(CarnetRetours, p);
    await clic(bouton(ecran.rendre(), "Une remarque ici")!);
    expect(lecteur.pause).toHaveBeenCalledTimes(1);
    lecteur.sec = 44;
    expect(texteDe(ecran.rendre())).toContain("à 0:12");
    ecrire(ecran.rendre(), "plus chaud");
    await clic(bouton(ecran.rendre(), "Ajouter")!);
    expect(p.ajouter).toHaveBeenCalledWith({ versionId: "ver", dansMontageSec: 12.4, texte: "plus chaud" });
    expect(zone(ecran.rendre())).toBeUndefined();
  });

  it.each([
    ["refus", async () => ({ ok: false as const, message: "30 remarques attendent déjà : envoyez-les d'abord." }), "30 remarques attendent déjà"],
    ["coupure", async () => Promise.reject(new Error("réseau")), "La connexion a coupé."],
  ])("%s : le texte reste dans la case et la raison est dite", async (_n, ajouter, phrase) => {
    const ecran = monter(CarnetRetours, props({ ajouter }));
    await clic(bouton(ecran.rendre(), "Une remarque ici")!);
    ecrire(ecran.rendre(), "plus chaud");
    await clic(bouton(ecran.rendre(), "Ajouter")!);
    expect(zone(ecran.rendre()).props.value).toBe("plus chaud");
    expect(texteDe(ecran.rendre())).toContain(phrase);
  });

  it("pendant l'enregistrement, « Ajouter » est inactif", async () => {
    const ecran = monter(CarnetRetours, props({ ajouter: vi.fn(() => new Promise(() => {})) }));
    await clic(bouton(ecran.rendre(), "Une remarque ici")!);
    ecrire(ecran.rendre(), "a");
    await clic(bouton(ecran.rendre(), "Ajouter")!);
    expect(bouton(ecran.rendre(), "Ajouter")!.props.disabled).toBe(true);
  });
});

describe("X-19c · la liste et l'envoi", () => {
  it("vide : « Aucune remarque », et pas de bouton d'envoi", () => {
    const texte = texteDe(monter(CarnetRetours, props()).rendre());
    expect(texte).toContain("Aucune remarque");
    expect(texte).not.toContain("Envoyer");
  });

  it("triée par instant ; une envoyée ne se modifie plus", () => {
    const a = monter(CarnetRetours, props({ remarques: [remarque("b", { place: { sec: 30 } }), remarque("a", { etat: "envoyee" })] })).rendre();
    const lignes = trouver(a, (e) => e.type === "li");
    expect(lignes.map((l) => l.key)).toEqual(["a", "b"]);
    expect(bouton(lignes[0], "Modifier")).toBeUndefined();
    expect(bouton(lignes[1], "Modifier")).toBeDefined();
  });

  it("un passage coupé est dit, et sa remarque part quand même", async () => {
    const p = props({ remarques: [remarque("a", { place: { retire: true } })] });
    const ecran = monter(CarnetRetours, p);
    expect(texteDe(ecran.rendre())).toContain("Ce passage n'est plus dans la vidéo");
    await clic(bouton(ecran.rendre(), "Envoyer ma remarque")!);
    expect(p.envoyer).toHaveBeenCalledWith(["a"]);
  });

  it("quatre à envoyer ; double appui : une seule action", async () => {
    const p = props({ remarques: ["a", "b", "c", "d"].map((i) => remarque(i)), envoyer: vi.fn(() => new Promise<never>(() => {})) });
    const ecran = monter(CarnetRetours, p);
    const envoyer = bouton(ecran.rendre(), "Envoyer mes 4 remarques")!;
    await clic(envoyer);
    await clic(envoyer);
    expect(p.envoyer).toHaveBeenCalledTimes(1);
  });

  it("envoi réussi : la page est prévenue ; après un départ de la page, elle ne l'est plus", async () => {
    const onEnvoyee = vi.fn();
    const ecran = monter(CarnetRetours, props({ remarques: [remarque("a")], onEnvoyee }));
    await clic(bouton(ecran.rendre(), "Envoyer ma remarque")!);
    expect(onEnvoyee).toHaveBeenCalledTimes(1);
    const parti = monter(CarnetRetours, props({ remarques: [remarque("a")], onEnvoyee }));
    effets.length = 0;
    const a = parti.rendre();
    for (const f of [...effets]) (f() as (() => void) | undefined)?.();
    await clic(bouton(a, "Envoyer ma remarque")!);
    expect(onEnvoyee).toHaveBeenCalledTimes(1);
  });

  it("toucher une marque met la remarque en évidence", () => {
    const ecran = monter(CarnetRetours, props({ remarques: [remarque("a")] }));
    const barre = trouver(ecran.rendre(), (e) => e.type === BarreRetours)[0];
    (barre.props.onToucher as (ids: string[]) => void)(["a"]);
    expect(trouver(ecran.rendre(), (e) => e.type === "li")[0].props["aria-current"]).toBe(true);
  });
});

describe("X-19c · la barre", () => {
  it("un groupe de deux : « 2 remarques à 0:10 », et le toucher déplace la lecture", () => {
    const onToucher = vi.fn();
    const a = monter(BarreRetours, { remarques: [remarque("a"), remarque("b", { place: { sec: 12 } })], onToucher }).rendre();
    const b = trouver(a, (e) => e.type === "button");
    expect(b).toHaveLength(1);
    expect(b[0].props["aria-label"]).toBe("2 remarques à 0:10");
    expect(texteDe(b[0])).toBe("2");
    (b[0].props.onClick as () => void)();
    expect(lecteur.aller).toHaveBeenCalledWith(10);
    expect(onToucher).toHaveBeenCalledWith(["a", "b"]);
  });

  it("durée inconnue ou rien de placé : pas de barre", () => {
    expect(monter(BarreRetours, { remarques: [remarque("a", { place: { retire: true } })], onToucher: vi.fn() }).rendre()).toBeNull();
    lecteur.duree = 0;
    expect(monter(BarreRetours, { remarques: [remarque("a")], onToucher: vi.fn() }).rendre()).toBeNull();
  });
});

describe("X-19c · le lecteur", () => {
  const rendre = (x: object) => monter(LecteurVideo, { src: "/v.mp4", titre: "V", ...x }).rendre();
  const video = (a: ReactNode) => trouver(a, (e) => e.type === "video")[0];

  it("sans les nouvelles propriétés : aucun geste de plus", () => {
    const p = video(rendre({})).props;
    expect([p.onLoadedMetadata, p.onDurationChange]).toEqual([undefined, undefined]);
  });

  it("donne la pause avec « aller à », et publie une durée finie seulement", () => {
    const onPret = vi.fn();
    const onDuree = vi.fn();
    const v = video(rendre({ onPret, onDuree }));
    const pause = vi.fn();
    (v.props.ref as { current: unknown }).current = { pause, readyState: 1, duration: 60 };
    for (const f of effets) f();
    (onPret.mock.calls[0][1] as () => void)();
    expect(pause).toHaveBeenCalledTimes(1);
    expect(onDuree).toHaveBeenCalledWith(60);
    const dire = v.props.onDurationChange as (e: unknown) => void;
    for (const duration of [Infinity, NaN, 0]) dire({ currentTarget: { duration } });
    expect(onDuree).toHaveBeenCalledTimes(1);
  });
});
