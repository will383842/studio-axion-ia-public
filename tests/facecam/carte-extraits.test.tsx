/** X-38 : la carte « En tirer des extraits ». Aucune action : l'écran qui la pose décide. */
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CarteExtraits, libelleCreer, type ProprietesCarteExtraits } from "@/components/facecam/parcours/CarteExtraits";

const e = { id: "ext-10-39", premierMot: 10, dernierMot: 39, debutPriseSec: 70, finPriseSec: 105, debutMonteeSec: 60, dureeMonteeSec: 35, debut: "Première phrase inventée.", fin: "Dernière phrase inventée.", raison: "Un conseil complet." };
const rien = () => {};
const rendre = (plus: Partial<ProprietesCarteExtraits> = {}) => renderToStaticMarkup(<CarteExtraits vue={{ etat: "prets", propositions: [e] }} onChercher={rien} onCreer={rien} onEcouter={rien} {...plus} />);

describe("X-38 · la carte", () => {
  it("durée, première et dernière phrase, raison, « Écouter », aucune case cochée", () => {
    const html = rendre();
    for (const t of ["0:35", e.debut, e.fin, e.raison, "Écouter", "Chaque extrait est une vidéo de plus à fabriquer. Votre vidéo ne change pas."]) expect(html).toContain(t);
    expect(html.match(/type="checkbox"/g)).toHaveLength(1);
    expect(html).not.toContain("checked");
    for (const b of html.match(/<button[^>]*>/g)!) expect(b).toContain("min-h-11");
  });

  it("le bouton compte", () => {
    expect([libelleCreer(0), libelleCreer(1), libelleCreer(2)]).toEqual(["Cochez les extraits voulus", "Créer 1 vidéo", "Créer 2 vidéos"]);
    expect(rendre()).toMatch(/<button[^>]*disabled[^>]*>Cochez les extraits voulus/);
  });

  it("déjà créé : un lien vers la vidéo, plus de case", () => {
    const html = rendre({ vue: { etat: "prets", propositions: [{ ...e, videoId: "v-fille" }] } });
    expect(html).toContain('href="/face-camera/v-fille"');
    expect(html).not.toContain("checkbox");
    expect(html).not.toContain("Créer");
  });

  it("prise courte : rien", () => {
    expect(rendre({ vue: { etat: "prise-courte", propositions: [] } })).toBe("");
  });

  it.each([
    [{ vue: { etat: "aucun", propositions: [] } }, "En tirer des extraits"],
    [{ enRecherche: true }, "Recherche en cours"],
    [{ vue: { etat: "rien-de-clair", propositions: [] } }, "Aucun passage ne se comprend assez bien tout seul."],
    [{ vue: { etat: "perimes", propositions: [e] } }, "Chercher à nouveau"],
    [{ vue: { etat: "rien-de-clair", propositions: [] } }, "Chercher à nouveau"],
    [{ erreur: "Je n'ai pas pu chercher." }, "Réessayer"],
  ] as const)("état %#", (plus, texte) => {
    expect(rendre(plus as unknown as Partial<ProprietesCarteExtraits>)).toContain(texte);
  });

  it("n'importe aucune action", () => {
    expect(readFileSync("src/components/facecam/parcours/CarteExtraits.tsx", "utf8")).not.toMatch(/actions-|from "@\/app/);
  });
});
