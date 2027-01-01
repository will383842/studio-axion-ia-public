/**
 * X-10 : un envoi refusé par le serveur (le fichier est arrivé, la réception dit non) n'est pas une coupure.
 * La correction d'`EnvoiIphone` attend les autres changements de ce composant : les essais `it.fails` décrivent
 * le comportement voulu et rougiront dès qu'il sera en place (les passer alors en `it`).
 */
import { type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Mini-rendu avec effets : jsdom n'est pas installé. */
const h = vi.hoisted(() => ({ actif: null as null | { cases: unknown[]; i: number; effets: (() => void)[] } }));
vi.mock("react", async (original) => {
  const vrai = await original<typeof import("react")>();
  const caseDe = <T,>(creer: () => T): [T, number] => {
    const a = h.actif!;
    const i = a.i++;
    if (i >= a.cases.length) a.cases.push(creer());
    return [a.cases[i] as T, i];
  };
  const useState = (init: unknown) => {
    const a = h.actif;
    if (!a) return vrai.useState(init);
    const [, i] = caseDe(() => (typeof init === "function" ? (init as () => unknown)() : init));
    return [a.cases[i], (v: unknown) => void (a.cases[i] = typeof v === "function" ? (v as (x: unknown) => unknown)(a.cases[i]) : v)];
  };
  const useRef = (init: unknown) => (h.actif ? caseDe(() => ({ current: init }))[0] : vrai.useRef(init));
  const useCallback = (f: never, deps: unknown[]) => (h.actif ? f : vrai.useCallback(f, deps));
  const useEffect = (f: () => void | (() => void), deps?: unknown[]) => {
    const a = h.actif;
    if (!a) return vrai.useEffect(f, deps);
    const [memo] = caseDe(() => ({ deps: null as unknown[] | null, nettoyer: undefined as void | (() => void) }));
    a.effets.push(() => {
      if (memo.deps && deps && deps.every((d, i) => Object.is(d, memo.deps![i]))) return;
      memo.nettoyer?.();
      memo.deps = deps ?? null;
      memo.nettoyer = f();
    });
  };
  return { ...vrai, default: vrai, useState, useRef, useCallback, useEffect };
});

const { envoyerFichier, recevoir } = vi.hoisted(() => ({ envoyerFichier: vi.fn(), recevoir: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }) }));
vi.mock("@/lib/envoi-multipart", () => ({ envoyerFichier }));
vi.mock("@/app/(studio)/envoyer/actions", () => ({ recevoirVideoFacecamAction: recevoir }));
vi.mock("@/components/ui/Toast", () => ({ notifier: { info: () => undefined, erreur: () => undefined, succes: () => undefined } }));
vi.mock("@/components/google-drive/SelecteurDrive", () => ({ SelecteurDrive: () => null }));
vi.mock("@/components/matieres/Dictee", () => ({ ajouterDicte: (t: string) => t, BoutonMicro: () => null, useDictee: () => ({ ecoute: false, basculer: () => undefined }) }));

const { EnvoiIphone } = await import("@/components/facecam/EnvoiIphone");

const MOTIF = "Ce fichier n'est pas une vidéo que le studio sait lire.";
type Props = { children?: ReactNode; onClick?: () => void; onChange?: (e: unknown) => void; onPret?: (r: unknown) => unknown; type?: string };
function elements(n: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(n)) return n.flatMap(elements);
  if (!n || typeof n !== "object" || !("props" in n)) return [];
  const e = n as ReactElement<Props>;
  return [e, ...elements(e.props.children)];
}
const texte = (n: ReactNode) => renderToStaticMarkup(n as ReactElement).replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();

function monter() {
  const etat = { cases: [] as unknown[], i: 0, effets: [] as (() => void)[] };
  const rendre = () => {
    etat.i = 0;
    etat.effets = [];
    h.actif = etat;
    let arbre: ReactNode;
    try {
      arbre = EnvoiIphone({ vue: { varianteId: "var-1", titre: "Essai", dejaRecue: false } as never });
    } finally {
      h.actif = null;
    }
    etat.effets.forEach((f) => f());
    return arbre;
  };
  const apres = async () => {
    for (let i = 0; i < 5; i++) await new Promise((ok) => setTimeout(ok, 0));
    return rendre();
  };
  const choisir = async () => {
    const entree = elements(rendre()).find((e) => e.type === "input")!;
    entree.props.onChange!({ target: { files: [{ name: "prise.mov", size: 1, type: "video/quicktime" }] } });
    return apres();
  };
  const depuisDrive = async () => {
    const drive = elements(rendre()).find((e) => e.props.onPret)!;
    await drive.props.onPret!({ fichierId: "f-drive", dureeSec: 30 });
    return apres();
  };
  const bouton = (arbre: ReactNode, libelle: string) => elements(arbre).find((e) => e.props.onClick && texte(e).endsWith(libelle));
  return { choisir, depuisDrive, bouton, apres };
}

beforeEach(() => {
  vi.stubGlobal("window", new EventTarget());
  envoyerFichier.mockReset().mockResolvedValue({ fichierId: "f-1" });
  recevoir.mockReset().mockResolvedValue({ ok: false, message: MOTIF });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("envoi refusé par le serveur", () => {
  it("le motif du serveur est affiché, après un seul envoi", async () => {
    expect(texte(await monter().choisir())).toContain(MOTIF);
    expect(envoyerFichier).toHaveBeenCalledTimes(1);
    expect(recevoir).toHaveBeenCalledTimes(1);
  });

  it.fails("ne s'appelle pas « en pause » et propose deux sorties", async () => {
    const m = monter();
    const arbre = await m.choisir();
    expect(texte(arbre)).not.toContain("pause");
    expect(texte(arbre)).toContain("Votre vidéo n'a pas été acceptée");
    expect(m.bouton(arbre, "Réessayer")).toBeDefined();
    expect(m.bouton(arbre, "Choisir une autre vidéo")).toBeDefined();
  });

  it.fails("« Réessayer » rappelle la réception avec le même fichier, sans rien renvoyer", async () => {
    const m = monter();
    m.bouton(await m.choisir(), "Réessayer")!.props.onClick!();
    await m.apres();
    expect(recevoir).toHaveBeenCalledTimes(2);
    expect(recevoir.mock.calls[1][1]).toBe("f-1");
    expect(envoyerFichier).toHaveBeenCalledTimes(1);
  });

  it.fails("le retour du réseau ne renvoie pas un fichier refusé", async () => {
    const m = monter();
    await m.choisir();
    window.dispatchEvent(new Event("online"));
    await m.apres();
    expect(envoyerFichier).toHaveBeenCalledTimes(1);
  });

  it.fails("depuis le Drive : le même écran", async () => {
    const m = monter();
    const arbre = await m.depuisDrive();
    expect(texte(arbre)).toContain("Votre vidéo n'a pas été acceptée");
    expect(texte(arbre)).not.toContain("pause");
  });
});
