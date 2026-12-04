import { describe, expect, it } from "vitest";
import { ALT_SITE_MIN, cheminDansLaListe, eligibleSurSite, ROUTES_AVEC_INFOGRAPHIES, type DeclarationSite, type VisuelPourSite } from "@/domaine/epingles/eligible-site";
import { lireLotEpingles } from "@/domaine/epingles/format-lot";
import { controlerEpingleAvantDepart } from "@/domaine/epingles/controle-avant-depart";
import { CHEMINS_GRENOBLE_AUTORISES, motsInterditsEnvoiZernio, motsInterditsSite } from "@/domaine/mots-interdits-envoi";
import { readFileSync } from "node:fs";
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
  const unsplash = { genre: "tiers", photographe: "Jeanne Martin", urlPhoto: "https://unsplash.com/photos/abc", licence: "unsplash" } as const;
  it("fond Unsplash (contrat du plan) : crédit « Photo : … / Unsplash · mise en page Axion IA SAS »", () => {
    const ok = eligibleSurSite(visuel(), { surSite: true, sourceImage: unsplash, personne: "aucune" }, SITE);
    expect(ok).toMatchObject({ eligible: true, credit: "Photo : Jeanne Martin / Unsplash · mise en page Axion IA SAS" });
    expect(eligibleSurSite(visuel(), { surSite: true, sourceImage: { ...unsplash, photographe: " " }, personne: "aucune" }, SITE).eligible).toBe(false);
  });
  it("fond Unsplash sans URL de la photo (ou en http) : exclu avec son motif", () => {
    for (const urlPhoto of ["", "  ", "http://unsplash.com/photos/abc"]) {
      const r = eligibleSurSite(visuel(), { surSite: true, sourceImage: { ...unsplash, urlPhoto }, personne: "aucune" }, SITE);
      expect(r.eligible).toBe(false);
      expect(r.motifs).toContain("source Unsplash sans URL de la photo");
    }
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
    expect(refus(visuel({}, { lien: "https://axion-ia.com/fr/roi?page=2" })).motifs.join()).toContain("paramètres");
    expect(refus(visuel({}, { lien: "https://axion-ia.com/fr/roi#haut" })).motifs.join()).toContain("paramètres");
    expect(refus(visuel({}, { lien: "https://axion-ia.com/fr/roi?utm_source=pinterest&ref=x" })).motifs.join()).toContain("paramètres");
    expect(refus(visuel({ famille: "carrousel" })).eligible).toBe(false);
  });
  it("sans déclaration, sans source ou sans personne : reste sur Pinterest", () => {
    expect(eligibleSurSite(visuel(), undefined, SITE).motifs.join()).toContain("non déclaré");
    expect(eligibleSurSite(visuel(), { surSite: true, personne: "aucune" }, SITE).motifs.join()).toContain("source de l'image inconnue");
    expect(eligibleSurSite(visuel(), { surSite: true, sourceImage: "maison" }, SITE).motifs.join()).toContain("personne non déclarée");
    expect(eligibleSurSite(visuel(), { surSite: true, sourceImage: "photo-williams", personne: "aucune" }, SITE).eligible).toBe(false);
  });
  it("un lien avec paramètres utm_* reste éligible (le chemin compte)", () => {
    const r = eligibleSurSite(visuel({}, { lien: "https://axion-ia.com/fr/roi/?utm_source=pinterest&utm_medium=social" }), maison, SITE);
    expect(r).toMatchObject({ eligible: true, chemin: "/fr/roi" });
  });
  it("déclaration contradictoire (infographie-sans-personne + personne williams) : refusée avec motif", () => {
    const r = eligibleSurSite(visuel(), { surSite: "infographie-sans-personne", sourceImage: "photo-williams", personne: "williams" }, SITE);
    expect(r.eligible).toBe(false);
    expect(r.motifs.join()).toContain("déclaration contradictoire");
  });
  it("liste du plan 2.7 : motif de refus sur le site, sans toucher à l'envoi Zernio", () => {
    const r = eligibleSurSite(visuel({}, { texteAlternatif: `${ALT}, une société basée en Estonie` }), maison, SITE);
    expect(r.eligible).toBe(false);
    expect(r.motifs.join()).toContain("texte interdit sur le site : Estonie");
    expect(motsInterditsEnvoiZernio("Une société basée en Estonie, frais de déplacement en plus")).toEqual([]);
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
    expect(r.ok).toBe(true);
    expect("declarations" in r).toBe(false);
  });
  it("lit surSite, sourceImage, personne ; refuse une valeur inconnue", () => {
    const r = lireLotEpingles(JSON.stringify({ version: 1, surSite: "infographie-sans-personne", sourceImage: "maison", personne: "aucune", epingles: [ligne] }), SITE);
    expect(r.ok && r.declarations).toEqual({ surSite: "infographie-sans-personne", sourceImage: "maison", personne: "aucune" });
    expect(lireLotEpingles(JSON.stringify({ version: 1, personne: "client", epingles: [ligne] }), SITE).ok).toBe(false);
    expect(lireLotEpingles(JSON.stringify({ version: 1, sourceImage: { genre: "tiers", photographe: "A" }, epingles: [ligne] }), SITE).ok).toBe(false);
  });
  it("source Unsplash : tiers + photographe + urlPhoto https + licence unsplash, tous obligatoires", () => {
    const src = { genre: "tiers", photographe: "Jeanne Martin", urlPhoto: "https://unsplash.com/photos/abc", licence: "unsplash" };
    const lire = (sourceImage: unknown) => lireLotEpingles(JSON.stringify({ version: 1, surSite: true, sourceImage, personne: "aucune", epingles: [ligne] }), SITE);
    const bon = lire(src);
    expect(bon.ok && bon.declarations?.sourceImage).toEqual(src);
    expect(lire({ ...src, urlPhoto: undefined }).ok).toBe(false);
    expect(lire({ ...src, urlPhoto: "http://unsplash.com/photos/abc" }).ok).toBe(false);
    expect(lire({ ...src, licence: "autre" }).ok).toBe(false);
    expect(lire({ ...src, licence: undefined }).ok).toBe(false);
    expect(lire({ ...src, photographe: "" }).ok).toBe(false);
    expect(lire({ ...src, genre: "unsplash" }).ok).toBe(false);
  });
  it("un lot existant avec surSite false ou personne null reste accepté (traité comme absent)", () => {
    for (const extra of [{ surSite: false }, { personne: null }, { surSite: false, sourceImage: null, personne: null }]) {
      const r = lireLotEpingles(JSON.stringify({ version: 1, ...extra, epingles: [ligne] }), SITE);
      expect(r.ok).toBe(true);
      expect("declarations" in r).toBe(false);
    }
    const mix = lireLotEpingles(JSON.stringify({ version: 1, surSite: false, personne: "aucune", epingles: [ligne] }), SITE);
    expect(mix.ok && mix.declarations).toEqual({ personne: "aucune" });
  });
});

