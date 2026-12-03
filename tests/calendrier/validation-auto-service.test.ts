/**
 * Service de validation automatique : réglage éteint = rien ne bouge ; allumé = seuls les créneaux complets et conformes
 * sont validés ; une heure passée n'est jamais validée ; idempotent. Dépôts en mémoire, aucun appel.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { depots, reinitialiserDepots } from "@/donnees/memoire";
import { ecrireParametre } from "@/services/_commun";
import { CLE_VALIDATION_AUTO } from "@/domaine/interrupteurs/registre";
import { PAR_VALIDATION_AUTO, validerAutomatiquementCreneaux } from "@/services/validation-auto-calendrier";
import type { CreneauEditorial } from "@/domaine/plan-editorial/types";

const MAINTENANT = "2026-11-20T10:00:00.000Z";
const FUTUR = "2026-12-03T08:00:00.000Z";
const LE = "2026-11-10T08:00:00Z";

async function seedVisuel(lien = "https://axion-ia.fr/blog/ia-pour-les-pme"): Promise<void> {
  await depots().visuels.enregistrer({
    id: "vis_1", famille: "epingle", titre: "Titre", entree: { type: "session" }, statut: "a_valider", modeTexte: "import",
    reseaux: ["pinterest"], versionSpec: 1, coutCentimes: 0, creeLe: LE, modifieLe: LE,
    epingle: {
      titre: "Titre", lien, texteAlternatif: "Alt", contenuIA: false, cle: "ep-1",
      image: { cle: "img", largeur: 1000, hauteur: 1500, mime: "image/png", sha256: "s", taille: 1 },
    },
  } as never);
}

async function seedCreneau(id: string, p: Record<string, unknown> = {}): Promise<void> {
  await depots().creneauxEditoriaux.enregistrer({
    id, jourVise: FUTUR.slice(0, 10), heuresParReseau: { pinterest: FUTUR }, compteCible: "compte-pin-1", visuelId: "vis_1",
    textes: { pinterest: { texte: "Une description complète et conforme.", premierCommentaire: "" } },
    statut: "a_valider", decalages: 0, ...p,
  } as never);
}

/** Ce fichier juge la validation automatique, pas le contrôle SEO (tests/controle-epingle-appelants.test.ts) : aucune lecture de page. */
const SANS_CONTROLE = async () => undefined;

const lire = (id: string): Promise<CreneauEditorial | null> => depots().creneauxEditoriaux.obtenir(id);

beforeEach(() => reinitialiserDepots());

describe("validerAutomatiquementCreneaux", () => {
  it("réglage éteint (défaut) : rien n'est lu ni écrit", async () => {
    await seedVisuel();
    await seedCreneau("c1");
    const lister = vi.fn(async () => depots().creneauxEditoriaux.lister());
    const obtenir = vi.fn(async (id: string) => depots().creneauxEditoriaux.obtenir(id));

    const r = await validerAutomatiquementCreneaux({ lister, obtenir, maintenant: () => MAINTENANT });

    expect(r).toMatchObject({ actif: false, examines: 0, valides: [], refuses: [], erreurs: [] });
    expect(lister).not.toHaveBeenCalled();
    expect(obtenir).not.toHaveBeenCalled();
    const c1 = await lire("c1");
    expect(c1?.statut).toBe("a_valider");
    expect(c1?.valideeLe).toBeUndefined();
    expect(c1?.valideePar).toBeUndefined();
  });

  it("réglage allumé : seuls les créneaux complets et conformes sont validés", async () => {
    await ecrireParametre(CLE_VALIDATION_AUTO, true);
    await seedVisuel();
    await seedCreneau("conforme");
    await seedCreneau("prix", { textes: { pinterest: { texte: "Notre offre à 1490 €.", premierCommentaire: "" } } });
    await seedCreneau("deja-valide", { statut: "valide", valideeLe: "2026-11-01T10:00:00.000Z", valideePar: "fondateur" });
    await seedCreneau("sans-texte", { textes: {} });

    const r = await validerAutomatiquementCreneaux({ maintenant: () => MAINTENANT, controlerEpingle: SANS_CONTROLE });

    expect(r.actif).toBe(true);
    expect(r.valides).toEqual(["conforme"]);
    expect(r.refuses.map((x) => x.creneauId).sort()).toEqual(["prix", "sans-texte"]);

    expect(await lire("conforme")).toMatchObject({ statut: "valide", valideeLe: MAINTENANT, valideePar: PAR_VALIDATION_AUTO });
    expect((await lire("prix"))?.statut).toBe("a_valider");
    expect((await lire("sans-texte"))?.statut).toBe("a_valider");
    expect(await lire("deja-valide")).toMatchObject({ statut: "valide", valideePar: "fondateur" });
  });

  it("heure passée : jamais validée, la raison est dite", async () => {
    await ecrireParametre(CLE_VALIDATION_AUTO, true);
    await seedVisuel();
    await seedCreneau("passee", {
      jourVise: "2026-11-20",
      heuresParReseau: { pinterest: "2026-11-20T08:00:00.000Z" },
    });

    const r = await validerAutomatiquementCreneaux({ maintenant: () => MAINTENANT, controlerEpingle: SANS_CONTROLE });

    expect(r.valides).toEqual([]);
    expect(r.refuses).toEqual([{ creneauId: "passee", raisons: ["Heure passée : elle ne se valide pas seule."] }]);
    expect((await lire("passee"))?.statut).toBe("a_valider");
  });

  it("idempotent : un second passage ne revalide rien et ne change pas l'auteur", async () => {
    await ecrireParametre(CLE_VALIDATION_AUTO, true);
    await seedVisuel();
    await seedCreneau("c1");

    expect((await validerAutomatiquementCreneaux({ maintenant: () => MAINTENANT, controlerEpingle: SANS_CONTROLE })).valides).toEqual(["c1"]);
    const second = await validerAutomatiquementCreneaux({ maintenant: () => MAINTENANT, controlerEpingle: SANS_CONTROLE });

    expect(second.valides).toEqual([]);
    expect(second.examines).toBe(0);
    expect(await lire("c1")).toMatchObject({ statut: "valide", valideeLe: MAINTENANT, valideePar: PAR_VALIDATION_AUTO });
  });

  it("réglage illisible : traité comme éteint", async () => {
    await seedVisuel();
    await seedCreneau("c1");
    const r = await validerAutomatiquementCreneaux({
      lireActif: async () => {
        throw new Error("base illisible");
      },
      maintenant: () => MAINTENANT,
    });
    expect(r.actif).toBe(false);
    expect((await lire("c1"))?.statut).toBe("a_valider");
  });
});
