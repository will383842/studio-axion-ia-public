/** X-48 : le nom du site écrit en entier, plus aucune proposition d'écrire pour une ETI ou un grand groupe. */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { controlerProprietes, largeurTexte, proprietesEcrans } from "@/briques/ecrans-motion";
import { ChoixCible } from "@/components/ciblage/ChoixCible";
import { saisieVide, versFormulaire } from "@/components/formats/cas-concret/ajouter/formulaire-cas";
import { TAILLES, TAILLES_PROPOSEES, taillesProposees } from "@/domaine/ciblage/types";
import { ZONE_PLEINE_IMAGE_CAS_CONCRET, BANDE_SOUS_TITRES_CAS_CONCRET } from "@/formats/cas-concret";
import { SIGNATURE_LIEN } from "@/moteurs/montage-cas-concret/etapes";
import { creerDepuisSujet, type DependancesCarrousels } from "@/visuels/services/carrousels";
import { planLien, type ProprietesLien } from "../studio-rendu/compositions/cas-concret/plans/Lien";
import { EXPEDITEUR, planPileNotifications } from "../studio-rendu/compositions/cas-concret/plans/PileNotifications";
import { EN_TETE_NOTIFICATION, planTelephoneNotification } from "../studio-rendu/compositions/cas-concret/plans/TelephoneNotification";

const lire = (chemin: string) => readFileSync(chemin, "utf8");
const FORMATS = [
  { largeur: 1080, hauteur: 1920 },
  { largeur: 1080, hauteur: 1350 },
  { largeur: 1080, hauteur: 1080 },
  { largeur: 1920, hauteur: 1080 },
];

describe("le nom du site", () => {
  it("les constantes l'écrivent en entier", () => {
    expect(EXPEDITEUR).toBe("Axion-IA.com");
    expect(EN_TETE_NOTIFICATION).toBe("Axion-IA.com · maintenant");
    expect(SIGNATURE_LIEN.replaceAll("*", "")).toBe("Axion-IA.com");
  });

  it("l'en-tête des carrousels, l'ancien format animé et la fin de marque aussi", () => {
    expect(lire("studio-rendu/compositions/visuels/continu/commun/Entete.tsx")).toContain(">Axion-IA.com</span>");
    expect(lire("studio-rendu/compositions/interface-claire/VideoAnimee.tsx")).toContain('notification: "Axion-IA.com"');
    expect(lire("src/moteurs/montage-facecam-animee/realisateur/regles-fixes.ts")).toContain('marque: "Axion-IA.com"');
  });

  it.each(FORMATS)("tient dans les notifications en $largeur × $hauteur", ({ largeur, hauteur }) => {
    const p = { boite: { x: 0, y: 0, largeur: largeur * 0.8, hauteur: hauteur * 0.5 }, t: 2, tVideo: 6, fond: "ivoire" as const, dureeEcran: 3, evenements: [] };
    const { carte } = planTelephoneNotification(p);
    expect(largeurTexte(carte.enTete.texte, "inter-gras", carte.enTete.taille)).toBeLessThanOrEqual(carte.boite.largeur - 2 * carte.marge.x);
    for (const c of planPileNotifications(p).cartes) {
      expect(c.expediteur.texte).toBe("Axion-IA.com");
      expect(largeurTexte(c.expediteur.texte, "inter-gras", c.expediteur.taille)).toBeLessThanOrEqual(c.expediteur.boite.largeur);
    }
  });

  it.each(FORMATS)("la signature tient, jamais coupée, en $largeur × $hauteur", ({ largeur, hauteur }) => {
    const [p] = proprietesEcrans({
      ecrans: [{ id: "e1", fond: "sombre", debutMs: 0, finMs: 3000, evenements: [], type: "lien", titre: "Le lien est en commentaire", lien: "Diagnostic gratuit · lien en commentaire", signature: SIGNATURE_LIEN }],
      captures: {},
      zoneProtegee: { ...ZONE_PLEINE_IMAGE_CAS_CONCRET },
      bandeSousTitres: BANDE_SOUS_TITRES_CAS_CONCRET,
      largeur,
      hauteur,
    });
    const { signature } = planLien(p as ProprietesLien, 74);
    expect(signature.pose.lignes).toEqual(["Axion-IA.com"]);
    expect(signature.pose.tient).toBe(true);
    expect(signature.segments.map((s) => s.texte).join("")).toBe("Axion-IA.com");
    expect(largeurTexte("Axion-IA.com", signature.pose.police, signature.pose.tailleRendue)).toBeLessThanOrEqual(signature.pose.boite.largeur);
    expect(controlerProprietes(p!).filter((x) => x.includes("signature"))).toEqual([]);
  });

});

