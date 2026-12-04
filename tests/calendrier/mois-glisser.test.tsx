/** D8 (= G3) : en vue Mois, une publication replanifiable se glisse vers un autre jour ; le geste passe par useChangerDate (aucun nouveau chemin). */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/(studio)/calendrier/actions/decaler", () => ({ decalerEntree: vi.fn() }));
vi.mock("@/app/(studio)/calendrier/actions/deplacer", () => ({ deplacerProgrammationAction: vi.fn() }));
vi.mock("@/app/(studio)/calendrier/actions/deplacer-publication-locale", () => ({ deplacerPublicationLocaleAction: vi.fn() }));
vi.mock("@/app/(studio)/calendrier/actions/replanifier", () => ({ replanifierPublicationAction: vi.fn() }));

const { MoisAvecDeplacement } = await import("@/components/calendrier/MoisAvecDeplacement");
const { entreesDuMois } = await import("@/app/(studio)/calendrier/entrees-mois");
type Entree = import("@/components/calendrier/apercu-reseau").EntreeApercu;

const AUJ = "2026-12-04";
const rep: Entree = { cle: "publication:p1|linkedin", jour: "2026-12-10", reseau: "linkedin", type: "image", etat: "programme", heure: "09:30", texte: "T", replanifiable: true, compteFamille: "marque", compteInitiales: "AI" };
const publiee: Entree = { cle: "publication:p2|linkedin", jour: "2026-12-11", reseau: "linkedin", type: "image", etat: "publie", heure: "10:00", texte: "T" };
const rendre = (entrees: Entree[] = [rep, publiee]) => renderToStaticMarkup(<MoisAvecDeplacement mois="2026-12" aujourdhui={AUJ} entrees={entrees} puces={entrees} suite="&reseaux=linkedin" />);

beforeEach(() => vi.clearAllMocks());

