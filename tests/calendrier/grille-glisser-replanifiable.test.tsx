/** CD-7 · Grille semaine : seule une carte qu'on peut vraiment déplacer se glisse. Aucun appel réel, rien n'est enregistré ici. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GrilleSemaine, MESSAGE_FIXE, decisionDepot, jourVoisin, peutGlisser } from "@/components/calendrier/GrilleSemaine";
import type { EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";
import { publicationReplanifiable, type PublicationApercu } from "@/components/calendrier/apercu-reseau";

const AUJ = "2026-11-11"; // mercredi
const carte = (cle: string, o: Partial<EntreeCarte> = {}): EntreeCarte => ({ cle, jour: "2026-11-13", reseau: "linkedin", type: "video", etat: "brouillon", heure: "09:00", titre: "T", ...o });
const mobile = carte("publication:a|linkedin", { replanifiable: true });
const fixe = carte("publication:b|linkedin", { jour: "2026-11-12" });
const creneau = carte("creneau:c|linkedin", { jour: "2026-11-14" });
const rendre = (entrees: EntreeCarte[]) => renderToStaticMarkup(<GrilleSemaine semaineDu={AUJ} aujourdhui={AUJ} entrees={entrees} onDeplacer={() => {}} />);

describe("CD-7 · qui peut glisser", () => {
  it("une publication replanifiable se glisse", () => expect(peutGlisser(mobile, AUJ)).toBe(true));
  it("une publication non replanifiable ne se glisse pas, même future", () => {
    expect(peutGlisser(fixe, AUJ)).toBe(false);
    expect(peutGlisser(carte("publication:b|linkedin", { etat: "publie", replanifiable: true }), AUJ)).toBe(false);
    expect(decisionDepot(fixe, { reseau: "linkedin", jour: "2026-11-14" }, AUJ).ok).toBe(false);
    expect(jourVoisin(fixe, 1, ["2026-11-12", "2026-11-13"], AUJ)).toBeNull();
  });
  it("une carte de créneau se glisse", () => expect(peutGlisser(creneau, AUJ)).toBe(true));
});

describe("CD-7 · rendu de la grille", () => {
  it("seules la carte replanifiable et la carte de créneau ont une poignée", () => {
    const html = rendre([mobile, fixe, creneau]);
    expect((html.match(/data-glissable="/g) ?? []).length).toBe(2);
    expect(html).toContain('data-glissable="publication:a|linkedin"');
    expect(html).toContain('data-glissable="creneau:c|linkedin"');
    expect(html).not.toContain('data-glissable="publication:b|linkedin"');
  });
  it("la carte non déplaçable n'a ni poignée ni aria-grabbed", () => {
    const html = rendre([fixe]);
    expect(html).not.toContain("data-glissable");
    expect(html).not.toContain("aria-grabbed");
    expect(html).toContain("data-zone-annonce");
  });
  it("la raison dite au clavier est une phrase courte", () => {
    expect(MESSAGE_FIXE).toBe("Déjà publiée : elle ne peut plus changer de date.");
    expect(MESSAGE_FIXE.length).toBeLessThan(80);
  });
});

describe("CD-7 · règle de construction (publicationReplanifiable)", () => {
  const pub = (o: Partial<PublicationApercu> = {}): PublicationApercu => ({ id: "p1", reseau: "linkedin", statut: "programmee", via: "simulation", date: "2026-11-13T09:00:00.000Z", texte: "x", ...o });
  const MAINT = new Date("2026-11-11T10:00:00.000Z");
  it("jour passé : pas replanifiable", () => expect(publicationReplanifiable(pub({ date: "2026-11-09T09:00:00.000Z" }), MAINT)).toBe(false));
  it("jour à venir sans chemin de replanification : pas replanifiable", () => expect(publicationReplanifiable(pub({ statut: "publiee", via: "zernio" }), MAINT)).toBe(false));
  it("statut absent : pas replanifiable", () => expect(publicationReplanifiable(pub({ statut: undefined as unknown as string }), MAINT)).toBe(false));
});
