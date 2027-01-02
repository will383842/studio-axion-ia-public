/** Bilan de fin, à l'écran (fiche X-11). Sans DOM : le composant est appelé, puis son arbre est lu. */
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BilanFin } from "@/components/facecam/BilanFin";
import type { VueBilan } from "@/domaine/bilan-facecam";
import { trouver } from "../aides/crochets-factices";
import { controlerEcran } from "./garde-contrat-ecran";

let contexte: { cocher: ReturnType<typeof vi.fn>; cases: Record<string, boolean> } | null = null;
vi.mock("@/components/publication/ContexteVideo", () => ({ useVideoFacultatif: () => contexte }));

const bilan = (plus: Partial<VueBilan> = {}): VueBilan => ({
  phrase: "1 point à regarder avant de publier.",
  defauts: 1,
  casesACocher: ["image", "sousTitres"],
  lignes: [
    { cle: "taille", etat: "defaut", titre: "Taille de l'image", message: "Taille inattendue" },
    { cle: "duree", etat: "bon", titre: "Durée", message: "Durée juste" },
    { cle: "x", etat: "non-verifie", titre: "Ligne inconnue", message: "Ligne inconnue" },
  ],
  ...plus,
});
const html = (b: VueBilan, enCours = false) => renderToStaticMarkup(<BilanFin bilan={b} videoId="v1" enCours={enCours} />);
const boutons = (n: ReactNode) => trouver(n, (e) => e.type === "button");

const defiler = vi.fn();
beforeEach(() => {
  contexte = { cocher: vi.fn(), cases: { image: false, son: false, sousTitres: false, mentionIA: false, droits: false } };
  defiler.mockClear();
  vi.stubGlobal("document", { getElementById: (id: string) => (id === "avant-publier" ? { scrollIntoView: defiler } : null) });
});

describe("BilanFin", () => {
  it("dit chaque état en mots ; les points bons sont repliés", () => {
    const h = html(bilan());
    for (const t of ["1 point à regarder", "Défaut", "Taille inattendue", "Non vérifié", "1 point vérifié", "Durée juste"]) expect(h).toContain(t);
    expect(h.indexOf("<details")).toBeLessThan(h.indexOf("Durée juste"));
    expect(h.indexOf("Taille inattendue")).toBeLessThan(h.indexOf("<details"));
    expect(h.split("Ligne inconnue")).toHaveLength(2);
    expect(h).not.toContain("Contrôle de la version actuelle.");
    expect(html(bilan(), true)).toContain("Contrôle de la version actuelle.");
  });

  it("« Publier quand même » coche les seules cases du bilan, puis descend, sans rien publier", () => {
    const [bouton] = boutons(BilanFin({ bilan: bilan(), videoId: "v1" }));
    (bouton.props.onClick as () => void)();
    expect(contexte!.cocher.mock.calls).toEqual([["image", true], ["sousTitres", true]]);
    expect(defiler).toHaveBeenCalled();
    const source = readFileSync("src/components/facecam/BilanFin.tsx", "utf8");
    expect(source).not.toMatch(/actions|droits|mentionIA/);
  });

  it("ne recoche pas une case déjà cochée", () => {
    contexte!.cases.image = true;
    (boutons(BilanFin({ bilan: bilan(), videoId: "v1" }))[0].props.onClick as () => void)();
    expect(contexte!.cocher.mock.calls).toEqual([["sousTitres", true]]);
  });

  it("pas de défaut : pas de bouton", () => {
    expect(html(bilan({ defauts: 0 }))).not.toContain("Publier quand même");
  });

  it("hors de la fiche vidéo : un lien vers elle", () => {
    contexte = null;
    const h = html(bilan());
    expect(h).toContain('href="/videos/v1"');
    expect(h).not.toContain("<button");
  });

  it("respecte le contrat d'écran", () => {
    const chemin = "src/components/facecam/BilanFin.tsx";
    expect(controlerEcran(readFileSync(chemin, "utf8"), chemin)).toEqual([]);
  });
});
