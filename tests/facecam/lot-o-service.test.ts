/** LOT-O · D-06 et D-14 côté service : le rôle du choix, les exemples seulement réglage allumé. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const vus = vi.hoisted(() => ({ roles: [] as { id: string; consigne: string }[], entrees: [] as unknown[], exemples: false }));
vi.mock("@/services/modele-facecam", () => ({ roleRegle: async (_n: string, r: { id: string; consigne: string }) => (vus.roles.push(r), r), surveillerCout: async (_n: string, _v: string, r: unknown) => r }));
vi.mock("@/services/depense-claude-video", () => ({ executerRolePourVideo: async (_v: string, _r: unknown, e: unknown) => (vus.entrees.push(e), {}) }));
vi.mock("@/services/facecam-animee", () => ({ reponseRealisateurDe: () => ({ ok: true, donnees: {} }) }));
vi.mock("@/services/reglages-facecam", () => ({ lireReglageFacecam: async (cle: string) => cle === "facecam.animation.exemples" && vus.exemples }));

const { servicesAnimationFacecam } = await import("@/services/animation-facecam");
const { consigneChoix } = await import("@/moteurs/montage-facecam/choix-animations-consigne");
const appeler = () => servicesAnimationFacecam({ videoId: "v" } as never).appeler!({ systeme: "x", message: "m", schema: {} });

describe("le rôle du choix", () => {
  beforeEach(() => {
    vus.roles.length = 0;
    vus.entrees.length = 0;
  });

  it("éteint : la consigne de D-06 ; allumé : avec les exemples ; le message part tel quel", async () => {
    vus.exemples = false;
    await appeler();
    vus.exemples = true;
    await appeler();
    expect(vus.roles.map((r) => r.id)).toEqual(["choix-animations-facecam", "choix-animations-facecam"]);
    expect(vus.roles.map((r) => r.consigne)).toEqual([consigneChoix(), consigneChoix({ exemples: true })]);
    expect(vus.entrees).toEqual([{ contexte: {}, variable: "m" }, { contexte: {}, variable: "m" }]);
  });
});
