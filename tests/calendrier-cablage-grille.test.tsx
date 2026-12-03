/** Câblage du calendrier : défauts de la grille par rangées (#1998) corrigés, pastilles (#2000), cases « Manque ». Rendu serveur, aucun réseau. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GrilleSemaine, LIBELLE_AUTRES_PUBLICATIONS, rangeesOrphelines, type RangeeGrille } from "@/components/calendrier/GrilleSemaine";
import type { EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";
import { pastillesCommentaire } from "@/domaine/calendrier/pastilles";

const AUJ = "2026-11-11"; // mercredi ; semaine du 9 au 15
const carte = (cle: string, jour: string, o: Partial<EntreeCarte> = {}): EntreeCarte => ({ cle, jour, reseau: "linkedin", type: "video", etat: "programme", heure: "09:00", titre: cle, ...o });
const rangeeA: RangeeGrille = { id: "li-a", reseau: "linkedin", libelle: "Principal", accepte: (e) => e.cle.startsWith("a") };
const rangeeB: RangeeGrille = { id: "li-b", reseau: "linkedin", libelle: "Second", accepte: (e) => e.cle.startsWith("b") };
const rendre = (p: Partial<Parameters<typeof GrilleSemaine>[0]> = {}) => renderToStaticMarkup(<GrilleSemaine semaineDu={AUJ} aujourdhui={AUJ} entrees={[]} {...p} />);
const compter = (h: string, motif: string) => h.split(motif).length - 1;

describe("entrée jamais cachée quand aucune rangée du réseau ne l'accepte", () => {
  it("la publication apparaît dans une rangée « Autres publications »", () => {
    const h = rendre({ rangees: [rangeeA, rangeeB], entrees: [carte("z1", "2026-11-11")] });
    expect(h).toContain('data-carte="z1"');
    expect(h).toContain('data-rangee="autres-linkedin"');
    expect(h).toContain(LIBELLE_AUTRES_PUBLICATIONS);
  });

  it("une publication d'un réseau sans aucune rangée apparaît aussi", () => {
    const h = rendre({ rangees: [rangeeA], entrees: [carte("t1", "2026-11-11", { reseau: "tiktok" })] });
    expect(h).toContain('data-carte="t1"');
    expect(h).toContain('data-rangee="autres-tiktok"');
  });

  it("aucune rangée de secours quand tout est accepté, ou quand l'orpheline est hors de la semaine", () => {
    expect(rendre({ rangees: [rangeeA], entrees: [carte("a1", "2026-11-11")] })).not.toContain("autres-");
    expect(rendre({ rangees: [rangeeA], entrees: [carte("z1", "2026-12-25")] })).not.toContain("autres-");
  });

  it("la rangée de secours n'accepte que ce que les autres refusent", () => {
    const [r] = rangeesOrphelines([rangeeA], [carte("a1", "2026-11-11"), carte("z1", "2026-11-11")], ["2026-11-11"]);
    expect(r.accepte(carte("z1", "2026-11-11"))).toBe(true);
    expect(r.accepte(carte("a1", "2026-11-11"))).toBe(false);
  });
});

describe("« + » : un seul par réseau et par jour", () => {
  it("avec deux rangées du même réseau, seule la première porte le « + »", () => {
    const h = rendre({ rangees: [rangeeA, rangeeB], onAjouter: () => undefined });
    const seul = rendre({ onAjouter: () => undefined, reseaux: ["linkedin"] });
    expect(compter(h, "Ajouter sur LinkedIn")).toBe(compter(seul, "Ajouter sur LinkedIn"));
    expect(compter(h, "Ajouter sur LinkedIn")).toBeGreaterThan(0);
    const partieB = h.slice(h.indexOf('data-rangee="li-b"'));
    expect(partieB).not.toContain("Ajouter sur LinkedIn");
  });

  it("sans rangées : un « + » par réseau et par jour, comme avant", () => {
    const h = rendre({ onAjouter: () => undefined, reseaux: ["linkedin", "instagram"] });
    expect(compter(h, "Ajouter sur LinkedIn")).toBe(compter(h, "Ajouter sur Instagram"));
    expect(compter(h, "Ajouter sur LinkedIn")).toBeGreaterThan(0);
  });
});

describe("« Manque » : cible non atteinte", () => {
  const rangee: RangeeGrille = { id: "p", reseau: "pinterest", libelle: "Épingles", accepte: () => true, cible: 14, joursAttendus: [1, 2, 3, 4, 5, 6, 7] };
  const epingle = (cle: string, o: Partial<EntreeCarte> = {}) => carte(cle, "2026-11-11", { reseau: "pinterest", ...o });

  it("une case attendue vide est un marqueur discret : pointillés, sans texte, avec aria-label", () => {
    const h = rendre({ rangees: [rangee] });
    const b = h.match(/<span\b[^>]*data-manque="p\|2026-11-11"[^>]*>/)?.[0] ?? "";
    expect(b).toContain('aria-label="Publication attendue, non programmée"');
    expect(b).toContain('title="Publication attendue, non programmée"');
    expect(b).toMatch(/class="[^"]*\bborder-dashed\b/);
    expect(h).not.toMatch(/data-manque="p\|2026-11-11"[^>]*>[^<]*(?:<svg|Manque)/);
  });

  it("une case entamée montre son compteur 1/2 sans « Manque » ; vide, elle est en orange", () => {
    const une = rendre({ rangees: [rangee], entrees: [epingle("x1")] });
    expect(une).not.toContain('data-manque="p|2026-11-11"');
    expect(une).toContain('data-compteur-case="p|2026-11-11"');
    expect(une).toMatch(/data-compteur-case="p\|2026-11-11"[^>]*>1\/2/);
  });

  it("une idée ne remplit pas la case", () => {
    expect(rendre({ rangees: [rangee], entrees: [epingle("i1", { etat: "idee" })] })).toContain('data-manque="p|2026-11-11"');
  });
});

describe("pastilles de premier commentaire sur les cartes de la grille", () => {
  it("la carte porte les pastilles et les redit dans son libellé", () => {
    const e = carte("a1", "2026-11-11", { reseau: "instagram" });
    const pastilles = new Map([[e.cle, pastillesCommentaire({ reseau: "instagram", texteCommentaire: false })]]);
    const h = rendre({ entrees: [e], pastilles });
    expect(h).toContain('data-pastille-commentaire="non"');
    expect(h).toMatch(/aria-label="[^"]*1er commentaire : non/);
  });

  it("1er commentaire inconnu : la carte n'affiche aucune pastille « à vérifier » ni « non »", () => {
    const e = carte("a1", "2026-11-11", { reseau: "facebook" });
    const h = rendre({ entrees: [e], pastilles: new Map([[e.cle, pastillesCommentaire({ reseau: "facebook" })]]) });
    expect(h).not.toContain("data-pastille-commentaire");
    expect(h).not.toContain("1er commentaire : à vérifier");
    expect(h).not.toContain("1er commentaire : non");
  });

  it("pastille de mot à commenter en alerte quand le guide manque", () => {
    const e = carte("a1", "2026-11-11", { reseau: "instagram" });
    const p = pastillesCommentaire({ reseau: "instagram", texteCommentaire: true, mot: "AUDIT", guide: "manquant" });
    const h = rendre({ entrees: [e], pastilles: new Map([[e.cle, p]]) });
    expect(h).toContain('data-pastille-mot="manquant"');
    // La classe doit être SUR la pastille (pas ailleurs : case du jour, bouton « + »).
    expect(h).toMatch(/data-pastille-mot="manquant"[^>]*class="[^"]*\bborder-orange\b[^"]*"/);
    expect(h).toContain("guide MANQUANT");
  });

  it("sans table de pastilles : aucune pastille (rendu d'avant)", () => {
    expect(rendre({ entrees: [carte("a1", "2026-11-11")] })).not.toContain("data-pastille-commentaire");
  });
});
