/** A-11c : recalculer les coupes d'une vidéo déjà montée (règles, accroche, retouche). Tout simulé, aucun réseau. */
import { describe, expect, it } from "vitest";
import { STYLE_NEUTRE, type StyleVerrouille } from "@/domaine/facecam-style";
import type { CoupeFacecam } from "@/domaine/facecam";
import type { CommandeFabrication, Travail } from "@/domaine/types";
import { creerMoteurMontageFacecam } from "@/moteurs/montage-facecam";
import { ACCROCHES, type ContexteAccroche } from "@/moteurs/montage-facecam/accroches";
import { avancerChaine, etatChaineInitial, type DependancesChaine, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { entreesFinales, etapesSelonChaine, resultatChaine } from "@/moteurs/montage-facecam/etapes-chaine";
import { appliquerRecalcul, entreesRejouees, preparerRecalcul, rejouerChoix, RECOUVREMENT_MIN, signatureComparable } from "@/moteurs/montage-facecam/recalcul-coupes";
import { etatPourRetouche, gardesDepuisCoupes, partiesARefaire, signatureMontage, type RepriseChaine } from "@/moteurs/montage-facecam/retouche";
import { coupesActives } from "@/moteurs/montage-facecam/monteur/temps";
import { commandeEssai, passerCommande, scenarioComplet, scenarioNu, TOURS_MAX } from "./aide-chaine";

const style = (rythme: StyleVerrouille["coupes"]["rythmeCoupes"], plus: Partial<StyleVerrouille["coupes"]> = {}): StyleVerrouille => ({ ...structuredClone(STYLE_NEUTRE), coupes: { ...STYLE_NEUTRE.coupes, rythmeCoupes: rythme, ...plus } });
const coupe = (id: string, debutSec: number, finSec: number, type: CoupeFacecam["type"] = "silence"): CoupeFacecam => ({ id, type, debutSec, finSec });
const allume = { recalculCoupes: true };

describe("A-11c · parties à refaire", () => {
  it("deux styles qui ne diffèrent que par les coupes : `coupes` seulement quand le réglage est allumé", () => {
    const a = signatureMontage({}, style("naturel"));
    const b = signatureMontage({}, style("serre"));
    expect([...partiesARefaire(a, b, allume)].sort()).toEqual(["assemblage", "coupes", "habillage"]);
    expect([...partiesARefaire(a, b)].sort()).toEqual(["assemblage", "habillage"]);
    expect(partiesARefaire(a, b, { recalculCoupes: false }).has("coupes")).toBe(false);
  });

  it("une retouche ordinaire (une carte) ne recalcule pas les coupes, réglage allumé", () => {
    const a = signatureMontage({}, style("serre"));
    const b = signatureMontage({ facecam: { passages: [{ id: "c", type: "carte", debutSec: 1, finSec: 4 }] } }, style("serre"));
    expect(partiesARefaire(a, b, allume).has("coupes")).toBe(false);
  });

  it("une ancienne vidéo sans style ne refait ni son image ni son son", () => {
    const avant = signatureMontage({});
    const apres = signatureMontage({}, style("serre"));
    expect([...partiesARefaire(signatureComparable(avant, apres), apres, allume)].sort()).toEqual(["assemblage", "coupes", "habillage"]);
  });

  it("signatureComparable ne change rien quand les deux ont (ou n'ont pas) de style", () => {
    const sans = signatureMontage({});
    const avec = signatureMontage({}, style("naturel"));
    expect(signatureComparable(avec, signatureMontage({}, style("serre")))).toBe(avec);
    expect(signatureComparable(sans, sans)).toBe(sans);
  });
});

describe("A-11c · rejouer les passages rétablis", () => {
  it("la moitié de la plus courte des deux suffit", () => expect(RECOUVREMENT_MIN).toBe(0.5));

  it("bornes décalées de 0,1 s, identifiant différent : toujours rétabli", () => {
    expect(rejouerChoix([coupe("a", 10, 11)], ["a"], [coupe("n", 10.1, 11.1)])).toEqual({ retablies: ["n"], nonRepris: [] });
  });

  it("plusieurs coupes neuves répondent à la règle : toutes rétablies", () => {
    expect(rejouerChoix([coupe("a", 10, 13)], ["a"], [coupe("n1", 10, 11), coupe("n2", 12, 13)]).retablies).toEqual(["n1", "n2"]);
  });

  it("aucune coupe neuve ne touche l'ancien passage : rien à faire", () => {
    expect(rejouerChoix([coupe("a", 10, 11)], ["a"], [coupe("n", 11, 12), coupe("m", 30, 31)])).toEqual({ retablies: [], nonRepris: [] });
  });

  it("coupe neuve d'un autre type par-dessus : non repris, dit", () => {
    expect(rejouerChoix([coupe("a", 10, 11)], ["a"], [coupe("n", 10, 11, "hesitation")])).toEqual({ retablies: [], nonRepris: [coupe("a", 10, 11)] });
  });

  it("deux anciennes coupes voisines fondues en une neuve : pas rétablie si elle couvre surtout l'autre", () => {
    const anciennes = [coupe("a", 10, 11), coupe("b", 11.2, 15)];
    const r = rejouerChoix(anciennes, ["a"], [coupe("n", 10, 15)]);
    expect(r.retablies).toEqual([]);
    expect(r.nonRepris).toEqual([anciennes[0]]);
  });

  it("sans passage rétabli : rien", () => {
    expect(rejouerChoix([coupe("a", 10, 11)], [], [coupe("n", 10, 11)])).toEqual({ retablies: [], nonRepris: [] });
  });
});

const CARTE = { id: "pas-1", type: "carte", debutSec: 10, finSec: 14, ancre: { debutPriseSec: 20, finPriseSec: 24 }, operation: { type: "ajouterCarte", modele: "chiffre", textes: ["30 %"], disposition: "plein-ecran", description: "un chiffre" } };
const ENTREES = { facecam: { pisteVisageCle: "facecam/v/piste.json.gz", coupes: { auto: [coupe("a", 2, 4)], retablies: ["a"] }, passages: [CARTE] }, facecamMonteur: { teinte: "plus-chaud" } };

describe("A-11c · entrées rejouées", () => {
  it("rend `facecam` entier, les nouvelles coupes, et les cartes aux nouveaux temps montés", () => {
    const r = entreesRejouees(ENTREES, [coupe("n", 2, 4), coupe("m", 5, 11)], ["n"]) as { facecam: { pisteVisageCle: string; coupes: unknown; passages: { debutSec: number; finSec: number }[] }; facecamMonteur: unknown };
    expect(r.facecam.pisteVisageCle).toBe("facecam/v/piste.json.gz");
    expect(r.facecam.coupes).toEqual({ auto: [coupe("n", 2, 4), coupe("m", 5, 11)], retablies: ["n"] });
    expect(r.facecam.passages[0]).toMatchObject({ debutSec: 14, finSec: 18 });
    expect(r.facecamMonteur).toEqual(ENTREES.facecamMonteur);
    expect(ENTREES.facecam.passages[0].debutSec).toBe(10);
  });

  it("appliquerRecalcul : entrées, cartes, message et statut", () => {
    const etat: EtatChaine = { ...etatChaineInitial(), recalcul: { statut: "pret" }, monteur: { statut: "fait", cartes: [] }, coupes: { liste: [coupe("a", 2, 4)] } as EtatChaine["coupes"] };
    const nouvelles = [coupe("n", 2, 4, "hesitation"), coupe("m", 5, 11)];
    appliquerRecalcul(etat, ENTREES, nouvelles);
    expect(etat.recalcul?.statut).toBe("fait");
    expect(etat.monteur?.cartes[0]).toMatchObject({ id: "pas-1", debutSec: 12, finSec: 16 });
    expect((etat.monteur?.entrees as { facecam: { coupes: { retablies: string[] } } }).facecam.coupes.retablies).toEqual([]);
    expect(etat.sauts).toEqual([{ brique: "Vos choix de coupes", message: "1 passage que vous aviez remis n'a pas pu être retrouvé : vérifiez la vidéo." }]);
    // Liste différente = passages gardés différents.
    const gardes = (liste: CoupeFacecam[]) => gardesDepuisCoupes(coupesActives({ coupes: { auto: liste, retablies: [] } }), 60);
    expect(gardes(nouvelles)).not.toEqual(gardes([coupe("a", 2, 4)]));
  });
});

const MOTS = [{ mot: "Bonjour", debutSec: 0, finSec: 0.4 }];
const ancien = { id: "t-1-transcrire", statut: "termine" as const, essais: 0, resultat: { transcriptionCle: "facecam/v/ver-1/transcription.json.gz" } };

function contexte(options: { fichier?: unknown; transcrire?: EtatChaine["travaux"]["transcrire"]; auCreux?: boolean; recalcul?: EtatChaine["recalcul"] } = {}): ContexteAccroche {
  const etat: EtatChaine = { ...etatChaineInitial(), travaux: { transcrire: structuredClone(options.transcrire ?? ancien) }, recalcul: structuredClone(options.recalcul ?? { statut: "a-faire" }) };
  const fichier = "fichier" in options ? options.fichier : { mots: MOTS };
  const deps = { lireJsonGz: async () => fichier } as unknown as DependancesChaine;
  return { etat, commande: { ...commandeEssai(), styles: { styleVerrouille: style("serre", { coupeAuCreux: !!options.auCreux }) } } as CommandeFabrication, deps, ctx: { travailId: "t-2", versionId: "ver-2" } };
}

describe("A-11c · accroche preparerRecalcul", () => {
  it("est branchée après la mise en texte", () => expect(ACCROCHES.apresMiseEnTexte).toContain(preparerRecalcul));

  it("sans recalcul demandé : ne fait rien", async () => {
    const x = contexte();
    delete x.etat.recalcul;
    const copie = structuredClone(x.etat);
    expect(await preparerRecalcul(x)).toBe("continuer");
    expect(x.etat).toEqual(copie);
  });

  it("mots lisibles : prêt, et les mots suivent dans le même tour", async () => {
    const x = contexte();
    expect(await preparerRecalcul(x)).toBe("continuer");
    expect(x.etat.recalcul?.statut).toBe("pret");
    expect(x.etat.travaux.transcrire?.resultat?.mots).toEqual(MOTS);
  });

  it("mots illisibles ou liste vide : 6 tours d'attente, puis abandon avec message", async () => {
    for (const fichier of [null, { mots: [] }]) {
      const x = contexte({ fichier });
      for (let i = 0; i < 6; i++) expect(await preparerRecalcul(x)).toBe("attendre");
      expect(await preparerRecalcul(x)).toBe("continuer");
      expect(x.etat.recalcul?.statut).toBe("abandonne");
      expect(x.etat.sauts).toEqual([{ brique: "Les coupes", message: "Vos coupes n'ont pas pu être recalculées : elles sont restées comme avant." }]);
    }
  });

  it("coupe au creux sans mesure : la mise en texte est relancée UNE fois", async () => {
    const x = contexte({ auCreux: true });
    expect(await preparerRecalcul(x)).toBe("attendre");
    expect(x.etat.travaux.transcrire).toBeUndefined();
    expect(x.etat.recalcul).toMatchObject({ statut: "a-faire", relance: true, transcrireAvant: ancien });
    x.etat.travaux.transcrire = { ...ancien, id: "t-2-transcrire" };
    expect(await preparerRecalcul(x)).toBe("continuer");
    expect(x.etat.recalcul?.statut).toBe("pret");
    expect(x.etat.recalcul?.transcrireAvant).toBeUndefined();
    expect(x.etat.travaux.transcrire?.id).toBe("t-2-transcrire");
  });

  it("coupe au creux avec mesure : aucune relance", async () => {
    const x = contexte({ auCreux: true, fichier: { mots: MOTS, mesureSon: {} } });
    expect(await preparerRecalcul(x)).toBe("continuer");
    expect(x.etat.recalcul).toEqual({ statut: "pret" });
  });

  it("relance en échec définitif : ancien travail repris, message", async () => {
    const x = contexte({ recalcul: { statut: "a-faire", relance: true, transcrireAvant: ancien }, transcrire: { id: "t-2-transcrire", statut: "echec", essais: 2, erreur: { code: "x", message: "panne", reessayable: false } } });
    expect(await preparerRecalcul(x)).toBe("continuer");
    expect(x.etat.recalcul?.statut).toBe("abandonne");
    expect(x.etat.travaux.transcrire).toEqual(ancien);
    expect(x.etat.sauts).toHaveLength(1);
  });
});

function reprise(signature: RepriseChaine["signature"]): RepriseChaine {
  return { version: 1, signature, travaux: {}, coupes: { mode: "libre", texteNonRetrouve: false, liste: [coupe("a", 2, 4)], gardes: [{ debutSec: 0, finSec: 2 }], consignes: [], dureeSourceSec: 60, dureeSortieSec: 58, resume: "", phrasesManquantes: [] }, cartes: [], dureeSec: 58 };
}

describe("A-11c · état de départ et reprise rangée", () => {
  it("avec `coupes` : les coupes d'avant sont GARDÉES et le recalcul est à faire", () => {
    const avant = signatureMontage({}, style("naturel"));
    const etat = etatPourRetouche(reprise(avant), { entrees: {} }, new Set(["habillage", "assemblage", "coupes"]), []);
    expect(etat.coupes?.liste).toEqual([coupe("a", 2, 4)]);
    expect(etat.recalcul).toEqual({ statut: "a-faire", empreinteAvant: avant.style!.coupes });
    expect(etatPourRetouche(reprise(avant), { entrees: {} }, new Set(["habillage", "assemblage"]), []).recalcul).toBeUndefined();
  });

  it("l'étape « Les coupes » est en cours tant que le recalcul est à faire", () => {
    const etat = { ...etatChaineInitial(), coupes: reprise(signatureMontage({})).coupes, travaux: { transcrire: { ...ancien, statut: "soumis" as const } }, recalcul: { statut: "a-faire" as const } };
    const [etape] = etapesSelonChaine([{ cle: "coupes", nom: "Les coupes", statut: "en_attente", progression: 0 } as never], etat);
    expect(etape.statut).toBe("en_cours");
  });

  it("recalcul non abouti : la version garde l'empreinte d'avant, la même demande recalcule de nouveau", async () => {
    const { etat } = await passerCommande(scenarioNu);
    const commande = { ...commandeEssai(), styles: { styleVerrouille: style("serre") } } as CommandeFabrication;
    const avant = signatureMontage({}, style("naturel")).style!.coupes;
    const apres = signatureMontage({}, style("serre"));
    const rangee = (recalcul: EtatChaine["recalcul"]) => (resultatChaine(commande, { ...etat, recalcul }, false).projetMontage as { reprise: RepriseChaine }).reprise.signature;
    for (const statut of ["abandonne", "pret", "a-faire"] as const) {
      expect(rangee({ statut, empreinteAvant: avant }).style!.coupes).toBe(avant);
      expect(partiesARefaire(rangee({ statut, empreinteAvant: avant }), apres, allume).has("coupes")).toBe(true);
      expect("coupes" in rangee({ statut }).style!).toBe(false);
    }
    expect(rangee({ statut: "fait", empreinteAvant: avant }).style!.coupes).toBe(apres.style!.coupes);
  });
});

describe("A-11c · correction de la relecture après un recalcul non abouti", () => {
  it("le recalcul reste dans l'état : la version corrigée garde l'empreinte des anciennes coupes", async () => {
    const m = scenarioComplet();
    const commande = { ...m.commande, styles: { lut: null, styleVerrouille: style("serre") } } as CommandeFabrication;
    const empreinteAvant = signatureMontage({}, style("naturel")).style!.coupes;
    const deps: DependancesChaine = { ...m.deps, relire: async (e) => ({ entrees: e.entrees, defauts: [] }) };
    let etat: EtatChaine = { ...etatChaineInitial(), recalcul: { statut: "abandonne", empreinteAvant } };
    for (let i = 0; i < TOURS_MAX && !etat.fini && !etat.echec; i++) etat = JSON.parse(JSON.stringify(await avancerChaine(etat, commande, m.ctx, deps))) as EtatChaine;
    expect(etat.fini).toBe(true);
    expect(etat.tour).toBeGreaterThan(0); // la correction a bien été appliquée
    expect(etat.recalcul).toEqual({ statut: "abandonne", empreinteAvant });
    const projet = resultatChaine(commande, etat, false).projetMontage as { reprise: RepriseChaine };
    expect(projet.reprise.signature.style!.coupes).toBe(empreinteAvant);
    expect(partiesARefaire(projet.reprise.signature, signatureMontage(entreesFinales(commande, etat), style("serre")), allume).has("coupes")).toBe(true);
  });
});

describe("A-11c · retouche par le moteur", () => {
  /** Version 1 sans style (vidéo d'avant le style verrouillé), puis retouche avec le style donné. */
  async function retouche(recalculCoupes: DependancesChaine["recalculCoupes"], styleVerrouille: StyleVerrouille) {
    const deps: DependancesChaine = { ...scenarioNu().deps, ...(recalculCoupes ? { recalculCoupes } : {}) };
    const moteur = creerMoteurMontageFacecam({ chaine: () => deps });
    const commande = commandeEssai();
    let travail: Travail = await moteur.lancer(commande, { travailId: "t-1", versionId: "ver-1", titre: "Essai", maintenant: 0 });
    let resultat;
    for (let i = 0; i < 80 && !resultat; i++) ({ travail, resultat } = await moteur.avancer(travail, commande, 1_000 * i));
    return moteur.retoucher({ commande: { ...commande, styles: { lut: null, styleVerrouille } } as CommandeFabrication, contexte: { travailId: "t-2", versionId: "ver-2", titre: "Retouche", maintenant: 0 }, planIds: [], consigne: "essai", parent: { versionId: "ver-1", projetMontage: resultat!.projetMontage, pistes: [] } });
  }
  const refaire = (t: Travail) => [...(t.parametres?.refaire as string[])].sort();

  it("réglage allumé : ancienne vidéo, parties = assemblage, coupes, habillage ; rien d'autre", async () => {
    const t = await retouche(async () => true, style("serre"));
    expect(refaire(t)).toEqual(["assemblage", "coupes", "habillage"]);
    expect((t.parametres?.chaine as EtatChaine).recalcul?.statut).toBe("a-faire");
    expect((t.parametres?.chaine as EtatChaine).travaux.passe).toBeDefined();
  });

  it("réglage absent, faux ou en erreur : exactement la retouche d'avant", async () => {
    const reference = await retouche(undefined, style("serre"));
    expect(refaire(reference)).not.toContain("coupes");
    for (const lecture of [async () => false, async () => Promise.reject(new Error("lecture"))]) {
      const t = await retouche(lecture, style("serre"));
      expect(t.parametres).toEqual(reference.parametres);
    }
  });

  it("une fabrication ne change pas, réglage allumé : demandes, état et entrées identiques à l'octet", async () => {
    const allumee = () => {
      const m = scenarioNu();
      return { ...m, deps: { ...m.deps, recalculCoupes: async () => true } };
    };
    expect((await passerCommande(allumee)).sortie).toBe((await passerCommande(scenarioNu)).sortie);
  });

  it("travail en cours créé sans `recalcul`, relu réglage allumé : il finit comme avant, sans recalcul", async () => {
    const reference = await passerCommande(scenarioNu);
    const allumee = () => {
      const m = scenarioNu();
      return { ...m, deps: { ...m.deps, recalculCoupes: async () => true } };
    };
    for (let tours = 1; tours < reference.tours; tours++) {
      const avancer: typeof avancerChaine = (etat, commande, ctx, deps) => avancerChaine(etat, commande, ctx, { ...deps, recalculCoupes: undefined });
      const relu = await passerCommande(allumee, { tours, avancer });
      expect("recalcul" in relu.etat).toBe(false);
      expect(relu.sortie).toBe(reference.sortie);
    }
  });

  it.todo("après les trois points de chaine.ts : aucune demande `son` tant que le recalcul est à faire ; les coupes d'une retouche changent");
  it.todo("après B-08 : `naturel` puis `serre` raccourcit la vidéo");
});

describe("A-11c · partie 2 : la chaîne recalcule les coupes", () => {
  const routes = (demandes: unknown[]) => (demandes as [string, string][]).map((d) => d[1]);
  async function depart(recalcul: EtatChaine["recalcul"], transcrire?: EtatChaine["travaux"]["transcrire"]) {
    const { etat: fini } = await passerCommande(scenarioNu);
    const vieux = coupe("vieux", 2, 4);
    const t = transcrire ?? fini.travaux.transcrire;
    const etat: EtatChaine = { ...etatChaineInitial(), travaux: { ...(t ? { transcrire: t } : {}), visages: fini.travaux.visages }, coupes: { ...fini.coupes!, liste: [vieux], gardes: [{ debutSec: 0, finSec: 2 }] }, recalcul };
    return etat;
  }

  it("statut prêt : les coupes neuves remplacent les anciennes, choix rejoués, recalcul fait", async () => {
    const m = scenarioNu();
    const etat = await avancerChaine(await depart({ statut: "a-faire" }), m.commande, m.ctx, m.deps);
    expect(etat.recalcul?.statut).toBe("fait");
    expect(etat.coupes!.liste.map((c) => c.id)).not.toContain("vieux");
    expect(etat.coupes!.gardes).not.toEqual([{ debutSec: 0, finSec: 2 }]);
    expect(etat.monteur).toBeDefined();
  });

  it("recalcul à faire (mise en texte relancée) : aucun son avec les anciennes coupes", async () => {
    const m = scenarioNu();
    const etat = await depart({ statut: "a-faire", relance: true });
    delete etat.travaux.transcrire;
    const suite = await avancerChaine(etat, m.commande, m.ctx, m.deps);
    expect(routes(m.demandes)).toContain("transcrire");
    expect(routes(m.demandes)).not.toContain("son");
    expect(suite.coupes!.liste.map((c) => c.id)).toEqual(["vieux"]);
  });

  it("sans recalcul demandé : les coupes posées ne bougent pas", async () => {
    const m = scenarioNu();
    const etat = await avancerChaine(await depart(undefined), m.commande, m.ctx, m.deps);
    expect(etat.coupes!.liste.map((c) => c.id)).toEqual(["vieux"]);
    expect(etat.recalcul).toBeUndefined();
  });
});
