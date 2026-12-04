/**
 * V1-B · vue Jour : glisser une carte vers une autre heure. Même chemin que « Enregistrer la date » (useChangerDate → replanifier,
 * Zernio suit). Aucun appel réel : l'action est une doublure.
 */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
vi.mock("@/app/(studio)/calendrier/actions/decaler", () => ({ decalerEntree: vi.fn() }));
vi.mock("@/app/(studio)/calendrier/actions/deplacer", () => ({ deplacerProgrammationAction: vi.fn() }));
vi.mock("@/app/(studio)/calendrier/actions/deplacer-publication-locale", () => ({ deplacerPublicationLocaleAction: vi.fn() }));
vi.mock("@/app/(studio)/calendrier/actions/replanifier", () => ({ replanifierPublicationAction: vi.fn(async () => ({ ok: true, donnees: { message: "Déplacée." } })) }));

const { monter, trouver, attendre } = await import("../aides/crochets-factices");
const { replanifierPublicationAction } = await import("@/app/(studio)/calendrier/actions/replanifier");
const { VueJour, heureDeDepot, decisionDepotHeure, heureVoisine } = await import("@/components/calendrier/VueJour");
const { VueJourAvecFiche } = await import("@/components/calendrier/FicheRapatriees");
const { entreeDepuisPublication } = await import("@/components/calendrier/apercu-reseau");
type Entree = import("@/components/calendrier/apercu-reseau").EntreeApercu;

const AUJ = "2026-12-04";
const MAINTENANT = "2026-12-04T08:00:00Z";
const REPLANIFIER = replanifierPublicationAction as unknown as ReturnType<typeof vi.fn>;
const publication = (id: string, sur: Record<string, unknown> = {}) => ({ id, reseau: "linkedin", statut: "programmee", via: "zernio", etatEnvoi: "envoye", idExterne: "ext", date: "2026-12-09T08:35:00Z", texte: "Texte fictif", ...sur });
const glissable: Entree = entreeDepuisPublication(publication("pub_a") as never, MAINTENANT); // 09:35 à Paris
const publiee: Entree = entreeDepuisPublication(publication("pub_b", { statut: "publiee", date: "2026-12-02T08:00:00Z" }) as never, MAINTENANT);

beforeEach(() => vi.clearAllMocks());

describe("V1-B · règles pures", () => {
  it("heureDeDepot garde les minutes d'origine", () => {
    expect(heureDeDepot("09:35", 14)).toBe("14:35");
    expect(heureDeDepot(undefined, 8)).toBe("08:00");
  });
  it("même heure : rien à faire ; heure différente : permis", () => {
    expect(decisionDepotHeure(glissable, 9, AUJ)).toEqual({ ok: false });
    expect(decisionDepotHeure(glissable, 14, AUJ)).toEqual({ ok: true, heure: "14:35" });
  });
  it("une carte publiée ne se dépose nulle part", () => expect(decisionDepotHeure(publiee, 14, AUJ).ok).toBe(false));
  it("heureVoisine : précédente / suivante parmi les heures montrées, sans sortir de la liste", () => {
    expect(heureVoisine([8, 9, 10], 9, 1)).toBe(10);
    expect(heureVoisine([8, 9, 10], 9, -1)).toBe(8);
    expect(heureVoisine([8, 9, 10], 10, 1)).toBeNull();
  });
});

describe("V1-B · rendu", () => {
  const jour = "2026-12-09";
  const html = renderToStaticMarkup(<VueJour jour={jour} aujourdhui={AUJ} entrees={[glissable, publiee]} onDeplacerHeure={() => undefined} />);
  it("chaque heure est une zone de dépôt", () => {
    expect(html).toContain('data-case-heure="08"');
    expect(html).toContain('data-case-heure="14"');
  });
  it("la carte à venir est glissable", () => expect(html).toContain(`data-glissable="${glissable.cle}"`));
  it("sans onDeplacerHeure : rendu d'avant, ni zone ni carte glissable", () => {
    const avant = renderToStaticMarkup(<VueJour jour={jour} aujourdhui={AUJ} entrees={[glissable]} />);
    expect(avant).not.toContain("data-case-heure");
    expect(avant).not.toContain("data-glissable");
  });
});

describe("V1-B · VueJourAvecFiche : même chemin que « Enregistrer la date »", () => {
  it("le dépôt appelle replanifier(cle, jour, heure d'arrivée + minutes d'origine)", async () => {
    const m = monter(VueJourAvecFiche as (p: unknown) => ReactNode, { jour: "2026-12-09", aujourdhui: AUJ, entrees: [glissable] });
    const vue = trouver(m.rendre(), (e) => e.type === VueJour)[0];
    expect(vue.props.onDeplacerHeure).toBeTypeOf("function");
    await (vue.props.onDeplacerHeure as (e: Entree, h: number) => Promise<unknown>)(glissable, 14);
    await attendre?.();
    expect(REPLANIFIER).toHaveBeenCalledTimes(1);
    expect(REPLANIFIER.mock.calls[0].slice(0, 3)).toEqual([glissable.cle, "2026-12-09", "14:35"]);
  });
});
