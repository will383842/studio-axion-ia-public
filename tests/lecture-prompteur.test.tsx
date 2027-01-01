/**
 * « Je lis » : touches et télécommande, réglages gardés, compte à rebours, écran gardé allumé, fermeture.
 * Le dépôt n'a pas de DOM : de petits crochets React (avec effets) et des doublures de `window` et `document`.
 */
import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { texteDe, trouver } from "./aides/crochets-factices";

const m = vi.hoisted(() => ({
  etats: [] as unknown[],
  curseur: 0,
  effets: [] as { i: number; f: () => unknown }[],
  routeur: { push: vi.fn(), back: vi.fn() },
}));

vi.mock("next/navigation", () => ({ useRouter: () => m.routeur }));
vi.mock("react", async (o) => ({
  ...(await o<typeof import("react")>()),
  useState: (init: unknown) => {
    const i = m.curseur++;
    if (!(i in m.etats)) m.etats[i] = init;
    return [m.etats[i], (v: unknown) => (m.etats[i] = typeof v === "function" ? (v as (x: unknown) => unknown)(m.etats[i]) : v)];
  },
  useRef: (v: unknown) => {
    const i = m.curseur++;
    if (!(i in m.etats)) m.etats[i] = { current: v };
    return m.etats[i];
  },
  useSyncExternalStore: (_: unknown, lire: () => unknown) => lire(),
  useEffect: (f: () => unknown, deps?: unknown[]) => {
    const i = m.curseur++;
    const avant = m.etats[i] as { deps?: unknown[]; menage?: () => void } | undefined;
    if (avant && deps && avant.deps && deps.every((d, j) => Object.is(d, avant.deps![j]))) return;
    m.effets.push({ i, f });
    m.etats[i] = { deps, menage: avant?.menage };
  },
}));

const { LecturePrompteur } = await import("@/components/tournage/LecturePrompteur");
const { gesteDeLaTouche, lireReglagesLecture, texteDepuisPrompteur, lienLecture, texteDepuisLien } = await import("@/domaine/teleprompteur");

type El = ReactElement<Record<string, unknown>>;
const ecouteurs = new Map<string, Set<(e: unknown) => void>>();
const cible = {
  addEventListener: (t: string, f: (e: unknown) => void) => void (ecouteurs.get(t) ?? ecouteurs.set(t, new Set()).get(t)!).add(f),
  removeEventListener: (t: string, f: (e: unknown) => void) => void ecouteurs.get(t)?.delete(f),
};
const stockage = new Map<string, string>();
const localStorageFactice = { getItem: (c: string) => stockage.get(c) ?? null, setItem: (c: string, v: string) => void stockage.set(c, v) };
const verrou = { release: vi.fn(async () => undefined) };
const wakeLock = { request: vi.fn(async () => verrou) };
const documentFactice = { ...cible, visibilityState: "visible" };
let zone = { scrollTop: 0, clientHeight: 1000, scrollHeight: 100_000, scrollTo: ({ top }: { top: number }) => void (zone.scrollTop = top) };
let images = 0;
let arbre: ReactNode;
let props: Parameters<typeof LecturePrompteur>[0];

