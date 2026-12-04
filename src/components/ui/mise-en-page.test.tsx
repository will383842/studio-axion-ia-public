import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EnTeteSection, LienRetour } from "./EnTetePage";
import { Tuile } from "./Tuile";

describe("mise en page : rien ne sort de son cadre", () => {
  it("« Tout voir » n'a pas de marge négative qui dépasse du parent", () => {
    const html = renderToStaticMarkup(<EnTeteSection titre="Brouillons" lien={{ href: "/videos" }} />);
    expect(html).toContain("Tout voir");
    expect(html).not.toContain("-mr-2");
  });
  it("le lien retour n'a pas de marge négative", () => {
    expect(renderToStaticMarkup(<LienRetour href="/videos" libelle="Mes vidéos" />)).not.toContain("-ml-2");
  });
  it("la tuile coupe un libellé sans espace et garde son compteur dans la tuile", () => {
    const html = renderToStaticMarkup(<Tuile href="/x" icone="film" libelle="MotSansEspaceTresLong" compteur={6} />);
    expect(html).toContain("min-w-0");
    expect(html).toContain("overflow-wrap:anywhere");
    expect(html).toContain("shrink-0");
  });
});
