/**
 * Câblage du contrôle avant départ chez un appelant RÉEL (validation automatique du calendrier, dépôts en mémoire) :
 * sans l'injection par défaut de `controlerEpingle`, rien ne serait contrôlé. Règle 9 : « autres » vient des dépôts,
 * seuls les créneaux validés/programmés comptent, plus les envoyés de la même semaine ISO. La page est simulée (aucun réseau).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { depots, reinitialiserDepots } from "@/donnees/memoire";
import { ecrireParametre } from "@/services/_commun";
import { CLE_VALIDATION_AUTO } from "@/domaine/interrupteurs/registre";
import { validerAutomatiquementCreneaux } from "@/services/validation-auto-calendrier";
import { controlerCreneauEpingle } from "@/services/epingles/controle-epingle-depart";

const lecture = vi.hoisted(() => ({ html: "" }));
vi.mock("@/services/epingles/lecture-page-cible", () => ({
  lirePageCible: async () => ({ etat: "lue", statut: 200, redirigee: false, html: lecture.html }),
  lireSitemaps: async () => ({ pages: [], pagesAvecImage: [] }),
}));

const LIEN = "https://axion-ia.com/fr/blog/formation-ia-dirigeants";
const TITRE = "Formation IA 2026 : le guide pour dirigeants de PME";
const ALT = `Visuel vertical bleu et orange montrant un dirigeant devant un tableau de bord, avec le titre ${TITRE} inscrit en grand au centre.`;
const LE = "2026-11-10T08:00:00Z";
const MAINTENANT = "2026-11-20T10:00:00.000Z";
// Lundi 2 → dimanche 8 décembre 2026 : une même semaine ISO.
const SEMAINE = ["2026-12-01T09:00:00Z", "2026-12-02T09:00:00Z", "2026-12-03T09:00:00Z", "2026-12-04T09:00:00Z"];
const html = (robots = "") => `<html><head><title>t</title>${robots}<link rel="canonical" href="${LIEN}"></head><body><main><h1>Formation IA 2026 pour dirigeants</h1><p>${"formation dirigeants entreprise ".repeat(150)}</p></main></body></html>`;

async function visuel(id: string, titre: string, lien = LIEN): Promise<void> {
  await depots().visuels.enregistrer({
    id, famille: "epingle", titre, entree: { type: "session" }, statut: "a_valider", modeTexte: "import", reseaux: ["pinterest"],
    versionSpec: 1, coutCentimes: 0, creeLe: LE, modifieLe: LE,
    epingle: { titre, lien, texteAlternatif: ALT, contenuIA: false, cle: `ep-${id}`, image: { cle: "img", largeur: 1000, hauteur: 1500, mime: "image/png", sha256: "s", taille: 1 } },
  } as never);
}
async function creneau(id: string, visuelId: string, statut: string, heure: string): Promise<void> {
  await depots().creneauxEditoriaux.enregistrer({
    id, jourVise: heure.slice(0, 10), heuresParReseau: { pinterest: heure }, compteCible: "compte-pin-1", visuelId,
    textes: { pinterest: { texte: "Une description complète et conforme.", premierCommentaire: "" } }, statut, decalages: 0,
  } as never);
}
/** Trois autres épingles sur la même page, la même semaine ; la cible est la quatrième. */
async function semaineChargee(statuts: [string, string, string]): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await visuel(`vis_o${i}`, `Autre épingle numéro ${i} sur la formation`);
    await creneau(`cre_o${i}`, `vis_o${i}`, statuts[i], SEMAINE[i]);
  }
  await visuel("vis_cible", TITRE);
  await creneau("cre_cible", "vis_cible", "a_valider", SEMAINE[3]);
}

beforeEach(async () => {
  reinitialiserDepots();
  lecture.html = html();
  await ecrireParametre(CLE_VALIDATION_AUTO, true);
});

describe("validation automatique : le contrôle d'épingle est branché par défaut", () => {
  it("une page en noindex refuse la validation, le créneau reste à valider", async () => {
    lecture.html = html('<meta name="robots" content="noindex">');
    await visuel("vis_cible", TITRE);
    await creneau("cre_cible", "vis_cible", "a_valider", SEMAINE[0]);
    const r = await validerAutomatiquementCreneaux({ maintenant: () => MAINTENANT });
    expect(r.valides).toEqual([]);
    expect(r.erreurs.map((e) => e.raison).join(" ")).toContain("noindex");
    expect((await depots().creneauxEditoriaux.obtenir("cre_cible"))?.statut).toBe("a_valider");
  });
  it("une page conforme se valide", async () => {
    await visuel("vis_cible", TITRE);
    await creneau("cre_cible", "vis_cible", "a_valider", SEMAINE[0]);
    expect((await validerAutomatiquementCreneaux({ maintenant: () => MAINTENANT })).valides).toEqual(["cre_cible"]);
  });
});

