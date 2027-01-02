/** Mini-rendu d'`EnvoiIphone` avec ses effets (jsdom n'est pas installé), partagé par les essais de l'écran d'envoi. */
import { type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { vi } from "vitest";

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

const faux = vi.hoisted(() => ({ envoyerFichier: vi.fn(), recevoir: vi.fn(), info: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }) }));
vi.mock("@/lib/envoi-multipart", () => ({ envoyerFichier: faux.envoyerFichier }));
vi.mock("@/app/(studio)/envoyer/actions", () => ({ recevoirVideoFacecamAction: faux.recevoir }));
vi.mock("@/components/ui/Toast", () => ({ notifier: { info: faux.info, erreur: () => undefined, succes: () => undefined } }));
vi.mock("@/components/google-drive/SelecteurDrive", () => ({ SelecteurDrive: () => null }));
vi.mock("@/components/matieres/Dictee", () => ({ ajouterDicte: (t: string) => t, BoutonMicro: () => null, useDictee: () => ({ ecoute: false, basculer: () => undefined }) }));

const { EnvoiIphone } = await import("@/components/facecam/EnvoiIphone");
export { faux };

export type Props = { children?: ReactNode; onClick?: () => void; onChange?: (e: unknown) => void; onPret?: (r: unknown) => unknown; type?: string };
export function elements(n: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(n)) return n.flatMap(elements);
  if (!n || typeof n !== "object" || !("props" in n)) return [];
  const e = n as ReactElement<Props>;
  return [e, ...elements(e.props.children)];
}
export const texte = (n: ReactNode) => renderToStaticMarkup(n as ReactElement).replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();

export function monter(vue: Record<string, unknown> = {}, props: Record<string, unknown> = {}) {
  const etat = { cases: [] as unknown[], i: 0, effets: [] as (() => void)[] };
  const rendre = () => {
    etat.i = 0;
    etat.effets = [];
    h.actif = etat;
    let arbre: ReactNode;
    try {
      arbre = EnvoiIphone({ vue: { varianteId: "var-1", titre: "Essai", dejaRecue: false, ...vue } as never, ...props });
    } finally {
      h.actif = null;
    }
    etat.effets.forEach((f) => f());
    return arbre;
  };
  const apres = async () => {
    for (let i = 0; i < 12; i++) await new Promise((ok) => setTimeout(ok, 0));
    return rendre();
  };
  const choisir = async (fichier: unknown = { name: "prise.mov", size: 1, type: "video/quicktime" }) => {
    const entree = elements(rendre()).find((e) => e.type === "input")!;
    entree.props.onChange!({ target: { files: [fichier] } });
    return apres();
  };
  const depuisDrive = async () => {
    const drive = elements(rendre()).find((e) => e.props.onPret)!;
    await drive.props.onPret!({ fichierId: "f-drive", dureeSec: 30 });
    return apres();
  };
  const bouton = (arbre: ReactNode, libelle: string) => elements(arbre).find((e) => e.props.onClick && texte(e).endsWith(libelle));
  const toucher = async (libelle: string) => {
    bouton(rendre(), libelle)!.props.onClick!();
    return apres();
  };
  return { rendre, choisir, depuisDrive, bouton, toucher, apres };
}

/** `localStorage` en mémoire. */
export function stockage() {
  const m = new Map<string, string>();
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}