describe("MoisAvecDeplacement (rendu statique)", () => {
  it("une publication replanifiable est glissable (data-glissable) ; une publiée n'a pas de puce glissable", () => {
    const h = rendre();
    expect(h).toContain('data-glissable="publication:p1|linkedin"');
    expect(h).not.toContain('data-glissable="publication:p2|linkedin"');
  });
  it("chaque jour du mois (même d'un mois voisin affiché) est une zone de dépôt", () => {
    const h = rendre();
    expect((h.match(/data-case="/g) ?? []).length).toBeGreaterThanOrEqual(31);
    expect(h).toContain('data-case="*|2026-12-15"');
  });
  it("la puce montre l'heure et la pastille de compte, et ouvre la fiche ; aucun bleu", () => {
    const h = rendre();
    expect(h).toContain("09:30");
    expect(h).toContain("&amp;ouvrir=publication%3Ap1%7Clinkedin");
    expect(h).toContain("reseaux=linkedin");
    expect(h).toContain("AI");
    expect(h).not.toMatch(/blue|bleu/i);
  });
  it("donne la phrase d'aide", () => {
    expect(rendre()).toContain("Glissez une publication sur un autre jour : l&#x27;heure reste la même.");
  });
  it("sans publication replanifiable : le mois d'avant, sans puce", () => {
    const h = rendre([publiee]);
    expect(h).not.toContain("data-glissable");
  });
});

describe("entreesDuMois", () => {
  const pub = (sur: Record<string, unknown>) => ({ id: "p1", reseau: "linkedin", statut: "programmee", via: "manuel", date: "2026-12-10T08:30:00Z", texte: "T", ...sur });
  const calendrier = [
    { jour: "2026-12-10", publications: [pub({}), pub({ id: "p2", statut: "publiee" }), pub({ id: "p3", via: "simulation" })] },
    { jour: "2026-12-11", publications: [pub({ id: "p4", via: "zernio", etatEnvoi: "envoye", idExterne: "z", cleEnvoi: "a".repeat(64), rapatrieeLe: "2026-12-01T00:00:00Z", origineDiffuseur: "studio", date: "2026-12-11T08:30:00Z" })] },
  ];
  const e = entreesDuMois(calendrier as never, { jours: ["2026-12-10", "2026-12-11"] }, new Date("2026-12-04T09:00:00Z"));
  it("passe par entreeDepuisPublication : replanifiable posé pour une locale programmée et pour une rapatriée du Studio", () => {
    expect(e.find((x) => x.cle === "publication:p1|linkedin")?.replanifiable).toBe(true);
    expect(e.find((x) => x.cle === "publication:p4|linkedin")?.replanifiable).toBe(true);
  });
  it("une publiée porte sa raison fixe ; une simulation n'y est pas", () => {
    expect(e.find((x) => x.cle === "publication:p2|linkedin")?.replanifiable).toBeUndefined();
    expect(e.find((x) => x.cle === "publication:p2|linkedin")?.raisonFixe).toBeTruthy();
    expect(e.some((x) => x.cle === "publication:p3|linkedin")).toBe(false);
  });
});

describe("le dépôt passe par useChangerDate (aucun nouveau chemin)", () => {
  it("deposer appelle la doublure replanifier avec (cle, nouveauJour, heure d'origine, clé de formulaire)", async () => {
    vi.resetModules();
    vi.doMock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
    const { monter, attendre } = await import("../aides/crochets-factices");
    const { useChangerDate } = await import("@/components/calendrier/useChangerDate");
    const replanifier = vi.fn(async (..._a: string[]) => ({ ok: true as const, donnees: { message: "Déplacée." } }));
    let sonde!: ReturnType<typeof useChangerDate>;
    const Sonde = () => {
      sonde = useChangerDate({ entrees: [rep], aujourdhui: AUJ, semaineDu: "2026-12-01", actions: { replanifier } });
      return null;
    };
    monter(Sonde as never, {}).rendre();
    await sonde.deposer(rep, "2026-12-12");
    await attendre();
    expect(replanifier).toHaveBeenCalledTimes(1);
    expect(replanifier.mock.calls[0]).toEqual([rep.cle, "2026-12-12", "09:30", expect.any(String)]);
    vi.doUnmock("react");
  });

  const sonder = async (grille: "mois" | "semaine" | undefined, replanifier: (...a: string[]) => Promise<{ ok: true; donnees: { message?: string } } | { ok: false; message: string }>, jour: string, entree: Entree = rep) => {
    vi.resetModules();
    vi.doMock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
    const { monter, attendre } = await import("../aides/crochets-factices");
    const { useChangerDate } = await import("@/components/calendrier/useChangerDate");
    let sonde!: ReturnType<typeof useChangerDate>;
    const Sonde = () => {
      sonde = useChangerDate({ entrees: [entree], aujourdhui: AUJ, semaineDu: "2026-12-01", ...(grille ? { grille } : {}), actions: { replanifier } });
      return null;
    };
    const m = monter(Sonde as never, {});
    m.rendre();
    await sonde.deposer(entree, jour);
    await attendre();
    m.rendre();
    vi.doUnmock("react");
    return sonde;
  };
  const ok = vi.fn(async (..._a: string[]) => ({ ok: true as const, donnees: { message: "Déplacée." } }));

  it("vue Mois : un dépôt sur un jour de la 3e semaine n'affiche pas « autre semaine »", async () => {
    const s = await sonder("mois", ok, "2026-12-17");
    expect(s.retourDepot?.texte).toBe("Déplacée.");
    expect(s.retourDepot?.texte).not.toContain("autre semaine");
  });
  it("vue Mois : un dépôt sur un jour d'un mois voisin affiché (2027-01-02) passe aussi, sans la phrase", async () => {
    const s = await sonder("mois", ok, "2027-01-02");
    expect(ok).toHaveBeenLastCalledWith(rep.cle, "2027-01-02", "09:30", expect.any(String));
    expect(s.retourDepot?.texte).not.toContain("autre semaine");
  });
  it("vue Semaine : la phrase « autre semaine » reste donnée", async () => {
    const s = await sonder(undefined, ok, "2026-12-17");
    expect(s.retourDepot?.texte).toContain("autre semaine");
  });
  it("vue Mois : 02:30 le 2027-03-28 (heure inexistante à Paris) est refusé avec sa phrase, la puce revient", async () => {
    const refus = vi.fn(async (..._a: string[]) => ({ ok: false as const, message: "Cette heure n'existe pas à Paris ce jour-là (changement d'heure) : choisissez une autre heure." }));
    const e: Entree = { ...rep, heure: "02:30" };
    const s = await sonder("mois", refus, "2027-03-28", e);
    expect(refus).toHaveBeenCalledWith(e.cle, "2027-03-28", "02:30", expect.any(String));
    expect(s.retourDepot?.ton).toBe("alerte");
    expect(s.retourDepot?.texte).toContain("n'existe pas à Paris");
    expect(s.deplacements[e.cle]).toBeUndefined();
  });
  it("vue Mois : 09:30 vers le 2027-03-28 (changement d'heure) garde l'heure d'origine", async () => {
    const s = await sonder("mois", ok, "2027-03-28");
    expect(ok).toHaveBeenLastCalledWith(rep.cle, "2027-03-28", "09:30", expect.any(String));
    expect(s.deplacements[rep.cle]).toEqual({ jour: "2027-03-28", heure: "09:30" });
  });
});