describe("règle 9 : « autres » fourni par les dépôts", () => {
  it("3 autres créneaux validés/programmés la même semaine : la 4e est refusée", async () => {
    await semaineChargee(["valide", "programme", "valide"]);
    const r = await controlerCreneauEpingle("cre_cible");
    expect(r?.bloquants.map((c) => c.regle)).toContain(9);
  });
  it("des propositions non validées ne comptent pas", async () => {
    await semaineChargee(["propose", "a_valider", "valide"]);
    expect((await controlerCreneauEpingle("cre_cible"))?.bloquants.map((c) => c.regle)).not.toContain(9);
  });
  it("les épingles déjà envoyées de la même semaine comptent, même dans le passé", async () => {
    await semaineChargee(["publie", "publie", "valide"]);
    expect((await controlerCreneauEpingle("cre_cible", { maintenant: () => "2026-12-06T10:00:00Z" }))?.bloquants.map((c) => c.regle)).toContain(9);
  });
  it("une épingle publiée une AUTRE semaine du MÊME mois (donc retenue pour les textes) ne bloque pas la règle 9 ; la même semaine, si", async () => {
    // 20 décembre : même mois que la cible (SEMAINE[3] = 4 décembre), autre semaine ISO. Le créneau passe le filtre et entre dans la boucle.
    await visuel("vis_o", TITRE);
    await creneau("cre_o", "vis_o", "publie", "2026-12-20T09:00:00Z");
    await visuel("vis_cible", TITRE);
    await creneau("cre_cible", "vis_cible", "a_valider", SEMAINE[3]);
    expect((await controlerCreneauEpingle("cre_cible"))?.bloquants.map((c) => c.regle)).not.toContain(9);
    await creneau("cre_o", "vis_o", "publie", SEMAINE[0]);
    expect((await controlerCreneauEpingle("cre_cible"))?.bloquants.map((c) => c.regle)).toContain(9);
  });
  it("un créneau validé SANS heure Pinterest compte comme plein : le visuel publié le 20 décembre n'est plus « textes seulement » (règle 9)", async () => {
    await visuel("vis_o", TITRE);
    await creneau("cre_o1", "vis_o", "publie", "2026-12-20T09:00:00Z");
    await depots().creneauxEditoriaux.enregistrer({ id: "cre_o2", jourVise: SEMAINE[0].slice(0, 10), heuresParReseau: {}, compteCible: "compte-pin-1", visuelId: "vis_o", textes: {}, statut: "valide", decalages: 0 } as never);
    await visuel("vis_cible", TITRE);
    await creneau("cre_cible", "vis_cible", "a_valider", SEMAINE[3]);
    expect((await controlerCreneauEpingle("cre_cible"))?.bloquants.map((c) => c.regle)).toContain(9);
  });
  it("un visuel publié une autre semaine ET validé/programmé la même semaine reste soumis à la règle 9, quel que soit l'ordre des créneaux", async () => {
    for (const [ordre, premier, second] of [["publié puis validé", "publie", "valide"], ["validé puis publié", "valide", "publie"]] as const) {
      reinitialiserDepots();
      await visuel("vis_o", TITRE);
      const hPublie = "2026-12-20T09:00:00Z"; // même mois, autre semaine ISO : le créneau entre bien dans la boucle du service
      await creneau("cre_o1", "vis_o", premier, premier === "publie" ? hPublie : SEMAINE[0]);
      await creneau("cre_o2", "vis_o", second, second === "publie" ? hPublie : SEMAINE[0]);
      await visuel("vis_cible", TITRE);
      await creneau("cre_cible", "vis_cible", "a_valider", SEMAINE[3]);
      expect((await controlerCreneauEpingle("cre_cible"))?.bloquants.map((c) => c.regle), ordre).toContain(9);
    }
  });
  it("créneau validé SANS heure Pinterest et créneau publié le 20 décembre : la règle 9 se déclenche dans les DEUX ordres d'insertion", async () => {
    for (const ordre of ["publié puis validé sans heure", "validé sans heure puis publié"]) {
      reinitialiserDepots();
      await visuel("vis_o", TITRE);
      const publie = () => creneau("cre_o1", "vis_o", "publie", "2026-12-20T09:00:00Z");
      const sansHeure = () => depots().creneauxEditoriaux.enregistrer({ id: "cre_o2", jourVise: SEMAINE[0].slice(0, 10), heuresParReseau: {}, compteCible: "compte-pin-1", visuelId: "vis_o", textes: {}, statut: "valide", decalages: 0 } as never);
      if (ordre.startsWith("publié")) { await publie(); await sansHeure(); } else { await sansHeure(); await publie(); }
      await visuel("vis_cible", TITRE);
      await creneau("cre_cible", "vis_cible", "a_valider", SEMAINE[3]);
      expect((await controlerCreneauEpingle("cre_cible"))?.bloquants.map((c) => c.regle), ordre).toContain(9);
    }
  });
  it("un titre déjà pris par un créneau validé bloque, par un créneau proposé non", async () => {
    await visuel("vis_o", TITRE);
    await creneau("cre_o", "vis_o", "valide", SEMAINE[0]);
    await visuel("vis_cible", TITRE);
    await creneau("cre_cible", "vis_cible", "a_valider", SEMAINE[3]);
    expect((await controlerCreneauEpingle("cre_cible"))?.bloquants.map((c) => c.regle)).toContain(9);
    await creneau("cre_o", "vis_o", "propose", SEMAINE[0]);
    expect((await controlerCreneauEpingle("cre_cible"))?.bloquants.map((c) => c.regle)).not.toContain(9);
  });
  it("la validation automatique du 4e créneau est refusée par la règle 9 via l'appelant réel", async () => {
    await semaineChargee(["valide", "programme", "valide"]);
    const r = await validerAutomatiquementCreneaux({ maintenant: () => MAINTENANT });
    expect(r.valides).not.toContain("cre_cible");
    expect(r.erreurs.map((e) => e.raison).join(" ")).toContain("règle 9");
  });
});
