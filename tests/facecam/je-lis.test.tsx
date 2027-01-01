/** Page « Je lis » : le vrai prompteur, le code à scanner (adresse courte, jamais le texte), la session exigée. */
import type { ReactElement, ReactNode } from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { texteDe, trouver } from "../aides/crochets-factices";
import { mockHeaders, mockNavigation, Redirection, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

const m = vi.hoisted(() => ({ origine: "https://studio.exemple" }));
vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
// Le rendu statique sert l'état du navigateur : l'origine est alors connue.
vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), useSyncExternalStore: () => m.origine }));

const MDP = "essai-facecam-je-lis";
type El = ReactElement<Record<string, unknown>>;

async function charger({ connecte = true } = {}) {
  vi.resetModules();
  const memoire = await import("@/donnees/memoire");
  memoire.reinitialiserDepots();
  reinitialiserRequete();
  if (connecte) await (await import("@/services/auth")).seConnecter(MDP, false);
  const version = (formatId: string, prompteur: string) =>
    memoire.depots().variantes.enregistrer({ id: "var-essai", scriptMaitreId: "sm-essai", code: "V-1", formatId, prompteur } as never);
  const Page = (await import("@/app/(studio)/ecrire/sujets/[id]/lire/[varianteId]/page")).default;
  const ouvrir = (id = "sm-essai") => Page({ params: Promise.resolve({ id, varianteId: "var-essai" }) }) as Promise<ReactNode>;
  const { LecturePrompteur } = await import("@/components/tournage/LecturePrompteur");
  const { DepartIpad } = await import("@/components/facecam/DepartIpad");
  const { CodeAScanner } = await import("@/components/tournage/CodeAScanner");
  const de = (arbre: ReactNode, type: unknown) => trouver(arbre, (e) => e.type === type);
  return { version, ouvrir, de, LecturePrompteur, DepartIpad, CodeAScanner };
}

beforeEach(async () => {
  m.origine = "https://studio.exemple";
  await preparerMotDePasse(MDP);
});

describe("page « Je lis »", () => {
  it("face caméra : le prompteur dans l'écran de départ, retour à « J'envoie », le code au-dessus", async () => {
    const r = await charger();
    await r.version("facecam", "1. Bonjour / à vous");
    const arbre = await r.ouvrir();
    const [prompteur] = r.de(arbre, r.LecturePrompteur) as El[];
    expect(prompteur.props).toEqual({ texte: "Bonjour à vous", titre: "V-1", retour: "/envoyer/var-essai" });
    const [depart] = r.de(arbre, r.DepartIpad) as El[];
    expect(r.de(depart, r.LecturePrompteur)).toHaveLength(1);
    const [code] = r.de(arbre, r.CodeAScanner) as El[];
    expect(code.props.chemin).toBe("/ecrire/sujets/sm-essai/lire/var-essai");
    expect(r.de(depart, r.CodeAScanner)).toHaveLength(0);
    const [cache] = trouver(arbre, (e) => String(e.props.className).includes("min-[701px]:block"));
    expect(cache.props.className).toContain("hidden");
    expect(JSON.stringify(trouver(arbre, (e) => e.type === "ol"))).toBe("[]");
  });

  it("un autre format : prompteur seul, sans écran de départ ni code, retour au sujet", async () => {
    const r = await charger();
    await r.version("avocat", "1. Bonjour");
    const arbre = await r.ouvrir();
    expect((r.de(arbre, r.LecturePrompteur)[0] as El).props.retour).toBe("/ecrire/sujets/sm-essai");
    expect(r.de(arbre, r.DepartIpad)).toHaveLength(0);
    expect(r.de(arbre, r.CodeAScanner)).toHaveLength(0);
  });

  it("texte vide : « Écrivez d'abord votre texte », avec le lien vers le sujet", async () => {
    const r = await charger();
    await r.version("facecam", "1. \n");
    const arbre = await r.ouvrir();
    const [lien] = trouver(arbre, (e) => e.props.href === "/ecrire/sujets/sm-essai" && !e.props.retour);
    expect(texteDe(lien as ReactNode)).toBe("Écrivez d'abord votre texte");
    expect(r.de(arbre, r.LecturePrompteur)).toHaveLength(0);
  });

  it("version d'un autre sujet : introuvable", async () => {
    const r = await charger();
    await r.version("facecam", "1. Bonjour");
    await expect(r.ouvrir("autre")).rejects.toThrow("NOT_FOUND");
  });

  it("sans session : redirection", async () => {
    const r = await charger({ connecte: false });
    await r.version("facecam", "1. Bonjour");
    await expect(r.ouvrir()).rejects.toMatchObject({ digest: expect.stringContaining("NEXT_REDIRECT") as string });
    expect(Redirection).toBeDefined();
  });
});

describe("code à scanner à l'écran", () => {
  const chemin = "/ecrire/sujets/sm-essai/lire/var-essai";

  it("porte l'adresse courte et rien d'autre, noir sur blanc, marge de quatre", async () => {
    const { CodeAScanner } = await import("@/components/tournage/CodeAScanner");
    const { codeAScanner } = await import("@/lib/code-a-scanner");
    const html = renderToStaticMarkup(createElement(CodeAScanner, { chemin, libelle: "Lire sur ma tablette" }));
    const attendu = codeAScanner(`https://studio.exemple${chemin}`)!;
    let trace = "";
    for (let y = 0; y < attendu.taille; y++) for (let x = 0; x < attendu.taille; x++) if (attendu.noir(x, y)) trace += `M${x + 4} ${y + 4}h1v1h-1z`;
    expect(html).toContain(`d="${trace}"`);
    expect(html).toContain(`viewBox="0 0 ${attendu.taille + 8} ${attendu.taille + 8}"`);
    expect(html).toContain('fill="white"');
    expect(html).toContain(`https://studio.exemple${chemin}`);
    expect(html).toContain("La première fois, la tablette vous demandera de vous connecter.");
  });

  it("adresse trop longue : pas de code, l'adresse seule", async () => {
    const { CodeAScanner } = await import("@/components/tournage/CodeAScanner");
    const html = renderToStaticMarkup(createElement(CodeAScanner, { chemin: `/${"a".repeat(300)}`, libelle: "Lire" }));
    expect(html).not.toContain("<svg");
    expect(html).toContain("a".repeat(300));
  });
});
