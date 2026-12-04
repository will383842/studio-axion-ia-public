/** Fiche carrousel : l'erreur de légende (?legende=&reseau=) s'affiche, et « Réécrire » est de retour. */
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LegendeReseaux } from "@/components/visuels/LegendeReseaux";

const PAGE = readFileSync("src/app/(studio)/carrousels/[id]/page.tsx", "utf8");

describe("légende : erreur affichée", () => {
  it("la page lit ?legende= et ?reseau= et passe par phraseDuCodeLegende", () => {
    expect(PAGE).toContain("phraseDuCodeLegende");
    expect(PAGE).toMatch(/sp\.legende/);
    expect(PAGE).toMatch(/sp\.reseau/);
  });
  it("le bloc Légende montre l'erreur du réseau concerné en alerte", () => {
    const html = renderToStaticMarkup(<LegendeReseaux id="c1" reseaux={["linkedin", "instagram"]} legendes={{}} statut="valide" erreurLegende={{ reseau: "linkedin", phrase: "Le texte est vide : rien n'a été enregistré." }} enregistrer={async () => undefined} />);
    expect(html).toContain('role="alert"');
    expect(html).toContain("Le texte est vide : rien n&#x27;a été enregistré.");
  });
});

describe("légende : « Réécrire »", () => {
  it("un bouton « Réécrire » par réseau quand l'action est fournie, rien sinon", () => {
    const avec = renderToStaticMarkup(<LegendeReseaux id="c1" reseaux={["linkedin", "instagram"]} legendes={{}} statut="valide" enregistrer={async () => undefined} reecrire={async () => undefined} />);
    expect(avec.match(/Réécrire/g)).toHaveLength(2);
    const sans = renderToStaticMarkup(<LegendeReseaux id="c1" reseaux={["linkedin"]} legendes={{}} statut="valide" enregistrer={async () => undefined} />);
    expect(sans).not.toContain("Réécrire");
  });
  it("la page branche reecrireLegendeAction", () => {
    expect(PAGE).toContain("reecrireLegendeAction");
  });
});
