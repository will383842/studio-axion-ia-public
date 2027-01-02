/** D-25b : la durée habituelle d'une retouche, et ce que le fil reçoit du serveur. Dépôts en mémoire. */
import { hash } from "@node-rs/argon2";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { ecrireParametre } = await import("@/services/_commun");
const { attenteHabituelle } = await import("@/domaine/attente-retouche");
const { lireAttenteRetouche } = await import("@/services/attente-retouche");
const { etatChatAction } = await import("@/app/(studio)/face-camera/actions-chat");
import type { Travail, VarianteReseau, Video } from "@/domaine/types";

const MDP = "essai-attente-123";
const H = { creeLe: "2026-10-01T00:00:00.000Z", modifieLe: "2026-10-01T00:00:00.000Z" };
const T0 = Date.parse("2026-12-20T10:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();
const duree = (min: number, rang: number, x: object = {}) => ({ debuteLe: iso(T0 + rang * 86_400_000), termineLe: iso(T0 + rang * 86_400_000 + min * 60_000), ...x });

describe("D-25b · la durée habituelle", () => {
  it("moins de trois retouches : rien", () => {
    expect(attenteHabituelle([duree(5, 0), duree(7, 1)])).toBeNull();
  });

  it("médiane des cinq dernières, sans celle reprise après panne", () => {
    const r = [duree(60, 0), duree(2, 1), duree(4, 2), duree(180, 3, { reprise: { echecs: 1 } }), duree(8, 4), duree(6, 5)];
    // Sans la reprise : 60, 2, 4, 8, 6 (les cinq dernières) ; médiane 6.
    expect(attenteHabituelle(r)).toBe("D'habitude : environ 6 minutes.");
  });

  it("une retouche repartie après une panne ne compte pas, même une fois terminée", () => {
    expect(attenteHabituelle([duree(2, 0), duree(2, 1), duree(2, 2), duree(90, 3, { reprisApresPanne: true }), duree(90, 4, { reprisApresPanne: true }), duree(90, 5, { reprisApresPanne: true })])).toBe("D'habitude : environ 2 minutes.");
  });

  it("moins d'une minute, et une minute au singulier", () => {
    expect(attenteHabituelle([duree(0.5, 0), duree(0.5, 1), duree(0.5, 2)])).toBe("D'habitude : moins d'une minute.");
    expect(attenteHabituelle([duree(1, 0), duree(1, 1), duree(1, 2)])).toBe("D'habitude : environ 1 minute.");
  });

  it("dates absentes ou à l'envers : écartées", () => {
    expect(attenteHabituelle([duree(5, 0), duree(5, 1), duree(-3, 2), { termineLe: iso(T0) }])).toBeNull();
  });
});

beforeAll(async () => {
  process.env.SESSION_SECRET = "s".repeat(48);
  const empreinte = await hash(MDP, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  process.env.STUDIO_PASSWORD_HASH_B64 = Buffer.from(empreinte).toString("base64");
});

const travail = (id: string, min: number, rang: number, x: Partial<Travail> = {}) =>
  depots().travaux.enregistrer({ id, type: "retouche", statut: "termine", fournisseurUtilise: "montage-facecam", ...duree(min, rang), ...H, ...x } as unknown as Travail);

describe("D-25b · le service et le fil", () => {
  beforeEach(async () => {
    reinitialiserDepots();
    reinitialiserRequete();
    await auth.seConnecter(MDP, false);
    await depots().variantes.enregistrer({ id: "var-1", formatId: "facecam", videoId: "vid-1", ...H } as unknown as VarianteReseau);
    await depots().videos.enregistrer({ id: "vid-1", formatId: "facecam", varianteId: "var-1", entrees: {}, ...H } as unknown as Video);
    await depots().videos.enregistrer({ id: "vid-deja", formatId: "facecam", entrees: {}, ...H } as unknown as Video);
    for (const i of [0, 1, 2]) await travail(`t${i}`, 6, i);
  });
  const allumer = async (...cles: string[]) => {
    for (const c of cles) await ecrireParametre(c, true);
  };
  const TROIS = ["facecam.chat.confirmation", "facecam.captures", "facecam.expliquer.ecranEnGrand"];
  const donnees = async (id?: string) => {
    const r = await etatChatAction(id);
    if (!r.ok) throw new Error(r.message);
    return r.donnees;
  };

  it("retouches face caméra terminées des 30 derniers jours seulement", async () => {
    expect(await lireAttenteRetouche(T0 + 3 * 86_400_000)).toBe("D'habitude : environ 6 minutes.");
    expect(await lireAttenteRetouche(T0 + 40 * 86_400_000)).toBeNull();
    await travail("t0", 6, 0, { fournisseurUtilise: "autre-moteur" });
    expect(await lireAttenteRetouche(T0 + 3 * 86_400_000)).toBeNull();
  });

  it("éteint : ni image ni durée, la réponse d'avant", async () => {
    expect(Object.keys(await donnees("vid-1")).sort()).toEqual(["confirmation", "dictee"]);
  });

  it.each(TROIS)("%s seul éteint : pas de bouton", async (eteint) => {
    await allumer(...TROIS.filter((c) => c !== eteint));
    expect((await donnees("vid-1")).joindre).toBeUndefined();
  });

  it("les trois allumés : la version et ses captures ; sans version de script ou sans vidéo : rien", async () => {
    await allumer(...TROIS);
    await allumer(...TROIS);
    expect((await donnees("vid-1")).joindre).toEqual({ varianteId: "var-1", captures: [] });
    expect((await donnees("vid-deja")).joindre).toBeUndefined();
    expect((await donnees()).joindre).toBeUndefined();
  });
});
