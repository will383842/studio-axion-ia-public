/** Compte rendu du montage (fiche X-20) : ce que la version livrée retient, puis le calcul. Tout simulé. */
import { describe, expect, it, vi } from "vitest";
import { compteRenduMontage, LIGNES_COMPTE_RENDU, type ElementLivre, type EntreeCompteRendu, type LigneCompteRendu } from "@/domaine/compte-rendu-montage";
import { vueBilan } from "@/domaine/bilan-facecam";
import { fenetresFacecam } from "@/briques/archive-extraits/fenetres";
import { resultatChaine } from "@/moteurs/montage-facecam/etapes-chaine";
import type { EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { commandeEssai, passerCommande, scenarioComplet, scenarioNu } from "./facecam/aide-chaine";

const carte = (id: string, debutSec: number) => ({ id, debutSec, finSec: debutSec + 2, disposition: "plein-ecran" as const, modele: "chiffre" as const, textes: ["30 %"], description: "un chiffre dit" });
const demande = (cle: string) => ({ idRendu: "r", operation: "composition", sortie: { cle, urlDepot: "" }, parametres: {} });

/** Une version finie, fabriquée à la main : deux cartes demandées (une ratée, une posée), une jamais soumise. */
function etatEssai(plus: Partial<EtatChaine> = {}): EtatChaine {
  return {
    version: "chaine-facecam-1",
    travaux: { cadrage: { statut: "termine", essais: 0, resultat: { fichierCle: "f/montage.mov", dureeSec: 40 } } },
    sauts: [{ brique: "Une carte", message: "Une animation n'a pas pu être rendue : la vidéo est livrée sans elle." }],
    monteur: { statut: "fait", cartes: [carte("pas-ok", 5), carte("pas-rate", 12), carte("pas-jamais", 20)] },
    habillage: {
      cartes: [
        { id: "pas-ok", demande: demande("c/ok.mp4"), statut: "faite", essais: 0 },
        { id: "pas-rate", demande: demande("c/rate.mp4"), statut: "echec", essais: 1 },
      ],
      base: { segments: [], bruitages: [{ elementId: "bruit-impact-1", declencheur: "impact", debutSec: 7, dureeSec: 0.2, gainDb: -20, planId: "br-1" }] },
      sortie: { fichierCle: "f/final.mp4", vignetteCle: "f/v.jpg", alertes: [] },
    },
    ...plus,
  } as unknown as EtatChaine;
}

const projetDe = (etat: EtatChaine, commande = commandeEssai()) => resultatChaine(commande, etat, false).projetMontage as Record<string, unknown> & { elements: ElementLivre[] };

const entree = (projet: Record<string, unknown> | undefined, plus: Partial<EntreeCompteRendu> = {}): EntreeCompteRendu => ({ entrees: {}, projet, effetsRates: [], phraseCout: null, ...plus });

const COUPES = [
  { id: "c1", type: "silence", debutSec: 2, finSec: 4 },
  { id: "c2", type: "reprise", debutSec: 10, finSec: 15 },
];
const projetCoupes = (retablies: string[] = [], doutes: unknown[] = []) => ({
  entrees: { facecam: { coupes: { auto: COUPES, retablies, doutes }, passages: [], consignes: [], image: {} } },
  reprise: { coupes: { dureeSourceSec: 60 } },
  elements: [],
});

describe("ce que la version livrée retient", () => {
  it("une carte ratée est nommée avec son instant ; elle n'est pas dite ajoutée", () => {
    const projet = projetDe(etatEssai());
    expect(projet.elements).toContainEqual({ sorte: "carte", id: "pas-rate", debutSec: 12, finSec: 14, etat: "rate" });
    expect(projet.elements).toContainEqual({ sorte: "carte", id: "pas-jamais", debutSec: 20, finSec: 22, etat: "rate" });
    expect(projet.elements).toContainEqual({ sorte: "carte", id: "pas-ok", debutSec: 5, finSec: 7, etat: "pose" });
    const cr = compteRenduMontage(entree(projet));
    expect(cr.ajoute.find((a) => a.sorte === "carte")).toEqual({ sorte: "carte", libelle: "1 carte", instantsSec: [5] });
    expect(cr.pasPuFaire.map((p) => p.instantSec)).toEqual([12, 20]);
    // La panne de la chaîne (« Une carte ») n'est pas redite en plus des cartes nommées.
    expect(cr.pasPuFaire).toHaveLength(2);
  });

  it("habillage abandonné : tout ce qui était demandé est dit non fait", () => {
    const etat = etatEssai();
    etat.habillage!.abandonne = true;
    delete etat.habillage!.sortie;
    const projet = projetDe(etat);
    expect(projet.elements.every((e) => e.etat === "rate")).toBe(true);
  });

  it("bruitages envoyés au mixage, effets et scènes retirées", () => {
    const etat = etatEssai({
      planScenes: { entree: "x", remarques: [], plan: { scenes: [{ id: "s1", debutMs: 3000, finMs: 5000 }] } } as never,
      planScenesRetirees: [{ id: "s1", raison: "visage" }],
    });
    etat.habillage!.effets = [
      { id: "fx-ok", statut: "faite", debutSec: 25, finSec: 27, demande: demande("c/fx.mp4"), essais: 0, lectures: {} } as never,
      { id: "fx-rate", statut: "echec", debutSec: 30, finSec: 32, demande: demande("c/fx2.mp4"), essais: 1, lectures: {} } as never,
    ];
    const projet = projetDe(etat, commandeEssai({ facecamMonteur: { son: { bruitages: [{ id: "br-1", nom: "impact", monteeSec: 7, famille: "impact" }, { id: "br-2", nom: "trop tard", monteeSec: 39.99, famille: "impact" }] } } }));
    expect(projet.elements.filter((e) => e.sorte === "bruitage").map((e) => [e.id, e.etat])).toEqual([["br-1", "pose"], ["br-2", "rate"]]);
    expect(projet.elements.filter((e) => e.sorte === "effet").map((e) => [e.id, e.etat])).toEqual([["fx-ok", "pose"], ["fx-rate", "rate"]]);
    expect(projet.elements).toContainEqual({ sorte: "animation", id: "s1", debutSec: 3, finSec: 5, etat: "rate" });
  });

  it("X-42 : les scènes posées du plan de scènes sont retenues, et interdites aux extraits", () => {
    const etat = etatEssai({ planScenesRetirees: [{ id: "s2", raison: "visage" }] });
    const scene = (id: string, debutMs: number) => ({ id, debutMs, finMs: debutMs + 2000 });
    etat.habillage!.base.supplements = { planScenes: { scenes: [scene("s1", 25000)] } } as never;
    etat.planScenes = { entree: "x", remarques: [], plan: { scenes: [scene("s1", 25000), scene("s2", 30000)] } } as never;
    const projet = projetDe(etat);
    expect(projet.elements.filter((e) => e.sorte === "animation")).toEqual([
      { sorte: "animation", id: "s1", debutSec: 25, finSec: 27, etat: "pose" },
      { sorte: "animation", id: "s2", debutSec: 30, finSec: 32, etat: "rate" },
    ]);
    expect(fenetresFacecam(projet).interdits).toContainEqual({ debutSec: 24.7, finSec: 27.3, raison: "animation" });
    etat.habillage!.abandonne = true;
    expect(projetDe(etat).elements).toContainEqual({ sorte: "animation", id: "s1", debutSec: 25, finSec: 27, etat: "rate" });
  });

  it("un effet réaliste non confirmé n'est ni ajouté ni dit raté", () => {
    const etat = etatEssai({ effetsRealistes: { resultats: [{ id: "x", statut: "non-lance", raison: "non-confirme" }] } as never });
    expect(projetDe(etat).elements.filter((e) => e.sorte === "effet")).toEqual([]);
  });

  it("objet livré : aucun texte, aucun mot, aucune description ; 200 éléments au plus", () => {
    const etat = etatEssai({ monteur: { statut: "fait", cartes: Array.from({ length: 250 }, (_, i) => carte(`p${i}`, i)) } });
    const projet = projetDe(etat);
    expect(projet.elements).toHaveLength(200);
    for (const e of projet.elements) expect(Object.keys(e).sort()).toEqual(["debutSec", "etat", "finSec", "id", "sorte"]);
    expect(JSON.stringify(projet.elements)).not.toContain("un chiffre dit");
  });
});

describe("le calcul", () => {
  it("un passage remis et un doute ne sont pas comptés coupés", () => {
    const cr = compteRenduMontage(entree(projetCoupes(["c1"], [{ id: "d1", type: "silence", debutSec: 30, finSec: 31 }])));
    expect(cr.coupe).toMatchObject({ nombre: 1, gagneSec: 5, avantSec: 60, apresSec: 55, aVerifier: 1 });
    expect(cr.phrase).toBe("1 passage coupé (5 s gagnées), aucun élément ajouté.");
  });

  it("avant moins après égale gagné, à 0,1 s, sur neuf prises", () => {
    for (let i = 1; i <= 9; i++) {
      const projet = {
        entrees: { facecam: { coupes: { auto: [{ id: "a", type: "silence", debutSec: 1.03 * i, finSec: 1.03 * i + 0.37 * i }], retablies: [] } } },
        reprise: { coupes: { dureeSourceSec: 40.06 + i * 3.17 } },
      };
      const c = compteRenduMontage(entree(projet)).coupe!;
      expect(Math.abs(c.avantSec - c.apresSec - c.gagneSec)).toBeLessThanOrEqual(0.1);
    }
  });

  it("le compte suit les entrées finales de la version, pas celles de la commande", () => {
    const cr = compteRenduMontage(entree(projetCoupes(), { entrees: { facecam: { coupes: { auto: [], retablies: [] } } } }));
    expect(cr.coupe!.nombre).toBe(2);
  });

  it("version ancienne : ce qui n'est pas mesuré est dit inconnu, jamais « 0 »", () => {
    const projet = { ...projetCoupes(), elements: undefined, cartesAuto: [{ id: "auto-1", debutSec: 8, finSec: 10, etat: "posee" }, { id: "auto-2", debutSec: 30, finSec: 32, etat: "retiree" }] };
    const cr = compteRenduMontage(entree(projet));
    expect(cr.ajoute).toEqual([{ sorte: "carte", libelle: "1 carte", instantsSec: [8] }]);
    expect(cr.inconnu.join(" ")).toMatch(/non mesuré pour cette version/i);
    expect(JSON.stringify([cr.ajoute.map((a) => a.libelle), cr.pasPuFaire, cr.inconnu, cr.phrase])).not.toMatch(/(^|[^\d,])0 /);
  });

  it("une ancienne version garde ses pannes", () => {
    const cr = compteRenduMontage(entree({ sauts: [{ brique: "Le cadrage du visage", message: "Le cadre est resté centré." }] }));
    expect(cr.pasPuFaire).toEqual([{ quoi: "Le cadrage du visage", pourquoi: "Le cadre est resté centré." }]);
    expect(cr.coupe).toBeNull();
  });

  it("un code sans phrase devient une phrase, et le code part au journal", () => {
    const journal = vi.spyOn(console, "warn").mockImplementation(() => {});
    const cr = compteRenduMontage(entree({ elements: [], sauts: [{ brique: "Le décor", message: "ERR_DECOR_42" }] }));
    expect(cr.pasPuFaire[0].pourquoi).toBe("Cet élément n'a pas pu être fabriqué.");
    expect(journal).toHaveBeenCalledWith(expect.any(String), "ERR_DECOR_42");
    journal.mockRestore();
  });

  it("la même phrase n'est dite qu'une fois", () => {
    const s = { brique: "Le décor", message: "Le décor est resté tel quel." };
    expect(compteRenduMontage(entree({ elements: [], sauts: [s, s] })).pasPuFaire).toHaveLength(1);
  });

  it("un effet réaliste raté se réessaie depuis sa ligne", () => {
    const projet = { elements: [{ sorte: "effet", id: "pas-fx", debutSec: 4, etat: "rate" }], entrees: { facecam: { passages: [{ id: "pas-fx", type: "effet", debutSec: 4, finSec: 8 }] } } };
    const cr = compteRenduMontage(entree(projet, { effetsRates: ["pas-fx", "pas-disparu"] }));
    expect(cr.pasPuFaire).toEqual([expect.objectContaining({ instantSec: 4, reessayer: "pas-fx" })]);
  });

  it("un effet réaliste raté n'est dit qu'une fois : le saut de la chaîne n'est pas redit", () => {
    const projet = {
      elements: [{ sorte: "effet", id: "pas-fx", debutSec: 4, etat: "rate" }],
      sauts: [{ brique: "Un effet réaliste", message: "Effet non réussi : la vidéo est livrée sans lui." }],
      entrees: { facecam: { passages: [{ id: "pas-fx", type: "effet", debutSec: 4, finSec: 8 }] } },
    };
    expect(compteRenduMontage(entree(projet, { effetsRates: ["pas-fx"] })).pasPuFaire).toEqual([{ quoi: "Un effet", pourquoi: "Cet effet n'a pas abouti.", instantSec: 4, reessayer: "pas-fx" }]);
  });

  it("version sans liste d'éléments : l'effet réaliste raté n'est dit qu'une fois", () => {
    const projet = {
      sauts: [{ brique: "Un effet réaliste", message: "Effet non réussi : la vidéo est livrée sans lui." }],
      entrees: { facecam: { passages: [{ id: "pas-fx", type: "effet", debutSec: 4, finSec: 8 }] } },
    };
    expect(compteRenduMontage(entree(projet, { effetsRates: ["pas-fx"] })).pasPuFaire).toEqual([{ quoi: "Un effet", pourquoi: "Cet effet n'a pas abouti.", instantSec: 4, reessayer: "pas-fx" }]);
  });

  it("version sans liste d'éléments : un effet raté puis effacé ne fait pas taire la panne d'un autre", () => {
    const projet = {
      sauts: [{ brique: "Un effet réaliste", message: "Effet non réussi : la vidéo est livrée sans lui." }],
      entrees: { facecam: { passages: [{ id: "pas-autre", type: "effet", debutSec: 9, finSec: 11 }] } },
    };
    expect(compteRenduMontage(entree(projet, { effetsRates: ["pas-efface"] })).pasPuFaire).toEqual([{ quoi: "Un effet réaliste", pourquoi: "Effet non réussi : la vidéo est livrée sans lui." }]);
  });

  it("une ligne en panne n'empêche pas les autres", () => {
    const lignes = LIGNES_COMPTE_RENDU as LigneCompteRendu[];
    lignes.unshift(() => {
      throw new Error("panne");
    });
    const journal = vi.spyOn(console, "warn").mockImplementation(() => {});
    const cr = compteRenduMontage(entree({ elements: [{ sorte: "bruitage", id: "b", debutSec: 1, etat: "pose" }] }));
    expect(cr.ajoute).toEqual([{ sorte: "bruitage", libelle: "1 bruitage", instantsSec: [1] }]);
    expect(cr.inconnu).toContain("Une partie du compte rendu n'a pas pu être lue.");
    lignes.shift();
    journal.mockRestore();
  });

  it("libellés au bon nombre et instants croissants ; le coût est repris tel quel", () => {
    const el = (id: string, debutSec: number) => ({ sorte: "carte", id, debutSec, etat: "pose" });
    const cr = compteRenduMontage(entree({ elements: [el("b", 9), el("a", 2)] }, { phraseCout: "Coût non connu." }));
    expect(cr.ajoute).toEqual([{ sorte: "carte", libelle: "2 cartes", instantsSec: [2, 9] }]);
    expect(cr.cout).toBe("Coût non connu.");
    expect(cr.phrase).toBe("2 éléments ajoutés.");
  });
});

describe("le bilan et le compte rendu ne disent pas deux fois la même panne", () => {
  const projet = { controleFin: { lignes: [] }, sauts: [{ brique: "Le décor", message: "Resté tel quel." }] };
  const alertes = [{ code: "export" as const, gravite: "attention" as const, message: "1 élément non fait — Le décor : Resté tel quel." }];
  it("sans option : bilan identique ; `sansManques` : la ligne et son alerte partent", () => {
    expect(vueBilan(projet, alertes)!.lignes).toHaveLength(1);
    expect(vueBilan(projet, alertes, { sansManques: true })!.lignes).toEqual([]);
  });
});

/** Trois montages passés par la chaîne d'essai : chaque ligne est comparée à un comptage fait sur l'état. */
describe("montages simulés par la chaîne", () => {
  const attendu = (etat: EtatChaine) => ({
    cartes: (etat.habillage?.cartes ?? []).filter((c) => c.statut === "faite" && !(etat.habillage?.effets ?? []).some((x) => x.attendCarte === c.id)).length,
    bruitages: etat.habillage?.base.bruitages?.length ?? 0,
  });
  const panne: typeof scenarioComplet = () => {
    const m = scenarioComplet();
    const rendu = m.deps.habillage!.rendu();
    const ratees = new Set<string>();
    m.deps.habillage = { ...m.deps.habillage!, rendu: () => ({ soumettre: async (d) => (d.sortie.cle.endsWith("pas-carte.mp4") && ratees.add(d.idRendu), rendu.soumettre(d)), etat: async (id) => (ratees.has(id) ? { statut: "echec", erreur: { code: "inconnu", reessayable: false, message: "Panne simulée." } } : rendu.etat(id)) }) };
    return m;
  };

  it.each([["nu", scenarioNu], ["complet", scenarioComplet], ["une carte en panne", panne]] as const)("montage %s", async (_nom, scenario) => {
    const { etat } = await passerCommande(scenario);
    expect(etat.fini).toBe(true);
    const projet = resultatChaine(scenario().commande, etat, false).projetMontage as Record<string, unknown> & { elements: ElementLivre[] };
    const cr = compteRenduMontage(entree(projet));
    const dits = (sorte: string) => cr.ajoute.find((a) => a.sorte === sorte)?.instantsSec.length ?? 0;
    expect(dits("carte")).toBe(attendu(etat).cartes);
    expect(dits("bruitage")).toBe(attendu(etat).bruitages);
    expect(cr.coupe?.nombre ?? 0).toBe(etat.coupes!.liste.length);
    if (_nom === "une carte en panne") expect(cr.pasPuFaire.filter((p) => p.quoi === "Une carte")).toEqual([expect.objectContaining({ instantSec: 9 })]);
    console.log(`MONTAGE ${_nom} : coupés ${cr.coupe?.nombre} ; ${cr.ajoute.map((a) => a.libelle).join(", ") || "rien d'ajouté"} ; non fait ${cr.pasPuFaire.length}`);
  });
});

describe("X-35 · à surveiller", () => {
  const plans = [{ debutSec: 0, finSec: 32, cadre: { x: 0 } }];
  const projet = {
    plans,
    coupes: { gardes: [{ debutSec: 0, finSec: 20 }, { debutSec: 25, finSec: 37 }] },
    elements: [{ sorte: "carte", id: "a", debutSec: 12, finSec: 20, etat: "pose" }, { sorte: "carte", id: "b", debutSec: 32 - 0.8, finSec: 32, etat: "pose" }],
  };
  const rythme = { niveau: "equilibre" as const, densite: null, unSeulPlan: false };

  it("les phrases et leurs instants", () => {
    const cr = compteRenduMontage(entree(projet, { rythme }));
    expect(cr.aSurveiller).toEqual([
      { quoi: "Rien ne change à l'image de 0:00 à 0:12.", instantSec: 0 },
      { quoi: "Rien ne change à l'image de 0:20 à 0:31.", instantSec: 20 },
      { quoi: "Une carte ne reste que 0,8 s : difficile à lire.", instantSec: 31.2 },
    ]);
  });

  it("version d'avant : « non mesuré », aucune autre phrase, le résumé ne bouge pas", () => {
    const vieux = { elements: [] };
    const avec = compteRenduMontage(entree(vieux, { rythme }));
    const sans = compteRenduMontage(entree(vieux));
    expect(avec.inconnu).toEqual([...sans.inconnu, "Rythme : non mesuré pour cette version."]);
    expect([avec.aSurveiller, avec.phrase]).toEqual([[], sans.phrase]);
  });

  it("un écart ne bloque rien : le reste du compte rendu est identique ; éteint : rien de plus", () => {
    const { aSurveiller: a, ...avec } = compteRenduMontage(entree(projet, { rythme }));
    const { aSurveiller: b, ...sans } = compteRenduMontage(entree(projet));
    expect(a.length).toBeGreaterThan(0);
    expect(b).toEqual([]);
    expect(avec).toEqual(sans);
  });
});

describe("X-25b · la source d'une image d'Internet", () => {
  const passages = [{ id: "p1", debutSec: 3, finSec: 7, expliquer: { sorte: "ecran-en-grand", captureId: "internet-x", largeur: 16, hauteur: 9, cote: "droite" } }];
  const images = [{ id: "internet-x", source: "pexels", auteur: "Auteur inventé" }, { id: "internet-y", source: "pixabay" }];
  const avec = (etat: "pose" | "rate" | null) => compteRenduMontage(entree({ elements: etat ? [{ sorte: "carte", id: "p1", debutSec: 3, etat }] : [] }, { entrees: { facecam: { passages } }, images }));

  it("une ligne par image montrée ; acceptée mais pas montrée : aucune", () => {
    expect(avec("pose").notes).toEqual(["Image d'Internet : Pexels, par Auteur inventé."]);
    expect(avec("rate").notes).toBeUndefined();
    expect(avec(null).notes).toBeUndefined();
  });
});

describe("la relecture et ce que la personne avait demandé", () => {
  const notes = (relecture: Record<string, unknown>) => compteRenduMontage(entree({ relecture })).notes!.join(" ");
  it("un élément demandé puis retiré est dit à part ; aucun : la phrase d'avant", () => {
    expect(notes({ passes: 1, relues: 3, corriges: 0, retires: 2, demandeesRetirees: 1 })).toContain("2 éléments retirés, dont 1 que vous aviez demandé.");
    expect(notes({ passes: 1, relues: 3, corriges: 0, retires: 3, demandeesRetirees: 2 })).toContain("dont 2 que vous aviez demandés.");
    expect(notes({ passes: 1, relues: 3, corriges: 0, retires: 2 })).toContain("Relue avant vous : 2 éléments retirés.");
  });
});