describe("St-1 contrôle avant départ et interrupteur", () => {
  const base = { reseau: "pinterest", page: { etat: "incertaine", raison: "test" } as const, maintenant: "2026-12-02T10:00:00Z" };
  it("alt < 80 : la règle 7 le bloque déjà (la règle 20, redondante, est supprimée)", () => {
    const r = controlerEpingleAvantDepart({ ...base, epingle: { titre: "Agent IA pour comptable", texteAlternatif: "court", lien: "https://axion-ia.com/fr/roi" } });
    expect(r.bloquants.some((c) => c.regle === 7)).toBe(true);
    expect([...r.bloquants, ...r.avertissements].some((c) => c.regle === 20)).toBe(false);
  });
  it("interrupteur déclaré, éteint par défaut", () => {
    const def = INTERRUPTEURS_PUBLICATION.find((i) => i.cle === "publication.infographies_site_actif")!;
    expect(CLE_INFOGRAPHIES_SITE_ACTIF).toBe(def.cle);
    expect(interrupteurAllume(def, undefined)).toBe(false);
    expect(interrupteurAllume(def, true)).toBe(true);
  });
});

describe("St-1 liste partagée des textes interdits (plan 2.7)", () => {
  const fichier = JSON.parse(readFileSync("docs/epingles/contrat/textes-interdits.exemples.json", "utf8")) as { exemples: { texte: string; chemin?: string; interdits: string[] }[] };
  it.each(fichier.exemples.map((e) => [e.texte, e] as const))("exemple : %s", (_t, e) => {
    expect([...motsInterditsSite(e.texte, e.chemin)].sort()).toEqual([...e.interdits].sort());
  });
  it("Grenoble : permis seulement sur la page autorisée", () => {
    (CHEMINS_GRENOBLE_AUTORISES as string[]).push("/fr/page-grenoble-test");
    try {
      expect(motsInterditsSite("Équipe à Grenoble", "/fr/page-grenoble-test")).toEqual([]);
      expect(motsInterditsSite("Équipe à Grenoble", "/fr/roi")).toEqual(["Grenoble"]);
    } finally {
      (CHEMINS_GRENOBLE_AUTORISES as string[]).pop();
    }
  });
  it("accents, casse et trait d'union ne contournent pas la liste ; « ou » seul reste permis", () => {
    expect(motsInterditsSite("FRAIS DE DEPLACEMENTS")).toEqual(["frais de déplacement"]);
    expect(motsInterditsSite("Il y va luimême")).toEqual(["lui-même"]);
    expect(motsInterditsSite("Il y va lui même")).toEqual(["lui-même"]);
    expect(motsInterditsSite("axion ia oü")).toEqual(["OÜ"]);
    expect(motsInterditsSite("OU\u0308 société")).toEqual(["OÜ"]);
    expect(motsInterditsSite("Vous ou votre société ? Les deux.")).toEqual([]);
  });
});

describe("St-2 : table des 301 appliquée au chemin", () => {
  it("une page secteur × prestation redirigée est éligible sur le pilier du secteur", () => {
    const v = visuel({}, { lien: "https://axion-ia.com/fr/secteurs/btp_immobilier/audit?utm_source=pinterest" });
    expect(eligibleSurSite(v, maison, SITE)).toMatchObject({ eligible: true, chemin: "/fr/secteurs/btp_immobilier" });
  });
  it("un secteur ou une prestation hors table : toujours « sans emplacement »", () => {
    expect(eligibleSurSite(visuel({}, { lien: "https://axion-ia.com/fr/secteurs/btp_immobilier/inconnue" }), maison, SITE).motifs.join()).toContain("sans emplacement");
  });
});
