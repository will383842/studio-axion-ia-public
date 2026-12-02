import { describe, expect, it } from "vitest";
import { ALT_SITE_MIN, cheminDansLaListe, eligibleSurSite, ROUTES_AVEC_INFOGRAPHIES, type DeclarationSite, type VisuelPourSite } from "@/domaine/epingles/eligible-site";
import { lireLotEpingles } from "@/domaine/epingles/format-lot";
import { controlerEpingleAvantDepart } from "@/domaine/epingles/controle-avant-depart";
import { CLE_INFOGRAPHIES_SITE_ACTIF, INTERRUPTEURS_PUBLICATION, interrupteurAllume } from "@/domaine/interrupteurs/registre";

const SITE = "axion-ia.com";
const ALT = "Infographie verticale qui explique en cinq étapes comment préparer un agent conversationnel pour un cabinet comptable";
const visuel = (sur: Partial<VisuelPourSite> = {}, ep: Partial<NonNullable<VisuelPourSite["epingle"]>> = {}): VisuelPourSite => ({
  id: "vis_a1", famille: "epingle", statut: "valide",
  epingle: { titre: "Agent IA pour comptable", lien: "https://axion-ia.com/fr/roi", texteAlternatif: ALT, cle: "a1", image: { cle: "img-1" }, ...ep },
  ...sur,
});
const maison: DeclarationSite = { surSite: "infographie-sans-personne", sourceImage: "maison", personne: "aucune" };

describe("St-1 éligibilité sur le site", () => {
  it("accepte une infographie maison, crédit « Axion IA SAS » seul, id vis_${cle}", () => {
    const r = eligibleSurSite(visuel(), maison, SITE);
    expect(r).toMatchObject({ eligible: true, visuelId: "vis_a1", chemin: "/fr/roi", credit: "Axion IA SAS", personne: "aucune" });
  });
  it("accepte un article (page dynamique) et la photo de Williams avec son crédit", () => {
    expect(eligibleSurSite(visuel({}, { lien: "https://axion-ia.com/fr/blog/mon-article" }), maison, SITE).eligible).toBe(true);
    const r = eligibleSurSite(visuel(), { surSite: true, sourceImage: "photo-williams", personne: "williams" }, SITE);
    expect(r).toMatchObject({ eligible: true, credit: "Williams Jullin / Axion IA SAS", personne: "williams" });
  });
  it("fond Unsplash : crédit du photographe ; sans photographe : exclu", () => {
    const ok = eligibleSurSite(visuel(), { surSite: true, sourceImage: { genre: "unsplash", photographe: "Jeanne Martin" }, personne: "aucune" }, SITE);
    expect(ok).toMatchObject({ eligible: true, credit: "Jeanne Martin" });
    expect(eligibleSurSite(visuel(), { surSite: true, sourceImage: { genre: "unsplash", photographe: " " }, personne: "aucune" }, SITE).eligible).toBe(false);
  });
  it("exclut : corbeille, brouillon, vidéo, sans image, alt court, prix, lien hors liste/hors site/avec paramètres", () => {
    const refus = (v: VisuelPourSite, d: DeclarationSite | undefined = maison) => eligibleSurSite(v, d, SITE);
    expect(refus(visuel({ corbeilleLe: "2026-01-01" })).eligible).toBe(false);
    expect(refus(visuel({ statut: "a_valider" })).eligible).toBe(false);
    expect(refus(visuel({}, { video: { cle: "v" } })).motifs.join()).toContain("vidéo");
    expect(refus(visuel({}, { image: null })).motifs.join()).toContain("pas d'image");
    expect(refus(visuel({}, { texteAlternatif: "x".repeat(ALT_SITE_MIN - 1) })).eligible).toBe(false);
    expect(refus(visuel({}, { texteAlternatif: `${ALT} à partir de 49 €` })).motifs.join()).toContain("prix");
    expect(refus(visuel({}, { lien: "https://axion-ia.com/fr/contact" })).motifs.join()).toContain("sans emplacement");
    expect(refus(visuel({}, { lien: "https://autre.com/fr/roi" })).motifs.join()).toContain("hors du site");
    expect(refus(visuel({}, { lien: "https://axion-ia.com/fr/roi?utm=x" })).motifs.join()).toContain("paramètres");
    expect(refus(visuel({ famille: "carrousel" })).eligible).toBe(false);
  });
  it("sans déclaration, sans source ou sans personne : reste sur Pinterest", () => {
    expect(eligibleSurSite(visuel(), undefined, SITE).motifs.join()).toContain("non déclaré");
    expect(eligibleSurSite(visuel(), { surSite: true, personne: "aucune" }, SITE).motifs.join()).toContain("source de l'image inconnue");
    expect(eligibleSurSite(visuel(), { surSite: true, sourceImage: "maison" }, SITE).motifs.join()).toContain("personne non déclarée");
    expect(eligibleSurSite(visuel(), { surSite: true, sourceImage: "photo-williams", personne: "aucune" }, SITE).eligible).toBe(false);
  });
  it("liste des pages : motifs dynamiques et jamais de lien corrigé", () => {
    expect(cheminDansLaListe("/fr/secteurs/avocat")).toBe(true);
    expect(cheminDansLaListe("/fr/secteurs/avocat/audit")).toBe(false);
    expect(cheminDansLaListe("/en/roi")).toBe(false);
    expect(ROUTES_AVEC_INFOGRAPHIES.every((r) => r.startsWith("/fr/"))).toBe(true);
  });
});

