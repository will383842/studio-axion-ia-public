/** Fiche D-25 (étape 2) : « voici ce que j'ai compris », les règles pures. Aucun réseau, aucun appel Claude. */
import { describe, expect, it } from "vitest";
import { aLancer, lignesDe, retirerLigne, type Proposition, type SuiteProposition } from "@/domaine/proposition-monteur";
import { entreesFacecamVides } from "@/domaine/facecam";
import { annulerConsigne, appliquerOperations, reglagesMonteurVides, type EtatMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";
import type { OperationFacecam } from "@/moteurs/montage-facecam/monteur/operations";

const teinte = (t: "plus-chaud" | "plus-froid"): OperationFacecam => ({ type: "couleurs", reglage: "couleurs", cran: "juste", teinte: t });
const resume = (consigneId: string, texte: string, comprise = true) => ({ consigneId, resume: texte, comprise });
const proposition = (lignes: Proposition["lignes"]): Proposition => ({ id: "p1", versionDepart: "v1", message: "m", lignes, etat: "prete" });
const vide: SuiteProposition = { aDeposer: [], garderPourLesProchaines: false };

const depart = (): EtatMonteur => ({ facecam: entreesFacecamVides(), reglages: reglagesMonteurVides() });
let n = 0;
const appliquer = (etat: EtatMonteur, consigneId: string, op: OperationFacecam) =>
  appliquerOperations(etat, [op], { mots: [], dureePriseSec: 60, origine: "demande", consigneId, nouvelId: (p) => `${p}-${++n}` }).etat;

describe("D-25 · les trois listes", () => {
  it("« Je fais », « Je ne peux pas », « Précisez »", () => {
    const lignes = lignesDe({
      dits: ["Je ne rajeunis pas un visage."],
      resumes: [resume("c1", "Images plus chaudes"), resume("c2", "Musique plus forte"), resume("c3", "Je n'ai pas compris « le truc ».", false)],
      refus: ["Pas encore possible : la lumière stable ne se règle pas encore."],
      demandes: ["Les animations, les plans ou les coupes ?"],
    });
    expect(lignes.map((l) => l.sorte)).toEqual(["fait", "fait", "impossible", "impossible", "preciser", "preciser"]);
    expect(new Set(lignes.map((l) => l.id)).size).toBe(6);
    expect(lignes[0]).toMatchObject({ texte: "Images plus chaudes", source: { consigneId: "c1" } });
    expect(lignes.filter((l) => l.sorte !== "fait").every((l) => l.source === null)).toBe(true);
  });
  it("tout le montage tient en UNE ligne : la retirer ne laisse rien à lancer", () => {
    const p = proposition(lignesDe({ dits: [], resumes: [], refus: [], demandes: [], montage: ["Coupe A.", "Coupe B."] }));
    expect(p.lignes.map((l) => l.texte)).toEqual(["Coupe A. Coupe B."]);
    expect(aLancer(retirerLigne(p, p.lignes[0].id), { ...vide, etatApres: depart() })).toBeNull();
  });
  it("le titre de couverture a sa ligne, et elle se retire", () => {
    const p = proposition(lignesDe({ dits: [], resumes: [resume("c1", "a")], refus: [], demandes: [], couverture: "Nouveau titre" }));
    expect(aLancer(p, { ...vide, etatApres: depart() })?.couverture).toBe(true);
    expect(aLancer(retirerLigne(p, p.lignes[1].id), { ...vide, etatApres: depart() })?.couverture).toBeUndefined();
  });
  it("une ligne par réglage et par format, les sous-titres à part", () => {
    const lignes = lignesDe({ dits: [], resumes: [], refus: [], demandes: [], reglages: { retouche: "naturel", profilSon: "clair" }, formats: ["1:1", "4:5"], sousTitres: "Sous-titres corrigés." });
    expect(lignes.map((l) => l.texte)).toEqual(["Visage : naturel.", "Son : clair.", "Ajouter le format 1:1.", "Ajouter le format 4:5.", "Sous-titres corrigés."]);
    expect(lignes[0].source).toEqual({ reglages: { retouche: "naturel" } });
  });
});

describe("D-25 · retirer une ligne, puis lancer", () => {
  const etatApres = () => {
    let e = depart();
    e = appliquer(e, "c1", teinte("plus-chaud"));
    e = appliquer(e, "c2", { type: "son", action: "plus-fort", precision: null, debutMot: null, finMot: null });
    return appliquer(e, "c3", teinte("plus-froid"));
  };
  const lignes = () => lignesDe({ dits: [], resumes: [resume("c1", "a"), resume("c2", "b"), resume("c3", "c")], refus: [], demandes: [] });

  it("retirer la 2e garde la 1re et la 3e", () => {
    const e = etatApres();
    expect(e.reglages.son.volume).toBe("plus-fort");
    const p = retirerLigne(proposition(lignes()), lignes()[1].id);
    const r = aLancer(p, { ...vide, etatApres: e });
    expect(r?.etat?.reglages.son.volume).toBe("normal");
    expect(r?.etat?.reglages.teinte).toBe("plus-froid");
  });
  it("retirer deux consignes qui touchent le même réglage rend la valeur de départ", () => {
    let p = proposition(lignes());
    p = retirerLigne(retirerLigne(p, p.lignes[0].id), p.lignes[2].id);
    const r = aLancer(p, { ...vide, etatApres: etatApres() });
    expect(r?.etat?.reglages.teinte).toBe("neutre");
    expect(r?.etat?.reglages.son.volume).toBe("plus-fort");
  });
  it("une demande mêlée part d'un bloc : montage, réglages, formats", () => {
    const p = proposition(lignesDe({ dits: [], resumes: [resume("c1", "a")], refus: [], demandes: [], reglages: { retouche: "naturel" }, formats: ["1:1"] }));
    const r = aLancer(p, { ...vide, etatApres: etatApres() });
    expect(r).toMatchObject({ reglages: { retouche: "naturel" }, formats: ["1:1"] });
    expect(r?.etat).toBeDefined();
  });
  it("retirer les sous-titres rend les corrections d'avant", () => {
    const e = depart();
    e.reglages.correctionsSousTitres = [{ ancien: "a", nouveau: "b" }];
    const p = proposition(lignesDe({ dits: [], resumes: [resume("c1", "a")], refus: [], demandes: [], sousTitres: "Sous-titres corrigés." }));
    const r = aLancer(retirerLigne(p, p.lignes[1].id), { ...vide, etatApres: e, correctionsAvant: [] });
    expect(r?.etat?.reglages.correctionsSousTitres).toEqual([]);
  });
  it("plus rien à faire : null", () => {
    const p = proposition(lignesDe({ dits: ["Non."], resumes: [resume("c1", "a")], refus: [], demandes: [] }));
    expect(aLancer(retirerLigne(p, p.lignes[0].id), { ...vide, etatApres: depart() })).toBeNull();
  });
  it("seule une ligne « Je fais » se retire, et rien n'est modifié en place", () => {
    const p = proposition(lignesDe({ dits: ["Non."], resumes: [resume("c1", "a")], refus: [], demandes: [] }));
    const q = retirerLigne(p, p.lignes[1].id);
    expect(q.lignes[1].retiree).toBeUndefined();
    retirerLigne(p, p.lignes[0].id);
    expect(p.lignes[0].retiree).toBeUndefined();
  });
});

describe("D-25 · « Retirer » rend la carte enlevée et le modèle d'avant", () => {
  const CARTE: OperationFacecam = { type: "ajouterCarte", debutMot: 0, finMot: 0, modele: "liste", textes: ["Trois raisons", "Gagner du temps", "Former l'équipe", "Financement"], html: null, disposition: "plein-ecran", description: "Les trois raisons", animationGardeeId: null };
  const pose = () => appliquer(depart(), "c0", CARTE);
  const idDe = (e: EtatMonteur) => e.facecam.passages[0].id;
  const enlever = (e: EtatMonteur, c: string, id: string) => appliquer(e, c, { type: "retirer", passageId: id });
  const changer = (e: EtatMonteur, c: string, id: string) => appliquer(e, c, { type: "modifierCarte", passageId: id, modele: "check-list" });
  const modeles = (e: EtatMonteur) => e.facecam.passages.map((p) => [p.modele, (p as { operation?: { modele?: string } }).operation?.modele]);
  /** Deux lignes « Je fais » (c1 puis c2), `retirees` retirées : les cartes de ce qui serait lancé. */
  const lancer = (etatApres: EtatMonteur, retirees: number[]) => {
    let p = proposition(lignesDe({ dits: [], resumes: [resume("c1", "a"), resume("c2", "b")], refus: [], demandes: [] }));
    for (const i of retirees) p = retirerLigne(p, p.lignes[i].id);
    return modeles(aLancer(p, { ...vide, etatApres })!.etat!);
  };

  it("une carte enlevée revient", () => {
    const e = pose();
    const apres = appliquer(enlever(e, "c1", idDe(e)), "c2", teinte("plus-chaud"));
    expect(lancer(apres, [0])).toEqual([["liste", "liste"]]);
    expect(lancer(apres, [1])).toEqual([]);
  });
  it("un modèle changé revient à celui d'avant", () => {
    const e = pose();
    const apres = appliquer(changer(e, "c1", idDe(e)), "c2", teinte("plus-chaud"));
    expect(lancer(apres, [0])).toEqual([["liste", "liste"]]);
    expect(lancer(apres, [1])).toEqual([["check-list", "check-list"]]);
  });
  it("modèle changé puis carte enlevée : chaque ligne ne rend que son changement", () => {
    const e = pose();
    const apres = enlever(changer(e, "c1", idDe(e)), "c2", idDe(e));
    expect(lancer(apres, [0])).toEqual([]);
    expect(lancer(apres, [1])).toEqual([["check-list", "check-list"]]);
    // c1 annulée d'abord, c2 ensuite : la carte revient avec le modèle d'origine.
    expect(modeles(annulerConsigne(annulerConsigne(apres, "c1"), "c2"))).toEqual([["liste", "liste"]]);
  });
  it("la MÊME consigne change le modèle puis enlève la carte : « Annuler » la rend avec le modèle d'avant", () => {
    const e = pose();
    const id = idDe(e);
    const apres = appliquerOperations(e, [{ type: "modifierCarte", passageId: id, modele: "check-list" }, { type: "retirer", passageId: id }], { mots: [], dureePriseSec: 60, origine: "demande", consigneId: "c1", nouvelId: (p) => `${p}-${++n}` }).etat;
    expect(modeles(annulerConsigne(apres, "c1"))).toEqual([["liste", "liste"]]);
  });
  it("annuler la consigne qui l'avait posée, puis celle qui l'avait enlevée : elle ne revient pas", () => {
    const e = pose();
    const apres = enlever(e, "c1", idDe(e));
    expect(annulerConsigne(annulerConsigne(apres, "c0"), "c1").facecam.passages).toEqual([]);
  });
  it("une carte automatique remise puis retirée de la liste reprend son réglage d'avant", () => {
    const e = depart();
    e.facecam.cartesAuto = [{ id: "auto-1", debutSec: 2, finSec: 6, modele: "titre", texte: "t" }];
    e.reglages.cartesAuto = [{ cle: "k1", retiree: true }];
    const apres = appliquerOperations(e, [{ type: "remettre", passageId: "auto-1" }], { mots: [], dureePriseSec: 60, origine: "demande", consigneId: "c1", cartesAutoConnues: [{ id: "auto-1", cle: "k1" }] as never, nouvelId: (p) => `${p}-${++n}` }).etat;
    expect(apres.reglages.cartesAuto).toEqual([]);
    expect(annulerConsigne(apres, "c1").reglages.cartesAuto).toEqual([{ cle: "k1", retiree: true }]);
  });
});

describe("D-24c et X-33b · ce qui change les entrées sans passer par l'état", () => {
  it("retirer la ligne « logos » : plus rien à changer ; les autres lignes restent", () => {
    const lignes = lignesDe({ dits: [], resumes: [], refus: [], demandes: [], formats: ["1:1"], changement: { texte: "Enlever les logos.", source: { entrees: "sans-logos" } } });
    const p = proposition(lignes);
    expect(aLancer(p, vide)?.changements).toEqual([{ entrees: "sans-logos" }]);
    expect(aLancer(retirerLigne(p, lignes.at(-1)!.id), vide)).toEqual({ formats: ["1:1"] });
  });
});