function rendre() {
  m.curseur = 0;
  m.effets = [];
  arbre = LecturePrompteur(props) as ReactNode;
  for (const e of trouver(arbre, (x) => !!x.props.ref)) (e.props.ref as { current: unknown }).current = zone;
  for (const { i, f } of m.effets) {
    const etat = m.etats[i] as { menage?: unknown };
    (etat.menage as (() => void) | undefined)?.();
    etat.menage = f();
  }
  return arbre;
}
/** Laisse finir les promesses, puis rend jusqu'à stabilité. */
async function suite(ms = 0) {
  await vi.advanceTimersByTimeAsync(ms);
  rendre();
  rendre();
}
function monter(p: typeof props = { texte: "Bonjour.\n\nAu revoir.", titre: "v" }) {
  m.etats = [];
  props = p;
  rendre();
}
function demonter() {
  for (const e of m.etats) (e as { menage?: () => void } | undefined)?.menage?.();
}
const boutons = () => trouver(arbre, (e) => e.type === "button");
const bouton = (libelle: string) => boutons().find((b) => texteDe(b as ReactNode).trim() === libelle)!;
const enCours = () => !!bouton("Pause");
const champ = (type: string, i = 0) => trouver(arbre, (e) => e.type === "input" && e.props.type === type)[i];
const changer = async (e: El, cibleE: object) => {
  (e.props.onChange as (x: unknown) => void)({ target: cibleE });
  await suite();
};
const clic = async (e: El) => {
  (e.props.onClick as (x: unknown) => void)({ detail: 1, currentTarget: { blur: () => undefined } });
  await suite();
};
async function touche(key: string, extra: { repeat?: boolean; target?: object } = {}) {
  const e = { key, repeat: false, target: { tagName: "BODY" }, preventDefault: vi.fn(), ...extra };
  for (const f of [...(ecouteurs.get("keydown") ?? [])]) f(e);
  await suite();
  return e;
}
const compte = () => trouver(arbre, (e) => e.props["aria-label"] === "Départ dans").map((e) => texteDe(e as ReactNode))[0];
const ecrit = () => texteDe(arbre);

