/** Compte rendu du montage, à l'écran (fiche X-20). Sans DOM : le composant est rendu en texte, ou son arbre est lu. */
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CompteRendu } from "@/components/facecam/CompteRendu";
import type { CompteRendu as Donnees } from "@/domaine/compte-rendu-montage";
import { trouver } from "../aides/crochets-factices";
import { controlerEcran, ECRANS_SUIVIS } from "./garde-contrat-ecran";

const aller = vi.fn();
vi.mock("@/components/videos/tempsLecture", () => ({ allerAuTemps: (t: number) => aller(t) }));

const donnees = (plus: Partial<Donnees> = {}): Donnees => ({
  coupe: { nombre: 3, gagneSec: 37, avantSec: 131, apresSec: 94, details: ["3 silences"], aVerifier: 2 },
  ajoute: [{ sorte: "carte", libelle: "2 cartes", instantsSec: [5, 72] }],
  pasPuFaire: [{ quoi: "Un effet", pourquoi: "L'essai n'a pas abouti.", instantSec: 12, reessayer: "pas-fx" }],
  inconnu: [],
  aSurveiller: [],
  cout: "Cette vidéo a coûté environ 8 centimes.",
  phrase: "3 passages coupés (37 s gagnées), 2 éléments ajoutés, 1 non fait.",
  ...plus,
});
const html = (d: Donnees) => renderToStaticMarkup(<CompteRendu compte={d} reessayer={() => {}} />);
const boutons = (n: ReactNode) => trouver(n, (e) => e.type === "button");

describe("CompteRendu", () => {
  it("replié en une phrase ; « Pas pu faire » et le coût restent visibles", () => {
    const h = html(donnees());
    const replie = h.slice(h.indexOf("<details"), h.indexOf("</details>"));
    expect(h).toContain("3 passages coupés (37 s gagnées)");
    expect(replie).toContain("2 cartes");
    expect(replie).not.toContain("L&#x27;essai n&#x27;a pas abouti.");
    expect(h).toContain("Pas pu faire");
    expect(replie).not.toContain("8 centimes");
    expect(h.split("8 centimes")).toHaveLength(2);
    expect(html(donnees({ cout: null, pasPuFaire: [] }))).not.toMatch(/Pas pu faire|centimes/);
  });

  it("un instant touché y mène ; « Réessayer » relance l'effet de sa ligne", () => {
    const reessayer = vi.fn();
    const rendu = CompteRendu({ compte: donnees(), reessayer });
    const tous = boutons(rendu);
    (tous.find((b) => b.props["aria-label"] === "Aller à 1:12")!.props.onClick as () => void)();
    expect(aller).toHaveBeenCalledWith(72);
    (tous.find((b) => b.props.children === "Réessayer")!.props.onClick as () => void)();
    expect(reessayer).toHaveBeenCalledWith("pas-fx");
  });

  it("« 2 passages à écouter » mène à la liste quand elle existe", () => {
    const ecouter = vi.fn();
    const bouton = boutons(CompteRendu({ compte: donnees(), reessayer: () => {}, surEcouter: ecouter })).find((b) => b.props.children === "2 passages à écouter")!;
    (bouton.props.onClick as () => void)();
    expect(ecouter).toHaveBeenCalled();
    expect(html(donnees())).toContain("2 passages à écouter");
  });

  it("version ancienne : « non mesuré », aucun « 0 »", () => {
    const h = html(donnees({ coupe: null, ajoute: [], pasPuFaire: [], cout: null, inconnu: ["Effets : non mesuré pour cette version."], phrase: "Compte rendu en partie." }));
    const texte = h.replace(/<[^>]*>/g, " ");
    expect(texte).toContain("non mesuré pour cette version");
    expect(texte).not.toMatch(/\b0\b/);
  });

  it("« À surveiller » : replié, après « Pas pu faire » ; un instant y mène ; rien sans écart", () => {
    const d = donnees({ aSurveiller: [{ quoi: "Rien ne change à l'image de 0:20 à 0:32.", instantSec: 20 }] });
    const h = html(d);
    expect(h.indexOf("À surveiller")).toBeGreaterThan(h.indexOf("Pas pu faire"));
    expect(h).toMatch(/<details[^>]*><summary[^>]*>À surveiller/);
    expect(h).toContain("La vidéo est bonne à sortir quand même.");
    expect(h.slice(h.indexOf("À surveiller"))).not.toMatch(/rouge|ambre/);
    const bouton = boutons(CompteRendu({ compte: d, reessayer: () => {} })).find((b) => b.props["aria-label"] === "Aller à 0:20")!;
    (bouton.props.onClick as () => void)();
    expect(aller).toHaveBeenCalledWith(20);
    expect(html(donnees())).not.toMatch(/À surveiller|sortir quand même/);
  });

  it("tient le contrat d'écran et ne calcule aucun montant", () => {
    const fichier = "src/components/facecam/CompteRendu.tsx";
    expect(ECRANS_SUIVIS).toContain(fichier);
    const source = readFileSync(fichier, "utf8");
    expect(controlerEcran(source, fichier)).toEqual([]);
    expect(source).not.toMatch(/phraseCout\(|centimes|€/);
  });
});
