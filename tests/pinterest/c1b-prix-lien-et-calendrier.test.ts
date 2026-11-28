/** C1b · prix refusé dans le lien d'une épingle et dans la modification de son texte au calendrier. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
vi.mock("@/services/auth", () => ({ exigerSession: vi.fn(async () => ({ id: "s1" })) }));

const service = vi.hoisted(() => ({
  modifierTexteProgrammeServeur: vi.fn(async () => ({ ok: true as const, etat: "modifie" as const, message: "Texte modifié.", creneauId: "cre_pin" })),
}));
vi.mock("@/services/deplacer-programmation", async (orig) => {
  const m = await orig<typeof import("@/services/deplacer-programmation")>();
  return { ...m, modifierTexteProgrammeServeur: service.modifierTexteProgrammeServeur };
});

const { schemaEpingle } = await import("@/domaine/epingles/format-lot");
const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const { modifierTexteProgrammeAction } = await import("../../src/app/(studio)/calendrier/actions/deplacer");

const SIGNE_EURO = String.fromCharCode(0x20ac);
const MONTANT = "12" + " " + SIGNE_EURO;
const EURO_ENCODE = encodeURIComponent(SIGNE_EURO); // « %E2%82%AC »
const DOMAINE = "axion-ia.com";
const SCHEMA = schemaEpingle(DOMAINE);
const ligne = (url: string) => ({ titre: "Titre", description: "Description", url, tableau: "Idées", texteAlternatif: "Alt", contenuIA: false, image: "img.png" });
const raisons = (url: string): string[] => {
  const r = SCHEMA.safeParse(ligne(url));
  return r.success ? [] : r.error.issues.map((x) => x.message);
};

beforeEach(() => {
  reinitialiserDepots();
  service.modifierTexteProgrammeServeur.mockClear();
});

describe("C1b · lien d'une épingle : aucun prix, même encodé", () => {
  it("montant dans le chemin refusé ; chemin d'article normal accepté", () => {
    expect(raisons(`https://${DOMAINE}/blog/offre-${encodeURIComponent(MONTANT)}`)).toContain("lien : prix interdit");
    expect(SCHEMA.safeParse(ligne(`https://${DOMAINE}/blog/ia-pour-les-pme`)).success).toBe(true);
  });

  it("montant dans la requête refusé", () => {
    expect(raisons(`https://${DOMAINE}/blog/offre?montant=${encodeURIComponent(MONTANT)}`)).toContain("lien : prix interdit");
  });

  it("signe euro encodé (%E2%82%AC) refusé", () => {
    expect(raisons(`https://${DOMAINE}/blog/offre-12-${EURO_ENCODE}`)).toContain("lien : prix interdit");
  });
});

const LE = "2026-12-01T00:00:00.000Z";

/** Sème une épingle (visuel + créneau) telle qu'elle arrive au calendrier : description dans le créneau, titre et alt dans le visuel. */
async function semerEpingle(o: { creneauId: string; reseau: string; titre?: string; description?: string; texteAlternatif?: string }): Promise<void> {
  const visuelId = `vis_${o.creneauId}`;
  const titre = o.titre ?? "Titre";
  await depots().visuels.enregistrer({
    id: visuelId, famille: "epingle", titre, entree: { type: "session" }, statut: "programme", modeTexte: "import", reseaux: ["pinterest"],
    versionSpec: 1, coutCentimes: 0, creeLe: LE, modifieLe: LE,
    epingle: { titre, lien: `https://${DOMAINE}/blog/ia-pour-les-pme`, texteAlternatif: o.texteAlternatif ?? "Alt", contenuIA: false, cle: "c1", image: { cle: "img", largeur: 1000, hauteur: 1500, mime: "image/png", sha256: "s", taille: 1 } },
  } as never);
  await depots().creneauxEditoriaux.enregistrer({
    id: o.creneauId, jourVise: "2099-01-05", heuresParReseau: { [o.reseau]: "2099-01-05T08:30:00.000Z" }, compteCible: "c", visuelId,
    textes: { [o.reseau]: { texte: o.description ?? "", premierCommentaire: "" } }, statut: "programme", decalages: 0,
  } as never);
}

const modifier = (creneauId: string, reseau: string, texte: string, cleFormulaire: string) =>
  modifierTexteProgrammeAction(`creneau:${creneauId}|${reseau}`, { texte, cleFormulaire });

describe("C1b · modification au calendrier d'une épingle programmée", () => {
  it("prix dans la description refusé ; description sans prix acceptée", async () => {
    await semerEpingle({ creneauId: "cre_pin", reseau: "pinterest", description: "Le texte" });

    const refuse = await modifier("cre_pin", "pinterest", `Offre à ${MONTANT}`, "f-1");
    expect(refuse).toEqual({ ok: false, message: "prix interdit", code: "DEPLACEMENT_REFUSE" });
    expect(service.modifierTexteProgrammeServeur).not.toHaveBeenCalled();

    const accepte = await modifier("cre_pin", "pinterest", "Un texte clair", "f-2");
    expect(accepte.ok).toBe(true);
    expect(service.modifierTexteProgrammeServeur).toHaveBeenCalledTimes(1);
  });

  it("prix dans le titre ou le texte alternatif de l'épingle refusé", async () => {
    await semerEpingle({ creneauId: "cre_titre", reseau: "pinterest", titre: `Titre ${MONTANT}` });
    await semerEpingle({ creneauId: "cre_alt", reseau: "pinterest", texteAlternatif: `Alt ${MONTANT}` });

    expect(await modifier("cre_titre", "pinterest", "Un texte clair", "f-1")).toEqual({ ok: false, message: "prix interdit", code: "DEPLACEMENT_REFUSE" });
    expect(await modifier("cre_alt", "pinterest", "Un texte clair", "f-2")).toEqual({ ok: false, message: "prix interdit", code: "DEPLACEMENT_REFUSE" });
    expect(service.modifierTexteProgrammeServeur).not.toHaveBeenCalled();
  });

  it("autre réseau avec un prix : inchangé, alors qu'une épingle est refusée", async () => {
    await semerEpingle({ creneauId: "cre_pin", reseau: "pinterest", description: "Le texte" });
    await semerEpingle({ creneauId: "cre_li", reseau: "linkedin", description: "Le texte" });

    const pin = await modifier("cre_pin", "pinterest", `Offre à ${MONTANT}`, "f-pin");
    expect(pin).toEqual({ ok: false, message: "prix interdit", code: "DEPLACEMENT_REFUSE" });

    const autre = await modifier("cre_li", "linkedin", `Offre à ${MONTANT}`, "f-li");
    expect(autre.ok).toBe(true);
    expect(service.modifierTexteProgrammeServeur).toHaveBeenCalledTimes(1);
  });
});
