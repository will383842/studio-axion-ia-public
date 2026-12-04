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

describe("CarteEntreeCalendrier · repère de compte (D3)", () => {
  const li: EntreeCarte = { ...entree, reseau: "linkedin", compte: "Axion IA · Page", compteId: "x:li:page", compteFamille: "marque", compteInitiales: "AI", compteNomComplet: "Axion IA" };
  it("la carte porte data-compte-famille, une pastille d'initiales cachée aux lecteurs d'écran et le nom complet en title", () => {
    const html = renderToStaticMarkup(<CarteEntreeCalendrier entree={li} />);
    expect(html).toContain('data-compte-famille="marque"');
    expect(html).toMatch(/<[^>]*aria-hidden="true"[^>]*>AI</);
    expect(html).toContain('title="Axion IA"');
    expect(html).toContain("Axion IA · Page");
  });
  it("l'aria-label de la carte contient « compte » et le nom complet", () => {
    const aria = /aria-label="([^"]*)"/.exec(renderToStaticMarkup(<CarteEntreeCalendrier entree={li} />))?.[1] ?? "";
    expect(aria).toContain("compte Axion IA");
  });
  it("famille personne : couleur par jeton, jamais par classe orange ni bleue", () => {
    const html = renderToStaticMarkup(<CarteEntreeCalendrier entree={{ ...li, compte: "Prénom Test · Page", compteFamille: "personne", compteInitiales: "PT", compteNomComplet: "Prénom Test" }} />);
    expect(html).toContain('data-compte-famille="personne"');
    expect(html).toContain("var(--compte-personne)");
    expect(html).not.toMatch(/class="[^"]*orange/);
    expect(html).not.toMatch(/class="[^"]*(blue|bleu|sky|indigo)/);
  });
  it("a-choisir : « Compte à choisir » en pointillés", () => {
    const html = renderToStaticMarkup(<CarteEntreeCalendrier entree={{ ...li, compte: "Compte à choisir", compteFamille: "a-choisir", compteInitiales: "", compteNomComplet: "Compte à choisir" }} />);
    expect(html).toContain('data-compte-famille="a-choisir"');
    expect(html).toContain("Compte à choisir");
    expect(html).toContain("border-dashed");
  });
  it("sans compte (Instagram) : rien n'est ajouté", () => {
    expect(renderToStaticMarkup(<CarteEntreeCalendrier entree={entree} />)).not.toContain("data-compte");
  });
});
