/** D-08, étape 2 : la place de chaque animation. PUR, aucun rendu. */
import { describe, expect, it } from "vitest";
import type { ElementV4Plan } from "@/domaine/facecam-animee/plan";
import { disposer, placeDe, versIncrustation } from "@/moteurs/montage-facecam/disposition-carte";
import { CATALOGUE_V4, ficheV4 } from "@/moteurs/montage-facecam-animee/realisateur/catalogue-v4";

const actifs = CATALOGUE_V4.filter((f) => f.actif);
const el = (id: string, debut: number, x: Partial<ElementV4Plan> = {}): ElementV4Plan => ({ id, debut, fin: debut + 2, motIndex: Math.round(debut), mots: ["MINUTES"], nombre: 45, ...x });
const couvre = (e: ElementV4Plan) => placeDe(e.id) === "plein-ecran";

describe("D-08 · la place", () => {
  it("plein écran : tout ce qui cache le visage, fenêtres comprises", () => {
    for (const f of actifs) expect(placeDe(f.id), f.id).toBe(ficheV4(f.id) && "couvreVisage" in f && f.couvreVisage ? "plein-ecran" : "incrustee");
    expect(placeDe("FenetreTelephone")).toBe("plein-ecran");
    expect(placeDe("BadgeCompteur")).toBe("incrustee");
  });

  it("en « Posé », aucun des 26 modèles ne cache le visage", () => {
    const tous = actifs.map((f, i) => el(f.id, 5 + i * 6));
    expect(disposer(tous, { niveau: "sobre", dureeSec: 200 }).elements.filter(couvre)).toEqual([]);
  });

  it("le chiffre change de place sans changer : badge, même nombre, même mot, mêmes instants", () => {
    const [e] = disposer([el("EclatChiffre", 10)], { niveau: "sobre", dureeSec: 60 }).elements;
    expect(e).toMatchObject({ id: "BadgeCompteur", nombre: 45, mots: ["MINUTES"], motIndex: 10, debut: 10, fin: 12 });
  });

  it("un pourcentage devient une jauge", () => {
    for (const unite of ["%", "POUR CENT", "pour-cent"]) expect(versIncrustation(el("EclatChiffre", 10, { mots: [unite] }))?.id, unite).toBe("JaugePourcentage");
    expect(versIncrustation(el("EclatChiffre", 10, { mots: ["%", "DE RÉPONSES"] }))).toMatchObject({ id: "JaugePourcentage", mots: ["DE RÉPONSES"], nombre: 45 });
  });

  it("la dalle devient le mot qui saute ; la suite de la phrase tombe", () => {
    expect(versIncrustation(el("dalle-claquee", 10, { mots: ["STOP", "AUX RELANCES"] }))).toMatchObject({ id: "MotSaute", mots: ["STOP"], motIndex: 10 });
  });

  it("une fenêtre sans équivalent est écartée et comptée ; une incrustation passe telle quelle", () => {
    const badge = el("BadgeCompteur", 20);
    const r = disposer([el("FenetreTelephone", 10), el("FenetreDouble", 30), el("CarrouselFeuillete", 40), badge], { niveau: "sobre", dureeSec: 60 });
    expect(r).toEqual({ elements: [badge], changees: 0, ecartees: 3 });
    expect(r.elements[0]).toBe(badge);
  });

  it("« Rythmé » : un seul plein écran sur 60 s, le plus utile (le premier reçu)", () => {
    const recus = [el("EclatChiffre", 40), el("dalle-claquee", 10), el("FenetreTelephone", 20), el("EclatChiffre", 50)];
    const r = disposer(recus, { niveau: "equilibre", dureeSec: 60 });
    expect(r.elements.filter(couvre)).toEqual([recus[0]]);
    expect([r.elements.map((e) => e.id), r.changees, r.ecartees]).toEqual([["EclatChiffre", "MotSaute", "BadgeCompteur"], 2, 1]);
  });

  it("la rafale de trois mots est toujours écartée", () => {
    expect(disposer([el("rafale-trois-mots", 10)], { niveau: "dynamique", dureeSec: 120 }).elements).toEqual([]);
  });

  it("un plein écran demandé par la personne ne change pas de place, et compte dans le budget", () => {
    const demande = el("EclatChiffre", 40);
    expect(disposer([demande], { niveau: "sobre", dureeSec: 60, demandees: new Set([demande]) }).elements).toEqual([demande]);
    const r = disposer([el("EclatChiffre", 10), demande], { niveau: "equilibre", dureeSec: 60, demandees: new Set([demande]) });
    expect(r.elements.map((e) => e.id)).toEqual(["BadgeCompteur", "EclatChiffre"]);
  });
});
