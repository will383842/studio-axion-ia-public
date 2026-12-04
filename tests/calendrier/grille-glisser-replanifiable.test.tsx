/** CD-7 · Grille semaine : seule une carte qu'on peut vraiment déplacer se glisse. Aucun appel réel, rien n'est enregistré ici. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GrilleSemaine, decisionDepot, jourVoisin, peutGlisser, raisonFixe } from "@/components/calendrier/GrilleSemaine";
import type { EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";
import { entreeDepuisPublication, publicationReplanifiable, type PublicationApercu } from "@/components/calendrier/apercu-reseau";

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
  it("la carte non déplaçable n'a pas de poignée et la zone d'annonce existe", () => {
    const html = rendre([fixe]);
    expect(html).not.toContain("data-glissable");
    expect(html).toContain("data-zone-annonce");
  });
});

describe("CD-7 · la raison dite quand une carte ne bouge pas", () => {
  const pub = (o: Partial<PublicationApercu> = {}): PublicationApercu => ({ id: "p1", reseau: "linkedin", statut: "programmee", via: "manuel", date: "2026-11-13T09:00:00.000Z", texte: "x", ...o });
  const MAINT = new Date("2026-11-11T10:00:00.000Z");
  const raison = (o: Partial<PublicationApercu>) => { const e = entreeDepuisPublication(pub(o), MAINT); return raisonFixe(e, AUJ); };
  it("publiée : déjà publiée", () => expect(raison({ statut: "publiee" })).toMatch(/déjà publiée/));
  it("jour passé : le jour est passé", () => expect(raison({ date: "2026-11-09T09:00:00.000Z" })).toMatch(/passée/));
  it("envoi en cours : l'envoi est en cours", () => expect(raison({ via: "zernio", etatEnvoi: "en-cours", idExterne: "z1" })).toMatch(/envoi est en cours/));
  it("reprise de Zernio : à déplacer chez Zernio", () => expect(raison({ via: "zernio", rapatrieeLe: "2026-11-01T00:00:00.000Z" })).toMatch(/chez Zernio/));
  it("simulation : la phrase exacte de la table, qui parle de simulation", () => {
    const r = raison({ via: "simulation" });
    expect(r).toBe("Cette publication est une simulation : elle ne se déplace pas.");
    expect(r).toMatch(/simulation|essai/);
  });
  it("manuel en échec : la phrase exacte « à vérifier » de la table", () => expect(raison({ via: "manuel", statut: "echec" })).toBe("Le Studio ne sait pas où en est cette publication : elle ne se déplace pas pour le moment. Rien n'a été changé."));
  it("la raison n'est jamais « déjà publiée » pour une carte échouée", () => expect(raison({ statut: "echec" })).not.toMatch(/déjà publiée/));
  it("sans raison posée, la grille déduit la même chose de l'état", () => {
    expect(raisonFixe({ etat: "publie", jour: "2026-11-13" }, AUJ)).toBe("Déjà publiée : elle ne peut plus changer de date.");
    expect(raisonFixe({ etat: "brouillon", jour: "2026-11-09" }, AUJ)).toBe("Jour passé : elle ne change plus de date.");
    expect(raisonFixe({ etat: "brouillon", jour: "2026-11-13", chezDiffuseur: true }, AUJ)).toBe("Reprise de Zernio : déplacez-la chez Zernio.");
    expect(raisonFixe({ etat: "brouillon", jour: "2026-11-13" }, AUJ)).toMatch(/ouvrez la fiche/);
  });
});

describe("CD-7 · règle de construction (publicationReplanifiable)", () => {
  const pub = (o: Partial<PublicationApercu> = {}): PublicationApercu => ({ id: "p1", reseau: "linkedin", statut: "programmee", via: "simulation", date: "2026-11-13T09:00:00.000Z", texte: "x", ...o });
  const MAINT = new Date("2026-11-11T10:00:00.000Z");
  const maint = (iso: string) => new Date(iso);
  it("manuel programmée : replanifiable", () => expect(publicationReplanifiable(pub({ via: "manuel" }), MAINT)).toBe(true));
  it("Zernio programmé (envoyé) : replanifiable", () => expect(publicationReplanifiable(pub({ via: "zernio", etatEnvoi: "envoye", idExterne: "z1" }), MAINT)).toBe(true));
  it("brouillon Zernio : replanifiable", () => expect(publicationReplanifiable(pub({ via: "zernio", statut: "brouillon", idExterne: "z1" }), MAINT)).toBe(true));
  it("statut échec : pas replanifiable", () => expect(publicationReplanifiable(pub({ via: "manuel", statut: "echec" }), MAINT)).toBe(false));
  it("envoi en cours : pas replanifiable", () => expect(publicationReplanifiable(pub({ via: "manuel", etatEnvoi: "en-cours" }), MAINT)).toBe(false));
  it("simulation : pas replanifiable", () => expect(publicationReplanifiable(pub({ via: "simulation" }), MAINT)).toBe(false));
  it("minuit de Paris : le 10 à 23:30Z est déjà le 11 à Paris, donc encore replanifiable le 11", () => expect(publicationReplanifiable(pub({ via: "manuel", date: "2026-11-10T23:30:00.000Z" }), MAINT)).toBe(true));
  it("minuit de Paris : le 11 est passé quand on est le 12 à Paris", () => expect(publicationReplanifiable(pub({ via: "manuel", date: "2026-11-11T09:00:00.000Z" }), maint("2026-11-11T23:30:00.000Z"))).toBe(false));
  it("jour passé : pas replanifiable", () => expect(publicationReplanifiable(pub({ date: "2026-11-09T09:00:00.000Z" }), MAINT)).toBe(false));
  it("jour à venir sans chemin de replanification : pas replanifiable", () => expect(publicationReplanifiable(pub({ statut: "publiee", via: "zernio" }), MAINT)).toBe(false));
  it("statut absent : pas replanifiable", () => expect(publicationReplanifiable(pub({ statut: undefined as unknown as string }), MAINT)).toBe(false));
});
