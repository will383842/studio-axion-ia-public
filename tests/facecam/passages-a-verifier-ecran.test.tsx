/** B-11c : la liste « À vérifier » jouée à la main (données inventées, actions et lecteur simulés). */
import { createElement, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Mini-rendu : le composant est appelé à la main pour pouvoir cliquer (jsdom n'est pas installé). */
const h = vi.hoisted(() => ({ actif: null as null | { cases: unknown[]; i: number; effets: (() => void | (() => void))[] } }));
vi.mock("react", async (original) => {
  const vrai = await original<typeof import("react")>();
  const useState = (init: unknown) => {
    const a = h.actif;
    if (!a) return vrai.useState(init);
    const i = a.i++;
    if (i >= a.cases.length) a.cases.push(typeof init === "function" ? (init as () => unknown)() : init);
    return [a.cases[i], (v: unknown) => void (a.cases[i] = typeof v === "function" ? (v as (x: unknown) => unknown)(a.cases[i]) : v)];
  };
  const useRef = (init: unknown) => {
    const a = h.actif;
    if (!a) return vrai.useRef(init);
    const i = a.i++;
    if (i >= a.cases.length) a.cases.push({ current: init });
    return a.cases[i];
  };
  const useEffect = (effet: () => void | (() => void), deps?: unknown[]) => (h.actif ? void h.actif.effets.push(effet) : vrai.useEffect(effet, deps));
  return { ...vrai, default: vrai, useState, useRef, useEffect };
});

import { PassagesAVerifier, type ActionsPassages } from "@/components/facecam/PassagesAVerifier";
import type { PassageAVerifier } from "@/moteurs/montage-facecam/monteur/choix-passages";

const p = (id: string, extra: Partial<PassageAVerifier> = {}): PassageAVerifier => ({
  id, type: "silence", niveau: "doute", raisons: ["repetition"], debutSec: 10, finSec: 12, etat: "a-verifier", ...extra,
});

/** Lecteur simulé : `currentTime` avance à la main, `seeked` suit chaque saut. */
class Lecteur {
  src = "";
  readyState = 0;
  paused = true;
  temps = 0;
  sauts: number[] = [];
  joues = 0;
  pauses = 0;
  /** Rang (1 = le premier) des appels à `play()` refusés, et le nom du refus. */
  refuses: number[] = [];
  refus = "NotAllowedError";
  sansSaut = false;
  private ecoutes = new Map<string, Set<() => void>>();
  get currentTime() {
    return this.temps;
  }
  set currentTime(v: number) {
    // Rien de chargé et déjà à 0 : un vrai lecteur n'émet aucun « seeked ».
    if (this.readyState === 0 && v === 0 && this.temps === 0) return;
    this.temps = v;
    this.sauts.push(v);
    if (!this.sansSaut) queueMicrotask(() => this.emettre("seeked"));
  }
  addEventListener(nom: string, f: () => void) {
    (this.ecoutes.get(nom) ?? this.ecoutes.set(nom, new Set()).get(nom)!).add(f);
  }
  removeEventListener(nom: string, f: () => void) {
    this.ecoutes.get(nom)?.delete(f);
  }
  emettre(nom: string) {
    for (const f of [...(this.ecoutes.get(nom) ?? [])]) f();
  }
  play() {
    this.joues++;
    if (this.refuses.includes(this.joues)) return Promise.reject(Object.assign(new Error("refus"), { name: this.refus }));
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
    this.pauses++;
  }
  /** La lecture arrive à l'instant `t`. */
  avancer(t: number) {
    this.temps = t;
    this.emettre("timeupdate");
  }
}

type Noeud = { type: unknown; props: Record<string, unknown> & { children?: ReactNode } };
const texteDe = (n: ReactNode): string =>
  Array.isArray(n) ? n.map(texteDe).join("") : isValidElement(n) ? texteDe((n as unknown as Noeud).props.children) : n === null || n === undefined || typeof n === "boolean" ? "" : String(n);

function monter(passages: PassageAVerifier[], actions: Partial<ActionsPassages> = {}, possible = true) {
  const onFini = vi.fn();
  const toutes: ActionsPassages = {
    adresseSonLeger: vi.fn(async () => ({ ok: true as const, donnees: { url: "son-1", expireLe: new Date(Date.now() + 900_000).toISOString(), dureeSec: 60 } })),
    trierPassages: vi.fn(async () => ({ ok: true as const, donnees: { passages, refus: [], travailId: "t1" } })),
    ...actions,
  };
  const etat = { cases: [] as unknown[], i: 0, effets: [] as (() => void | (() => void))[] };
  const lecteur = new Lecteur();
  const props = { videoId: "v1", versionId: "ver1", passages, possible, onFini, actions: toutes };
  function rendre(): Noeud[] {
    etat.i = 0;
    etat.effets = [];
    h.actif = etat;
    const arbre = (PassagesAVerifier as unknown as (x: typeof props) => ReactNode)(props);
    h.actif = null;
    const noeuds: Noeud[] = [];
    const marche = (n: ReactNode) => {
      if (Array.isArray(n)) return void n.forEach(marche);
      if (!isValidElement(n)) return;
      const noeud = n as unknown as Noeud;
      if (typeof noeud.type === "function") return marche((noeud.type as (x: unknown) => ReactNode)(noeud.props));
      noeuds.push(noeud);
      if (noeud.type === "audio") {
        const ref = noeud.props.ref as { current: unknown };
        ref.current = lecteur;
      }
      marche(noeud.props.children);
    };
    marche(arbre);
    return noeuds;
  }
  const boutons = () => rendre().filter((n) => n.type === "button");
  const bouton = (nom: string) => {
    const b = boutons().find((n) => (n.props["aria-label"] ?? texteDe(n.props.children)) === nom);
    if (!b) throw new Error(`bouton absent : ${nom} (${boutons().map((n) => n.props["aria-label"] ?? texteDe(n.props.children)).join(" | ")})`);
    return b;
  };
  const toucher = async (nom: string) => {
    const b = bouton(nom);
    if (b.props.disabled) return;
    (b.props.onClick as () => void)();
    await vi.advanceTimersByTimeAsync(0);
  };
  const html = () => renderToStaticMarkup(createElement(PassagesAVerifier, props));
  const ecran = () => texteDe(rendre().filter((n) => n.type === "section").map((n) => n.props.children));
  return { lecteur, props, actions: toutes, onFini, rendre, boutons, bouton, toucher, html, ecran, etat };
}

const trois = () => [p("a"), p("b", { debutSec: 20, finSec: 21, niveau: "probable" }), p("c", { debutSec: 42, finSec: 43, niveau: "probable" })];

beforeEach(() => vi.useFakeTimers({ now: new Date("2027-01-01T12:00:00Z") }));
afterEach(() => vi.useRealTimers());

describe("affichage", () => {
  it("liste vide : « Rien à vérifier. », aucun bouton", () => {
    const e = monter([]);
    expect(e.html()).toContain("Rien à vérifier.");
    expect(e.boutons()).toHaveLength(0);
  });

  it("dit la raison, l'instant, la phrase de tête et des noms de boutons complets", () => {
    const html = monter(trois()).html();
    expect(html).toContain("Sans choix de votre part, ces passages restent dans la vidéo.");
    expect(html).toContain("Un mot répété : voulu ou non ?");
    expect(html).toContain("0:42");
    expect(html).toContain('aria-label="Couper le passage à 0 min 42"');
    expect(html).toContain('aria-live="polite"');
    expect(html).not.toContain("Coupes déjà faites");
  });

  it("les sûres sont repliées, avec leur nombre", () => {
    const e = monter([p("a"), p("s", { niveau: "sur", etat: "coupe", debutSec: 30, finSec: 31 })]);
    const html = e.html();
    expect(html).toMatch(/<details[^>]*>\s*<summary[^>]*>Coupes déjà faites \(1\)<\/summary>/);
    expect(html).not.toMatch(/<details[^>]* open/);
  });

  it("vidéo en fabrication : écoute permise, choix grisés", () => {
    const e = monter([p("a")], {}, false);
    expect(e.bouton("Couper le passage à 0 min 10").props.disabled).toBe(true);
    expect(e.bouton("Décaler le passage à 0 min 10").props.disabled).toBe(true);
    expect(e.bouton("Écouter avant, passage à 0 min 10").props.disabled).toBeFalsy();
  });
});

describe("choix et validation", () => {
  it("cinq choix, un seul appel", async () => {
    const liste = [0, 1, 2, 3, 4].map((i) => p(`p${i}`, { debutSec: 10 * (i + 1), finSec: 10 * (i + 1) + 1 }));
    const e = monter(liste);
    for (const m of ["0 min 10", "0 min 20", "0 min 30"]) await e.toucher(`Couper le passage à ${m}`);
    for (const m of ["0 min 40", "0 min 50"]) await e.toucher(`Garder le passage à ${m}`);
    expect(e.bouton("Couper le passage à 0 min 10").props["aria-pressed"]).toBe(true);
    expect(texteDe(e.bouton("Couper le passage à 0 min 10").props.children)).toBe("✓ Couper");
    expect(e.actions.trierPassages).not.toHaveBeenCalled();
    await e.toucher("Appliquer 5 choix");
    expect(e.actions.trierPassages).toHaveBeenCalledTimes(1);
    expect(vi.mocked(e.actions.trierPassages).mock.calls[0]).toEqual(["v1", expect.any(Array), "ver1"]);
    expect(vi.mocked(e.actions.trierPassages).mock.calls[0][1]).toHaveLength(5);
    expect(e.ecran()).toContain("Votre vidéo se refait, une seule fois.");
    expect(e.onFini).toHaveBeenCalledWith({ travailId: "t1" });
  });

  it("une version neuve reçue d'en haut remplace la liste rendue", async () => {
    const trierPassages = vi.fn(async () => ({ ok: true as const, donnees: { passages: [p("a", { etat: "garde" })], refus: [], travailId: null } }));
    const e = monter([p("a")], { trierPassages });
    await e.toucher("Garder le passage à 0 min 10");
    await e.toucher("Appliquer 1 choix");
    e.props.versionId = "ver9";
    e.props.passages = [p("z", { debutSec: 33, finSec: 34 })];
    expect(e.bouton("Couper le passage à 0 min 33")).toBeDefined();
  });

  it("le même bouton touché deux fois annule ; un choix inchangé ne part pas", async () => {
    const e = monter([p("a"), p("s", { niveau: "sur", etat: "coupe", debutSec: 30, finSec: 31 })]);
    await e.toucher("Couper le passage à 0 min 10");
    await e.toucher("Couper le passage à 0 min 10");
    await e.toucher("Couper le passage à 0 min 30");
    expect(e.bouton("Appliquer 0 choix").props.disabled).toBe(true);
  });

  it("deux clics : une action, et le bouton est grisé pendant", async () => {
    let finir!: () => void;
    const trierPassages = vi.fn(() => new Promise<never>((r) => (finir = () => r(undefined as never))));
    const e = monter([p("a")], { trierPassages });
    await e.toucher("Garder le passage à 0 min 10");
    const clic = e.bouton("Appliquer 1 choix").props.onClick as () => void;
    clic();
    clic();
    expect(trierPassages).toHaveBeenCalledTimes(1);
    expect(e.bouton("Appliquer 1 choix").props.disabled).toBe(true);
    finir();
  });

  it("choix seulement gardés : « Vos choix sont gardés. », la version neuve sert au tour suivant", async () => {
    const trierPassages = vi.fn(async () => ({ ok: true as const, donnees: { passages: [p("a", { etat: "garde" })], refus: [], travailId: null, versionId: "ver2" } }));
    const e = monter([p("a")], { trierPassages });
    await e.toucher("Garder le passage à 0 min 10");
    await e.toucher("Appliquer 1 choix");
    expect(e.ecran()).toContain("Vos choix sont gardés.");
    expect(e.onFini).toHaveBeenCalledWith({ travailId: null, versionId: "ver2" });
    await e.toucher("Couper le passage à 0 min 10");
    await e.toucher("Appliquer 1 choix");
    expect(vi.mocked(trierPassages).mock.calls[1]).toEqual(["v1", [{ id: "a", choix: "couper" }], "ver2"]);
  });

  it("un refus sur trois : message sous le bon passage, son choix reste, les deux autres sont pris", async () => {
    const apres = [p("a", { etat: "coupe" }), p("b", { debutSec: 20, finSec: 21 }), p("c", { debutSec: 42, finSec: 43, etat: "coupe" })];
    const trierPassages = vi.fn(async () => ({ ok: true as const, donnees: { passages: apres, refus: [{ id: "b", message: "Ce décalage couperait un mot." }], travailId: "t1" } }));
    const e = monter(trois(), { trierPassages });
    for (const m of ["0 min 10", "0 min 20", "0 min 42"]) await e.toucher(`Couper le passage à ${m}`);
    await e.toucher("Appliquer 3 choix");
    const lignes = e.rendre().filter((n) => n.type === "li").map((n) => texteDe(n.props.children));
    expect(lignes.filter((l) => l.includes("couperait un mot"))).toHaveLength(1);
    expect(lignes[1]).toContain("couperait un mot");
    expect(e.bouton("Couper le passage à 0 min 20").props["aria-pressed"]).toBe(true);
    expect(e.bouton("Couper le passage à 0 min 10").props["aria-pressed"]).toBe(false);
    expect(e.bouton("Appliquer 1 choix").props.disabled).toBeFalsy();
  });

  it.each([
    ["refus de l'action", async () => ({ ok: false as const, code: "INTROUVABLE" as const, message: "La vidéo a changé : rouvrez la liste." }), "La vidéo a changé : rouvrez la liste."],
    ["panne", async () => Promise.reject(new Error("réseau")), "L'action n'a pas abouti."],
  ])("échec complet (%s) : message, Réessayer, choix gardés", async (_n, action, message) => {
    const trierPassages = vi.fn(action);
    const e = monter([p("a")], { trierPassages });
    await e.toucher("Couper le passage à 0 min 10");
    await e.toucher("Appliquer 1 choix");
    expect(e.ecran()).toContain(message);
    await e.toucher("Réessayer");
    expect(trierPassages).toHaveBeenCalledTimes(2);
    expect(e.bouton("Couper le passage à 0 min 10").props["aria-pressed"]).toBe(true);
  });
});

describe("décalage", () => {
  const deux = () => [p("a"), p("b", { debutSec: 20, finSec: 21 })];

  it("rouvrir un passage décalé, un autre étant ouvert, ne perd pas son décalage", async () => {
    const e = monter(deux());
    await e.toucher("Décaler le passage à 0 min 10");
    await e.toucher("Fin 0,05 s plus tard, passage à 0 min 10");
    await e.toucher("Décaler le passage à 0 min 20");
    await e.toucher("Décaler le passage à 0 min 10");
    expect(e.bouton("Décaler le passage à 0 min 10").props["aria-pressed"]).toBe(true);
    expect(e.bouton("Décaler le passage à 0 min 10").props["aria-expanded"]).toBe(true);
    // Refermer le passage ouvert annule toujours son décalage.
    await e.toucher("Décaler le passage à 0 min 10");
    expect(e.bouton("Décaler le passage à 0 min 10").props["aria-pressed"]).toBe(false);
  });
});

describe("écoute", () => {
  it("avant : de 1,5 s avant à 1,5 s après, une seule adresse gardée", async () => {
    const e = monter(trois());
    await e.toucher("Écouter avant, passage à 0 min 10");
    expect(e.lecteur.src).toBe("son-1");
    expect(e.lecteur.sauts).toEqual([8.5]);
    e.lecteur.avancer(11);
    expect(e.lecteur.paused).toBe(false);
    e.lecteur.avancer(13.5);
    expect(e.lecteur.paused).toBe(true);
    await e.toucher("Écouter avant, passage à 0 min 20");
    expect(e.actions.adresseSonLeger).toHaveBeenCalledTimes(1);
  });

  it("après : le passage n'est jamais joué", async () => {
    const e = monter([p("a")]);
    await e.toucher("Écouter après, passage à 0 min 10");
    expect(e.lecteur.sauts).toEqual([8.5]);
    e.lecteur.avancer(10);
    await vi.advanceTimersByTimeAsync(0);
    expect(e.lecteur.sauts).toEqual([8.5, 12]);
    expect(e.lecteur.paused).toBe(false);
    e.lecteur.avancer(13.5);
    expect(e.lecteur.paused).toBe(true);
  });

  it("un passage tout au début s'arrête bien", async () => {
    const e = monter([p("a", { debutSec: 0.5, finSec: 1 })]);
    await e.toucher("Écouter avant, passage à 0 min 01");
    e.lecteur.avancer(2.5);
    expect(e.lecteur.paused).toBe(true);
  });

  it("sans évènement, la minuterie fait le saut et l'arrêt", async () => {
    const e = monter([p("a")]);
    await e.toucher("Écouter après, passage à 0 min 10");
    await vi.advanceTimersByTimeAsync(1500);
    expect(e.lecteur.sauts).toEqual([8.5, 12]);
    await vi.advanceTimersByTimeAsync(1500);
    expect(e.lecteur.paused).toBe(true);
  });

  it("écoute les bornes du décalage en cours", async () => {
    const e = monter([p("a")]);
    await e.toucher("Décaler le passage à 0 min 10");
    await e.toucher("Fin 0,05 s plus tard, passage à 0 min 10");
    await e.toucher("Fin 0,05 s plus tard, passage à 0 min 10");
    await e.toucher("Écouter après, passage à 0 min 10");
    e.lecteur.avancer(10);
    await vi.advanceTimersByTimeAsync(0);
    expect(e.lecteur.sauts).toEqual([8.5, 12.1]);
  });

  it("un autre bouton arrête le premier ; quitter la liste arrête le son", async () => {
    const e = monter(trois());
    await e.toucher("Écouter après, passage à 0 min 10");
    await e.toucher("Écouter avant, passage à 0 min 42");
    await vi.advanceTimersByTimeAsync(2000);
    expect(e.lecteur.sauts).toEqual([8.5, 40.5]);
    e.rendre();
    const nettoyages = e.etat.effets.map((f) => f());
    nettoyages.forEach((n) => n?.());
    expect(e.lecteur.paused).toBe(true);
  });

  it("adresse périmée puis erreur de lecture : une adresse neuve, une seule demande de plus, à la même seconde", async () => {
    let n = 0;
    const adresseSonLeger = vi.fn(async () => ({ ok: true as const, donnees: { url: `son-${++n}`, expireLe: new Date(Date.now() + 900_000).toISOString(), dureeSec: 60 } }));
    const e = monter([p("a")], { adresseSonLeger });
    await e.toucher("Écouter avant, passage à 0 min 10");
    e.lecteur.temps = 9.25;
    vi.setSystemTime(Date.now() + 1_000_000);
    e.lecteur.emettre("error");
    await vi.advanceTimersByTimeAsync(0);
    expect(e.lecteur.src).toBe("son-2");
    expect(e.lecteur.sauts.at(-1)).toBe(9.25);
    e.lecteur.emettre("error");
    await vi.advanceTimersByTimeAsync(0);
    expect(adresseSonLeger).toHaveBeenCalledTimes(2);
    expect(e.ecran()).toContain("L'écoute n'a pas abouti.");
  });

  it("à moins de 60 s de la fin, l'adresse est redemandée", async () => {
    const e = monter([p("a")]);
    await e.toucher("Écouter avant, passage à 0 min 10");
    vi.setSystemTime(Date.now() + 850_000);
    await e.toucher("Écouter avant, passage à 0 min 10");
    expect(e.actions.adresseSonLeger).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["dès l'appui", { refuses: [1], sansSaut: true }],
    ["après le saut", { refuses: [2], sansSaut: false }],
  ])("lecture refusée %s : « Touchez encore pour écouter », effacé dès que le son part", async (_n, reglage) => {
    const e = monter([p("a")]);
    e.rendre();
    Object.assign(e.lecteur, reglage);
    await e.toucher("Écouter avant, passage à 0 min 10");
    expect(e.ecran()).toContain("Touchez encore pour écouter.");
    Object.assign(e.lecteur, { refuses: [], sansSaut: false });
    await e.toucher("Écouter avant, passage à 0 min 10");
    expect(e.ecran()).not.toContain("Touchez encore");
    expect(e.lecteur.paused).toBe(false);
  });

  it("une lecture seulement interrompue ne demande pas de toucher encore", async () => {
    const e = monter([p("a")]);
    e.rendre();
    Object.assign(e.lecteur, { refuses: [1, 2], refus: "AbortError" });
    await e.toucher("Écouter avant, passage à 0 min 10");
    expect(e.ecran()).not.toContain("Touchez encore");
  });

  it("ancienne vidéo : l'écoute le dit, les autres boutons marchent", async () => {
    const e = monter([p("a")], { adresseSonLeger: vi.fn(async () => ({ ok: true as const, donnees: null })) });
    await e.toucher("Écouter avant, passage à 0 min 10");
    expect(e.ecran()).toContain("Écoute indisponible pour cette vidéo.");
    await e.toucher("Couper le passage à 0 min 10");
    expect(e.bouton("Appliquer 1 choix").props.disabled).toBeFalsy();
  });
});