beforeEach(() => {
  vi.useFakeTimers();
  ecouteurs.clear();
  stockage.clear();
  verrou.release.mockClear();
  wakeLock.request.mockClear();
  m.routeur.push.mockClear();
  m.routeur.back.mockClear();
  zone = { ...zone, scrollTop: 0, scrollTo: ({ top }) => void (zone.scrollTop = top) };
  images = 0;
  documentFactice.visibilityState = "visible";
  vi.stubGlobal("window", { ...cible, location: { hash: "" }, history: { length: 3 }, localStorage: localStorageFactice, close: () => undefined });
  vi.stubGlobal("document", documentFactice);
  vi.stubGlobal("navigator", { wakeLock });
  vi.stubGlobal("requestAnimationFrame", () => ++images);
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
});
afterEach(() => {
  demonter();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("touches et télécommande", () => {
  it("chaque touche a son geste ; une touche tenue ne rebascule pas", () => {
    const g = (key: string, repeat = false) => gesteDeLaTouche({ key, repeat });
    expect([g(" "), g("Enter"), g("ArrowUp"), g("PageUp"), g("ArrowDown"), g("PageDown"), g("ArrowLeft"), g("ArrowRight"), g("F5"), g("toString")]).toEqual(
      ["bascule", "bascule", "reculer", "reculer", "avancer", "avancer", "plus-lent", "plus-vite", null, null],
    );
    expect(g(" ", true)).toBeNull();
    expect(g("PageDown", true)).toBe("avancer");
  });

  it("Espace : lecture ; Espace : pause ; touche tenue : une seule bascule", async () => {
    monter();
    const e = await touche(" ");
    expect(e.preventDefault).toHaveBeenCalled();
    expect(enCours()).toBe(true);
    await touche(" ", { repeat: true });
    expect(enCours()).toBe(true);
    await touche(" ");
    expect(enCours()).toBe(false);
  });

  it("focus sur un bouton ou un curseur : la touche n'est pas comptée une seconde fois", async () => {
    monter();
    await clic(bouton("Lecture"));
    const e = await touche("Enter", { target: { tagName: "BUTTON" } });
    expect(enCours()).toBe(true);
    expect(e.preventDefault).not.toHaveBeenCalled();
    await touche("ArrowRight", { target: { tagName: "INPUT" } });
    expect(champ("range").props.value).toBe(5);
  });

  it("reculer et avancer de 60 % de l'écran, sans arrêter la lecture ; gauche et droite : un cran", async () => {
    monter();
    zone.scrollTop = 2000;
    await touche(" ");
    await touche("PageUp");
    expect(zone.scrollTop).toBe(1400);
    await touche("ArrowDown");
    expect(zone.scrollTop).toBe(2000);
    expect(enCours()).toBe(true);
    await touche("ArrowRight");
    expect(champ("range").props.value).toBe(6);
    await touche("ArrowLeft");
    await touche("ArrowLeft");
    expect(champ("range").props.value).toBe(4);
  });

  it("une touche inconnue n'est pas retenue ; « Tester ma télécommande » dit ce qui arrive", async () => {
    monter();
    expect(ecrit()).toContain("Tester ma télécommande");
    await touche("PageDown");
    expect(ecrit()).toContain("Touche reçue : Page suivante → avancer");
    const e = await touche("F5");
    expect(e.preventDefault).not.toHaveBeenCalled();
    expect(ecrit()).toContain("Touche reçue : F5, sans effet ici");
  });

  it("page cachée ou démontée : plus rien n'est écouté", async () => {
    monter();
    documentFactice.visibilityState = "hidden";
    await touche(" ");
    expect(enCours()).toBe(false);
    demonter();
    expect(ecouteurs.get("keydown")?.size).toBe(0);
  });
});

describe("curseurs réglés à la souris", () => {
  it.each([["Vitesse", 0], ["Taille", 1]])("%s : le curseur rend le focus au relâché, pour la télécommande", (_nom, i) => {
    monter();
    const blur = vi.fn();
    // Un évènement de pointeur porte detail = 0, comme un clic parti du clavier.
    (champ("range", i).props.onPointerUp as (e: unknown) => void)({ detail: 0, currentTarget: { blur } });
    expect(blur).toHaveBeenCalledTimes(1);
    // Au clavier, aucun relâché de pointeur : le curseur ne perd le focus par aucun autre geste.
    expect(champ("range", i).props.onKeyUp).toBeUndefined();
    expect(champ("range", i).props.onChange).toBeDefined();
  });
});

describe("réglages gardés", () => {
  it("miroir, vitesse et taille survivent à la réouverture", async () => {
    monter();
    await changer(champ("checkbox"), { checked: true });
    await changer(champ("range", 0), { value: "8" });
    await changer(champ("range", 1), { value: "72" });
    demonter();
    monter();
    expect(champ("checkbox").props.checked).toBe(true);
    expect(champ("range", 0).props.value).toBe(8);
    expect(champ("range", 1).props.value).toBe(72);
    expect(JSON.parse(stockage.get("studio.lecture.reglages")!)).toEqual({ vitesse: 8, taille: 72, miroir: true });
  });

  it("stockage abîmé : valeurs bornées", () => {
    const defaut = { vitesse: 5, taille: 56, miroir: false };
    for (const brut of ["{", null, "null", "3", '{"miroir":"oui"}']) expect(lireReglagesLecture(brut)).toEqual(defaut);
    expect(lireReglagesLecture('{"vitesse":999,"taille":2,"miroir":true}')).toEqual({ vitesse: 10, taille: 28, miroir: true });
  });

  it("stockage fermé : la page reste utilisable", async () => {
    const ferme = () => {
      throw new Error("fermé");
    };
    vi.stubGlobal("window", { ...cible, location: { hash: "" }, localStorage: { getItem: ferme, setItem: ferme } });
    monter();
    await changer(champ("checkbox"), { checked: true });
    expect(champ("checkbox").props.checked).toBe(true);
  });
});

describe("départ", () => {
  it("depuis le début : trois secondes avant le premier pixel", async () => {
    monter();
    await clic(bouton("Lecture"));
    expect(compte()).toBe("3");
    await suite(1000);
    expect(compte()).toBe("2");
    await suite(1000);
    expect(compte()).toBe("1");
    await suite(999);
    expect(images).toBe(0);
    await suite(1);
    expect(compte()).toBeUndefined();
    expect(images).toBe(1);
  });

  it("reprise au milieu : tout de suite", async () => {
    monter();
    zone.scrollTop = 500;
    await clic(bouton("Lecture"));
    expect(compte()).toBeUndefined();
    expect(images).toBe(1);
  });

  it("un geste pendant le compte l'annule", async () => {
    monter();
    for (const key of [" ", "PageDown", "ArrowRight"]) {
      zone.scrollTop = 0;
      await touche(" ");
      expect(compte()).toBe("3");
      await touche(key);
      await suite(5000);
      expect(compte()).toBeUndefined();
      expect(enCours()).toBe(false);
    }
    expect(images).toBe(0);
  });
});

describe("écran gardé allumé", () => {
  it("demandé au départ, redemandé au retour sur l'onglet, rendu en pause", async () => {
    monter();
    await clic(bouton("Lecture"));
    expect(wakeLock.request).toHaveBeenCalledWith("screen");
    for (const f of ecouteurs.get("visibilitychange")!) f({});
    await suite();
    expect(wakeLock.request).toHaveBeenCalledTimes(2);
    await clic(bouton("Pause"));
    expect(verrou.release).toHaveBeenCalled();
    for (const f of ecouteurs.get("visibilitychange")!) f({});
    expect(wakeLock.request).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["absent", {}],
    ["refusé", { wakeLock: { request: async () => Promise.reject(new Error("refus")) } }],
  ])("%s : une phrase, une fois, et la lecture part quand même", async (_, navigateur) => {
    vi.stubGlobal("navigator", navigateur);
    monter();
    await clic(bouton("Lecture"));
    await clic(bouton("Pause"));
    await clic(bouton("Lecture"));
    expect(enCours()).toBe(true);
    expect(ecrit().split("Réglez la veille de la tablette sur « jamais »")).toHaveLength(2);
  });
});

describe("fermer", () => {
  it("adresse de retour donnée : on y va", async () => {
    monter({ texte: "Bonjour.", retour: "/envoyer/var-1" });
    await clic(bouton("Fermer"));
    expect(m.routeur.push).toHaveBeenCalledWith("/envoyer/var-1");
    expect(m.routeur.back).not.toHaveBeenCalled();
  });

  it("sans adresse : comme aujourd'hui (retour en arrière)", async () => {
    monter({ texte: "Bonjour." });
    await clic(bouton("Fermer"));
    expect(m.routeur.back).toHaveBeenCalled();
    expect(m.routeur.push).not.toHaveBeenCalled();
  });

  it("sans rien : le texte vient du lien, comme aujourd'hui", () => {
    vi.stubGlobal("window", { ...cible, location: { hash: lienLecture("Depuis le lien.").slice("/lecture".length) }, localStorage: localStorageFactice });
    monter({});
    expect(ecrit()).toContain("Depuis le lien.");
  });
});

describe("texte depuis le prompteur", () => {
  it("numéros et coupures retirés, deux phrases par paragraphe ; « 3 devis » et « 24/24 » restent", () => {
    expect(texteDepuisPrompteur("12. Bonjour / à vous\n13. **Ouvert** 24/24 /\n\n3 devis par jour.")).toBe("Bonjour à vous Ouvert 24/24\n\n3 devis par jour.");
    expect(texteDepuisPrompteur("1. \n  ")).toBe("");
  });

  it("3 000 caractères : mêmes mots, même ordre, depuis le prompteur et par le lien", () => {
    const phrase = "Aujourd'hui, l'équipe « très pressée » répond à 3 clients \"fidèles\" avant midi.";
    const phrases = Array.from({ length: 40 }, (_, i) => `${phrase} Numéro${i}`);
    const prompteur = phrases.map((p, i) => `${i + 1}. ${p.replace(" répond", " / répond")}`).join("\n");
    const mots = (t: string) => t.split(/\s+/).filter(Boolean);
    const lu = texteDepuisPrompteur(prompteur);
    expect(lu.length).toBeGreaterThan(3000);
    expect(mots(lu)).toEqual(mots(phrases.join(" ")));
    const lien = lienLecture(lu, "t");
    expect(mots(texteDepuisLien(lien.slice(lien.indexOf("#"))).texte)).toEqual(mots(phrases.join(" ")));
  });
});
