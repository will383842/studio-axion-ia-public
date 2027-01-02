/** Fiche X-25b : la carte « Images d'Internet ». Aucune action : tout arrive en propriétés. */
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CarteImageInternet, type ProprietesCarteImageInternet } from "@/components/facecam/parcours/CarteImageInternet";
import type { VueImageInternet } from "@/services/images-internet";

const image: VueImageInternet = {
  id: "pexels-1",
  etat: "en-attente",
  apercu: "https://stockage.invalid/apercu",
  source: "pexels",
  page: "https://www.pexels.com/photo/1/",
  auteur: "Auteur inventé",
  licence: "libre",
  adresseLicence: "https://www.pexels.com/license/",
};
const rien = () => {};
const rendre = (plus: Partial<ProprietesCarteImageInternet> = {}) => renderToStaticMarkup(<CarteImageInternet images={[image]} onRepondre={rien} {...plus} />);

describe("X-25b · la carte", () => {
  it("image, source, auteur, licence en liens, et les deux réponses", () => {
    const html = rendre();
    for (const t of [image.apercu!, "Pexels", "Auteur inventé", image.page, image.adresseLicence, "Oui, je suis d’accord", ">Non<"]) expect(html).toContain(t);
    expect(html).toContain("Regardez s’il y a un logo ou une marque : nous ne savons pas le détecter.");
    expect(html).toContain("Sans réponse demain, elle est effacée.");
  });

  it("aucun bouton pressé ni coché d'avance, 44 px au moins", () => {
    const html = rendre();
    expect(html).not.toMatch(/aria-pressed="true"|checked|autofocus/i);
    const boutons = html.match(/<button[^>]*>/g)!;
    expect(boutons).toHaveLength(2);
    for (const b of boutons) expect(b).toContain("min-h-11");
  });

  it.each([
    [{ enRecherche: true }, "Recherche en cours"],
    [{ images: [{ ...image, etat: "controle", apercu: undefined }] }, "Nous vérifions l’image"],
    [{ images: [{ ...image, etat: "acceptee" }] }, "Notée. Elle n’est pas encore dans la vidéo."],
    [{ images: [{ ...image, etat: "refusee", apercu: undefined }] }, "Refusée"],
    [{ images: [], resultat: "rien" }, "Rien trouvé"],
    [{ images: [], resultat: "echec" }, "La recherche n’a pas marché"],
    [{ images: [], resultat: "ferme" }, "Les conditions des banques d’images ne sont pas encore relues."],
  ] as const)("état %#", (plus, texte) => {
    expect(rendre(plus as unknown as Partial<ProprietesCarteImageInternet>)).toContain(texte);
  });

  it("image acceptée : « Non » reste là pour revenir dessus", () => {
    const html = rendre({ images: [{ ...image, etat: "acceptee" }] });
    expect(html).toContain(">Non<");
    expect(html).not.toContain("Oui, je suis d’accord");
  });

  it("image acceptée, « Non » parti en échec : le message et « Réessayer »", () => {
    const html = rendre({ images: [{ ...image, etat: "acceptee" }], erreur: { imageId: "pexels-1", message: "Un souci est survenu.", reponse: "non" } });
    for (const t of ["Un souci est survenu.", "Réessayer"]) expect(html).toContain(t);
  });

  it("une réponse en échec : la carte reste en attente, avec « Réessayer »", () => {
    const html = rendre({ erreur: { imageId: "pexels-1", message: "Un souci est survenu.", reponse: "oui" } });
    for (const t of ["Un souci est survenu.", "Réessayer", "Oui, je suis d’accord"]) expect(html).toContain(t);
  });

  it("rien à montrer, ou seulement des images écartées : aucune carte", () => {
    expect(rendre({ images: [] })).toBe("");
    expect(rendre({ images: [{ ...image, etat: "ecartee" }] })).toBe("");
  });

  it("n'importe aucune action", () => {
    expect(readFileSync("src/components/facecam/parcours/CarteImageInternet.tsx", "utf8")).not.toMatch(/actions-|from "@\/app/);
  });
});