describe("le public visé", () => {
  const taillesRendues = (valeur?: string) =>
    [...renderToStaticMarkup(createElement(ChoixCible, { niveau: "taille", valeur })).matchAll(/name="cible-taille"[^>]*value="([^"]+)"/g)].map((m) => m[1]);

  it("deux tailles proposées, sans rien retirer à la liste connue", () => {
    expect(TAILLES.map((t) => t.id)).toEqual(["TPE", "PME", "ETI"]);
    expect(TAILLES_PROPOSEES.map((t) => t.id)).toEqual(["TPE", "PME"]);
    expect(taillesRendues()).toEqual(["TPE", "PME"]);
  });

  it("une ETI déjà choisie reste montrée et cochée", () => {
    expect(taillesRendues("ETI")).toEqual(["TPE", "PME", "ETI"]);
    expect(renderToStaticMarkup(createElement(ChoixCible, { niveau: "taille", valeur: "ETI" }))).toMatch(/checked="" value="ETI"|value="ETI" checked=""|checked=""[^>]*value="ETI"/);
    expect(taillesProposees("ETI").map((t) => t.id)).toContain("ETI");
  });

  it("le formulaire de cas suit la même liste et garde la valeur à l'envoi", () => {
    const source = lire("src/components/formats/cas-concret/ajouter/FormulaireCas.tsx");
    expect(source).toContain("taillesProposees(s.taille)");
    expect(source).not.toContain('["TPE", "PME", "ETI"]');
    expect(JSON.stringify(versFormulaire({ ...saisieVide(), taille: "ETI" }))).toContain('"ETI"');
  });

  it("ni la consigne du tableau ni les idées simulées ne proposent une grande entreprise", () => {
    expect(lire("src/services/tableau-scripts/consignes.ts")).toContain("UNE cible : TPE, PME, association ou fédération, une seule");
    expect(lire("src/services/source-idees.ts")).not.toMatch(/ETI de|grand groupe/);
  });
});

describe("le sujet d'un carrousel", () => {
  const deps = { allume: async () => true } as unknown as DependancesCarrousels;
  const refuse = async (sujet: string) => creerDepuisSujet(sujet, deps).then(() => "accepté", (e: { code?: string }) => e.code ?? "passé le contrôle");

  it("la marque écrite seule n'est pas un lien", async () => {
    // Sans dépôt, la création s'arrête APRÈS le contrôle du sujet : tout sauf SUJET_INVALIDE.
    expect(await refuse("Ce que fait Axion-IA.com pour une PME")).not.toBe("SUJET_INVALIDE");
    expect(await refuse("Découvrez Axion-IA.com.")).not.toBe("SUJET_INVALIDE");
  });

  it.each([
    "Voir Axion-IA.com.exemple.invalid",
    "Écrire à Axion-IA.com@exemple.invalid",
    "Voir Axion-IA.com/offre",
    "Écrire à contact@Axion-IA.com",
    "Voir https://Axion-IA.com",
    "Axion-IA.com et exemple.invalid",
  ])("une adresse reste refusée : %s", async (sujet) => {
    expect(await refuse(sujet)).toBe("SUJET_INVALIDE");
  });

  it("le motif de la marque est le même que celui de la publication", () => {
    const motif = (f: string) => lire(f).match(/^const MARQUE_ECRITE = .*$/m)?.[0];
    const attendu = motif("src/generateur/roles/publication.ts");
    expect(motif("src/visuels/services/carrousels.ts")).toBeDefined();
    expect(motif("src/visuels/services/carrousels.ts")).toBe(attendu);
  });
});