describe("St-1 lot d'import : champs facultatifs rétrocompatibles", () => {
  const ligne = { titre: "Agent IA pour comptable", description: "Cinq étapes pour préparer un agent conversationnel.", url: "https://axion-ia.com/fr/roi", tableau: "T", texteAlternatif: ALT, contenuIA: true, image: "a.png" };
  it("un lot sans déclaration ne change pas (pas de clé declarations)", () => {
    const r = lireLotEpingles(JSON.stringify({ version: 1, epingles: [ligne] }), SITE);
    expect(r.ok && "declarations" in r).toBe(false);
  });
  it("lit surSite, sourceImage, personne ; refuse une valeur inconnue", () => {
    const r = lireLotEpingles(JSON.stringify({ version: 1, surSite: "infographie-sans-personne", sourceImage: "maison", personne: "aucune", epingles: [ligne] }), SITE);
    expect(r.ok && r.declarations).toEqual({ surSite: "infographie-sans-personne", sourceImage: "maison", personne: "aucune" });
    expect(lireLotEpingles(JSON.stringify({ version: 1, personne: "client", epingles: [ligne] }), SITE).ok).toBe(false);
    expect(lireLotEpingles(JSON.stringify({ version: 1, sourceImage: { genre: "unsplash" }, epingles: [ligne] }), SITE).ok).toBe(false);
  });
});

describe("St-1 contrôle avant départ et interrupteur", () => {
  const base = { reseau: "pinterest", page: { etat: "incertaine", raison: "test" } as const, maintenant: "2026-12-02T10:00:00Z" };
  it("alt < 80 pour le site : avertissement (règle 20), jamais bloquant à lui seul", () => {
    const e = { titre: "Agent IA pour comptable", texteAlternatif: "court", lien: "https://axion-ia.com/fr/roi", surSite: true };
    const r = controlerEpingleAvantDepart({ ...base, epingle: e });
    expect(r.avertissements.some((c) => c.regle === 20)).toBe(true);
    expect(r.bloquants.some((c) => c.regle === 20)).toBe(false);
    expect(controlerEpingleAvantDepart({ ...base, epingle: { ...e, surSite: false } }).avertissements.some((c) => c.regle === 20)).toBe(false);
  });
  it("interrupteur déclaré, éteint par défaut", () => {
    const def = INTERRUPTEURS_PUBLICATION.find((i) => i.cle === "publication.infographies_site_actif")!;
    expect(CLE_INFOGRAPHIES_SITE_ACTIF).toBe(def.cle);
    expect(interrupteurAllume(def, undefined)).toBe(false);
    expect(interrupteurAllume(def, true)).toBe(true);
  });
});
