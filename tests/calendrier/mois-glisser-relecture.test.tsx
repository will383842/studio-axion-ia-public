/** D8 (relecture) : en vue Mois, pas de « autre semaine » pour un jour de la grille ; refus de l'heure inexistante ; dépôt sur un jour d'un mois voisin affiché. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PHRASES_REPLANIFICATION, instantVise } from "@/domaine/calendrier/replanification";
import { plageMois } from "@/lib/calendrier-plages";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
vi.mock("@/app/(studio)/calendrier/actions/decaler", () => ({ decalerEntree: vi.fn() }));
vi.mock("@/app/(studio)/calendrier/actions/deplacer", () => ({ deplacerProgrammationAction: vi.fn() }));
vi.mock("@/app/(studio)/calendrier/actions/deplacer-publication-locale", () => ({ deplacerPublicationLocaleAction: vi.fn() }));
vi.mock("@/app/(studio)/calendrier/actions/replanifier", () => ({ replanifierPublicationAction: vi.fn() }));

const { monter, attendre } = await import("../aides/crochets-factices");
const { useChangerDate } = await import("@/components/calendrier/useChangerDate");
type Entree = import("@/components/calendrier/apercu-reseau").EntreeApercu;
type Actions = NonNullable<Parameters<typeof useChangerDate>[0]["actions"]>;

const AUJ = "2026-12-04";
const rep = (heure = "09:30"): Entree => ({ cle: "publication:p1|linkedin", jour: "2026-12-10", reseau: "linkedin", type: "image", etat: "programme", heure, texte: "T", replanifiable: true });
const ok = { ok: true as const, donnees: { message: "" } };

function sonde(entree: Entree, actions: Actions, mois: string) {
  let s!: ReturnType<typeof useChangerDate>;
  const Sonde = () => {
    s = useChangerDate({ entrees: [entree], aujourdhui: AUJ, semaineDu: `${mois}-01`, grille: "mois", actions });
    return null;
  };
  const m = monter(Sonde as never, {});
  m.rendre();
  return { get: () => (m.rendre(), s) };
}

beforeEach(() => vi.clearAllMocks());

describe("vue Mois : dépôts", () => {
  it("un jour de la 3e semaine du mois : pas de phrase « autre semaine »", async () => {
    const replanifier = vi.fn(async (..._a: string[]) => ok);
    const h = sonde(rep(), { replanifier }, "2026-12");
    await h.get().deposer(rep(), "2026-12-24");
    await attendre();
    expect(replanifier).toHaveBeenCalledWith("publication:p1|linkedin", "2026-12-24", "09:30", expect.any(String));
    expect(h.get().retourDepot?.texte ?? "").not.toContain("autre semaine");
  });
  it("un jour d'un mois voisin affiché (2027-01-03) est déposable, sans phrase « autre semaine »", async () => {
    const replanifier = vi.fn(async (..._a: string[]) => ok);
    const h = sonde(rep(), { replanifier }, "2026-12");
    expect(plageMois("2026-12").jours).toContain("2027-01-03");
    await h.get().deposer(rep(), "2027-01-03");
    await attendre();
    expect(replanifier).toHaveBeenCalledWith("publication:p1|linkedin", "2027-01-03", "09:30", expect.any(String));
    expect(h.get().retourDepot?.texte ?? "").not.toContain("autre semaine");
    expect(h.get().deplacements["publication:p1|linkedin"]?.jour).toBe("2027-01-03");
  });
  it("heure inexistante à Paris (02:30 le 2027-03-28) : refus, la puce revient à son jour", async () => {
    expect(instantVise("2027-03-28", "02:30")).toEqual({ ok: false, refus: "heure-inexistante" });
    expect(instantVise("2027-03-28", "09:30").ok).toBe(true);
    const replanifier = vi.fn(async (..._a: string[]) => ({ ok: false as const, message: PHRASES_REPLANIFICATION["heure-inexistante"] }));
    const h = sonde(rep("02:30"), { replanifier }, "2027-03");
    await h.get().deposer(rep("02:30"), "2027-03-28");
    await attendre();
    expect(h.get().retourDepot).toMatchObject({ ton: "alerte", texte: PHRASES_REPLANIFICATION["heure-inexistante"] });
    expect(h.get().deplacements["publication:p1|linkedin"]).toBeUndefined();
  });
});
