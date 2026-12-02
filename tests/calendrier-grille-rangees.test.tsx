/** Grille semaine : rangées de cadence facultatives (manque, à prévoir, compteur, dépôt refusé). Rendu serveur, aucun réseau. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GrilleSemaine, MESSAGE_AUTRE_RESEAU, decisionDepot, type RangeeGrille } from "@/components/calendrier/GrilleSemaine";
import type { EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";

const AUJ = "2026-11-11"; // mercredi ; semaine du 9 au 15
const carte = (cle: string, jour: string, o: Partial<EntreeCarte> = {}): EntreeCarte => ({ cle, jour, reseau: "linkedin", type: "video", etat: "programme", heure: "09:00", titre: cle, ...o });
const rangeeA: RangeeGrille = { id: "li-a", reseau: "linkedin", libelle: "LinkedIn principal", accepte: (e) => e.cle.startsWith("a"), cible: 4, programme: 1, manque: 2, joursAttendus: [1, 3, 5] };
const rangeeB: RangeeGrille = { id: "li-b", reseau: "linkedin", libelle: "LinkedIn second", accepte: (e) => e.cle.startsWith("b"), joursAttendus: [2] };
const rendre = (p: Partial<Parameters<typeof GrilleSemaine>[0]> = {}) => renderToStaticMarkup(<GrilleSemaine semaineDu={AUJ} aujourdhui={AUJ} entrees={[carte("a1", "2026-11-11")]} {...p} />);

describe("GrilleSemaine sans rangees", () => {
  it("rendu d'avant : couloirs par réseau, aucune rangée", () => {
    const h = rendre();
    expect(h).toContain('data-couloir="linkedin"');
    expect(h).not.toContain("data-rangee=");
    expect(h).not.toContain("data-manque");
  });
});

describe("GrilleSemaine avec rangees", () => {
  it("une rangée par entrée, en-tête accessible", () => {
    const h = rendre({ rangees: [rangeeA, rangeeB] });
    expect(h).toContain('data-rangee="li-a"');
    expect(h).toContain('data-rangee="li-b"');
    expect(h).toContain('aria-label="LinkedIn principal, cible 4, programmés 1, manque 2"');
    expect(h).toContain('aria-label="LinkedIn second"');
    expect(h).toContain('data-case="linkedin|2026-11-11"');
    expect(h).not.toContain("data-couloir");
  });

  it("case attendue et vide : « Manque » avec icône ; jour passé : « Manqué »", () => {
    const h = rendre({ rangees: [rangeeA], entrees: [] });
    expect(h).toContain('data-manque="li-a|2026-11-09"');
    expect(h).toMatch(/data-manque="li-a\|2026-11-09"[^>]*>(?:<svg[^>]*>.*?<\/svg>)Manqué</);
    expect(h).toMatch(/data-manque="li-a\|2026-11-11"[^>]*>(?:<svg[^>]*>.*?<\/svg>)Manque</);
    expect(h).toContain("--alerte-zernio");
    expect(h).toContain("#fff1e6");
    expect(h).toContain("border-2");
    expect(h).not.toContain('data-manque="li-a|2026-11-10"');
  });

  it("case remplie : pas de manque ; la publication reste dans sa rangée seulement", () => {
    const h = rendre({ rangees: [rangeeA, rangeeB], entrees: [carte("a1", "2026-11-11")] });
    expect(h).not.toContain('data-manque="li-a|2026-11-11"');
    expect(h.split('data-carte="').length - 1).toBe(1);
  });

  it("au-delà de 6 jours : « À prévoir » en pointillé neutre", () => {
    const h = rendre({ rangees: [rangeeA], entrees: [], aujourdhui: "2026-11-05" });
    expect(h).toContain('data-a-prevoir="li-a|2026-11-13"');
    expect(h).toContain("À prévoir");
    expect(h).not.toContain('data-manque="li-a|2026-11-13"');
    expect(h).toContain('data-manque="li-a|2026-11-11"');
  });

  it("cible du jour supérieure à 1 : compteur « 1/2 »", () => {
    const h = rendre({ rangees: [rangeeA] });
    expect(h).toMatch(/data-compteur-case="li-a\|2026-11-11"[^>]*>1\/2</);
    expect(rendre({ rangees: [{ ...rangeeB, cible: 1 }] })).not.toContain("data-compteur-case");
  });
});

describe("decisionDepot avec rangees", () => {
  const e = carte("a1", "2026-11-12");
  it("refuse une autre rangée du même réseau avec le message « Dupliquer »", () => {
    const d = decisionDepot(e, { reseau: "linkedin", jour: "2026-11-13", rangee: "li-b" }, AUJ, [rangeeA, rangeeB]);
    expect(d).toEqual({ ok: false, message: MESSAGE_AUTRE_RESEAU });
    expect(MESSAGE_AUTRE_RESEAU).toContain("Dupliquer");
  });
  it("accepte la même rangée ; sans rangées, comportement d'avant", () => {
    expect(decisionDepot(e, { reseau: "linkedin", jour: "2026-11-13", rangee: "li-a" }, AUJ, [rangeeA, rangeeB])).toEqual({ ok: true, jour: "2026-11-13" });
    expect(decisionDepot(e, { reseau: "linkedin", jour: "2026-11-13" }, AUJ)).toEqual({ ok: true, jour: "2026-11-13" });
  });
});
