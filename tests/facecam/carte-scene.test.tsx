/** D-16c : la carte « Inventer une scène ». Aucune action : l'écran qui la pose décide. */
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CarteScene, type ProprietesCarteScene } from "@/components/facecam/parcours/CarteScene";

const rien = () => {};
const attente = { etat: "en-attente" as const, id: "s1", raison: "Trois papiers se rangent dans un dossier.", debutSec: 12, finSec: 17.4, images: ["/a.jpg", "/b.jpg", "/c.jpg"] };
const rendre = (plus: Partial<ProprietesCarteScene> = {}) => renderToStaticMarkup(<CarteScene vue={{ etat: "aucune" }} onProposer={rien} onRepondre={rien} onRetirer={rien} {...plus} />);
const boutons = (html: string) => [...html.matchAll(/<button([^>]*)>([^<]*)<\/button>/g)].map((m) => ({ attributs: m[1], libelle: m[2] }));

describe("D-16c · la carte", () => {
  it("au départ : un seul bouton", () => {
    expect(boutons(rendre()).map((b) => b.libelle)).toEqual(["Inventer une scène"]);
  });

  it("en attente : trois images, la raison, le moment, trois boutons, aucun pressé d'avance", () => {
    const html = rendre({ vue: attente });
    expect(html.match(/<img/g)).toHaveLength(3);
    expect(html.match(new RegExp(`alt="${attente.raison}"`, "g"))).toHaveLength(3);
    for (const t of [attente.raison, "De 0:12 à 0:17"]) expect(html).toContain(t);
    expect(boutons(html).map((b) => b.libelle)).toEqual(["Oui, mets-la", "Non", "Une autre idée"]);
    expect(html).not.toMatch(/aria-pressed="true"|autofocus|remplace/i);
    for (const b of boutons(html)) expect(b.attributs).toContain("min-h-11");
  });

  it("elle remplace une animation : c'est dit", () => {
    expect(rendre({ vue: { ...attente, remplace: true } })).toContain("Elle remplace une animation");
  });

  it("réponse en cours : les boutons sont bloqués", () => {
    for (const b of boutons(rendre({ vue: attente, enReponse: true }))) expect(b.attributs).toContain("disabled");
  });

  it.each([
    [{ enRecherche: true }, "Je cherche une idée, une minute environ", []],
    [{ vue: { etat: "posee" } }, "La scène est dans votre vidéo.", ["Enlever la scène"]],
    [{ vue: { etat: "refusee" } }, "Scène écartée : votre vidéo ne change pas.", ["Une autre idée"]],
    [{ vue: { etat: "rien" } }, "Vos animations suffisent : je n&#x27;ai pas mieux à proposer.", []],
    [{ vue: { etat: "echec" } }, "Je n&#x27;ai pas pu préparer la scène.", ["Réessayer"]],
    [{ vue: { etat: "perimee" } }, "La vidéo a changé depuis cette idée.", ["Une autre idée"]],
  ] as const)("état %#", (plus, texte, libelles) => {
    const html = rendre(plus as unknown as Partial<ProprietesCarteScene>);
    expect(html).toContain(texte);
    expect(boutons(html).map((b) => b.libelle)).toEqual(libelles);
  });

  it("une phrase d'erreur s'affiche avec la carte", () => {
    const html = rendre({ vue: attente, erreur: "La pose n'a pas pu partir." });
    expect(html).toContain("La pose n&#x27;a pas pu partir.");
    expect(html).toContain("Oui, mets-la");
  });

  it("aucun montant, aucune action importée", () => {
    const source = readFileSync("src/components/facecam/parcours/CarteScene.tsx", "utf8");
    expect(source).not.toMatch(/actions-|from "@\/app|from "@\/services|€|\$\d|dollar/);
  });
});
