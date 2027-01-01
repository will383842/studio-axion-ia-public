/** C-02b : les trois boutons du niveau de retouche. Posés nulle part pour l'instant. */
import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { NiveauRetouche } from "@/components/facecam/NiveauRetouche";
import { controlerEcran } from "./garde-contrat-ecran";

type Props = { children?: ReactNode; onClick?: () => void };

function boutons(noeud: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(noeud)) return noeud.flatMap(boutons);
  if (!isValidElement<Props>(noeud)) return [];
  return noeud.type === "button" ? [noeud] : boutons(noeud.props.children);
}

describe("NiveauRetouche", () => {
  it("trois boutons, l'actif annoncé", () => {
    const html = renderToStaticMarkup(<NiveauRetouche niveau="naturel" onChoisir={() => {}} />);
    const vus = [...html.matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>([^<]+)<\/button>/g)].map((m) => [m[2], m[1]]);
    expect(vus).toEqual([["Aucun", "false"], ["Naturel", "true"], ["Soigné", "false"]]);
    expect(html.match(/min-h-11/g)).toHaveLength(3);
    expect(html).not.toContain("disabled=");
  });

  it("choisir rend le niveau du bouton", () => {
    const onChoisir = vi.fn();
    for (const b of boutons(NiveauRetouche({ niveau: "aucun", onChoisir }))) b.props.onClick!();
    expect(onChoisir.mock.calls.map((c) => c[0])).toEqual(["aucun", "naturel", "soigne"]);
  });

  it("occupé : les trois sont grisés", () => {
    const html = renderToStaticMarkup(<NiveauRetouche niveau="soigne" onChoisir={() => {}} occupe />);
    expect(html.match(/disabled=""/g)).toHaveLength(3);
  });

  it("respecte le contrat d'écran", () => {
    const fichier = "src/components/facecam/NiveauRetouche.tsx";
    expect(controlerEcran(readFileSync(fichier, "utf-8"), fichier)).toEqual([]);
  });
});
