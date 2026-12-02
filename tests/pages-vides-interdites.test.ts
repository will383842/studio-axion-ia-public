/** Pages du site presque vides : refusées comme lien d'épingle (envoi, import de lot, aperçu). Données : domaine exemple.fr. */
import { describe, expect, it } from "vitest";
import { lienPageVide, MESSAGE_PAGE_VIDE } from "@/fournisseurs/publication/liens-du-site";
import { corpsPostZernio, type DemandeZernio } from "@/fournisseurs/publication/zernio-corps";
import { schemaEpingle } from "@/domaine/epingles/format-lot";
import { limitesEpingle } from "@/domaine/epingles/apercu";

const DOMAINE = "exemple.fr";
const PRESTATIONS = ["audit", "implementation", "un-a-un", "sites-web-augmentes", "interventions-formations"];
const SECTEURS = ["sante_medecine", "industrie_logistique"];
const UTM = "?utm_source=pinterest&utm_medium=social&utm_campaign=x";
const refusees = SECTEURS.flatMap((s) => PRESTATIONS.flatMap((p) => [`https://exemple.fr/fr/secteurs/${s}/${p}`, `https://exemple.fr/fr/secteurs/${s}/${p}${UTM}`, `https://exemple.fr/en/secteurs/${s}/${p}/`]));
const acceptees = [
  "https://exemple.fr/fr/secteurs/sante_medecine",
  `https://exemple.fr/fr/secteurs/sante_medecine${UTM}`,
  "https://exemple.fr/fr/articles/un-article",
  "https://exemple.fr/fr/implementation/documents",
  "https://exemple.fr/fr/formations/ia",
];

const demande = (lien: string): DemandeZernio => ({
  reseau: "pinterest", texte: "Description d'exemple", date: "2026-11-05T10:00:00Z", fichierCle: "https://exemple.test/a.png", cible: "acc:pin:111", cleEnvoi: "c".repeat(64),
  images: [{ url: "https://exemple.test/a.png", texteAlternatif: "Une photo" }], epingle: { titre: "Titre d'exemple", lien },
});
const corps = (lien: string) => corpsPostZernio(demande(lien), { maintenant: Date.parse("2026-11-01T08:00:00Z"), domaineSite: DOMAINE });
const ligne = (url: string) => ({ titre: "Titre", description: "Description", motCle: "mot clé", url, tableau: "T", texteAlternatif: "Alt", contenuIA: false, image: "a.png" });

describe("pages du site presque vides", () => {
  it("5 prestations x 2 secteurs, avec utm et en/ : refusées", () => {
    expect(refusees).toHaveLength(30);
    for (const l of refusees) expect(lienPageVide(l), l).toBe(true);
  });
  it("page secteur, article, implementation/documents : acceptées", () => {
    for (const l of acceptees) expect(lienPageVide(l), l).toBe(false);
  });
  it("envoi Pinterest : refus en français avant le réseau", () => {
    for (const l of refusees) expect(() => corps(l), l).toThrow(/presque vide/);
    for (const l of acceptees) expect(() => corps(l), l).not.toThrow();
  });
  it("import de lot : la ligne est refusée", () => {
    const s = schemaEpingle(DOMAINE);
    for (const l of refusees) {
      const r = s.safeParse(ligne(l));
      expect(r.success, l).toBe(false);
      expect(JSON.stringify(r.error?.issues)).toContain("presque vide");
    }
    for (const l of acceptees) expect(s.safeParse(ligne(l)).success, l).toBe(true);
  });
  it("aperçu du planificateur : problème signalé", () => {
    const c = { titre: "T", description: "D", texteAlternatif: "A", domaine: DOMAINE };
    for (const l of refusees) expect(limitesEpingle({ ...c, lien: l }).map((p) => p.phrase), l).toContain(MESSAGE_PAGE_VIDE);
    for (const l of acceptees) expect(limitesEpingle({ ...c, lien: l }), l).toEqual([]);
  });
});
