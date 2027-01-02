/** X-33 : la carte « Commencer plus fort ». Aucune action : l'écran qui la pose décide. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CarteOuverture, type ProprietesCarteOuverture } from "@/components/facecam/parcours/CarteOuverture";

// « Écouter » est cliqué sans navigateur : la carte est appelée comme une fonction.
vi.mock("react", async (original) => ({ ...(await original<object>()), useId: () => "essai" }));

const o = { id: "ouv-6-12", premierMot: 6, dernierMot: 12, debutPriseSec: 65, finPriseSec: 69, debutMonteeSec: 41, phrase: "Votre équipe perd deux heures.", titre: "Deux heures perdues" };
const rien = () => {};
const rendre = (plus: Partial<ProprietesCarteOuverture> = {}) =>
  renderToStaticMarkup(<CarteOuverture vue={{ etat: "pretes", propositions: [o], choisie: null }} onChercher={rien} onChoisir={rien} onEcouter={rien} {...plus} />);

describe("X-33 · la carte", () => {
  it("« Garder mon début » est premier et coché tant que rien n'est choisi", () => {
    const html = rendre();
    const radios = html.match(/<input[^>]*type="radio"[^>]*>/g)!;
    expect(radios).toHaveLength(2);
    expect(radios[0]).toContain("checked");
    expect(radios[1]).not.toContain("checked");
    expect(html.indexOf("Garder mon début")).toBeLessThan(html.indexOf(o.phrase));
  });
  it("montre la phrase entière, le titre et le moment d'où elle vient", () => {
    const html = rendre({ vue: { etat: "pretes", propositions: [o], choisie: o.id } });
    for (const t of [o.phrase, o.titre, "1:05", "Écouter"]) expect(html).toContain(t);
    expect(html.match(/<input[^>]*checked[^>]*>/g)).toHaveLength(1);
  });
  it.each([
    [{ vue: { etat: "aucune", propositions: [], choisie: null } }, "Chercher une phrase"],
    [{ enRecherche: true }, "Recherche en cours"],
    [{ vue: { etat: "rien-de-mieux", propositions: [], choisie: null } }, "Rien de plus fort que votre début"],
    [{ vue: { etat: "perimees", propositions: [o], choisie: o.id } }, "Chercher à nouveau"],
    [{ erreur: "Je n'ai pas pu chercher. Votre début est gardé." }, "Réessayer"],
  ] as const)("état %#", (plus, texte) => {
    expect(rendre(plus as Partial<ProprietesCarteOuverture>)).toContain(texte);
  });
  it("périmées : plus aucun choix à cocher", () => {
    expect(rendre({ vue: { etat: "perimees", propositions: [o], choisie: null } })).not.toContain("radio");
  });
});

describe("X-33 · « Écouter »", () => {
  it("donne au lecteur le temps de la vidéo montée, pas celui de la prise", () => {
    const vus: number[] = [];
    const arbre = CarteOuverture({ vue: { etat: "pretes", propositions: [o], choisie: null }, onChercher: rien, onChoisir: rien, onEcouter: (s) => vus.push(s) });
    const boutons: (() => void)[] = [];
    const visiter = (n: unknown): void => {
      if (Array.isArray(n)) return n.forEach(visiter);
      const p = (n as { props?: { children?: unknown; onClick?: () => void } } | null)?.props;
      if (!p) return;
      if (p.children === "Écouter" && p.onClick) boutons.push(p.onClick);
      visiter(p.children);
    };
    visiter(arbre);
    boutons[0]();
    expect(vus).toEqual([41]);
  });
});
