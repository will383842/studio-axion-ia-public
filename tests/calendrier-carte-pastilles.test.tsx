/** Carte du calendrier : pastilles du premier commentaire et du mot (rendu serveur, données fictives). */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CarteEntreeCalendrier, type EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";
import { pastillesCommentaire } from "@/domaine/calendrier/pastilles";

const entree: EntreeCarte = { cle: "c1", jour: "2026-12-05", reseau: "instagram", type: "image", etat: "a_valider", heure: "10:00" };

describe("CarteEntreeCalendrier · pastilles", () => {
  it("sans la propriété, le rendu est inchangé", () => {
    const html = renderToStaticMarkup(<CarteEntreeCalendrier entree={entree} />);
    expect(html).not.toContain("data-pastille");
    expect(html).not.toContain("1er commentaire");
  });
  it("avec la propriété : pastille du mot, alerte en texte, étiquettes dans l'aria-label", () => {
    const pastilles = pastillesCommentaire({ reseau: "instagram", texteCommentaire: true, mot: "GUIDE", guide: "manquant", systeme: "allume", validations: "ok" });
    const html = renderToStaticMarkup(<CarteEntreeCalendrier entree={entree} pastilles={pastilles} />);
    expect(html).toContain('data-pastille-mot="manquant"');
    expect(html).toContain("data-pastille-commentaire=\"oui\"");
    expect(html).toContain("guide MANQUANT");
    const aria = /aria-label="([^"]*)"/.exec(html)?.[1] ?? "";
    expect(aria).toContain("1er commentaire : oui");
    expect(aria).toContain("mot GUIDE → guide MANQUANT");
  });
});
