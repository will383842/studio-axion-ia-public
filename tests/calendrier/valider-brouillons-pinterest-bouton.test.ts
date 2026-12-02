/**
 * PARTIE 2 du geste « Valider les brouillons Pinterest » : action serveur et bouton du calendrier.
 * Aucun appel réseau, aucun dépôt réel n'est modifié : le service est une doublure et les dépôts restent en mémoire.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const etat = vi.hoisted(() => ({ session: true }));
vi.mock("@/services/auth", () => ({
  exigerSession: vi.fn(async () => {
    if (!etat.session) throw new Error("Session requise");
    return { id: "s1" };
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const service = vi.hoisted(() => vi.fn());
vi.mock("@/services/valider-brouillons-pinterest", () => ({ validerBrouillonsPinterest: service }));

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));

import { revalidatePath } from "next/cache";
import { reinitialiserDepots } from "@/donnees/memoire";
import { validerBrouillonsPinterestAction } from "@/app/(studio)/calendrier/actions/valider-brouillons-pinterest";
import { BoutonValiderBrouillonsPinterest, phraseValidation } from "@/components/calendrier/BoutonValiderBrouillonsPinterest";
import { attendre, monter, texteDe, trouver } from "../aides/crochets-factices";

const RESULTATS = [
  { cle: "pub-validee", etat: "validee" as const, raison: "Légende et image présentes, heure à venir : programmée." },
  { cle: "pub-sans-image", etat: "laissee" as const, raison: "Image absente : rien n'est validé." },
];

beforeEach(() => {
  etat.session = true;
  service.mockReset();
  vi.mocked(revalidatePath).mockReset();
  reinitialiserDepots();
});

describe("action · valider les brouillons Pinterest", () => {
  it("sans session : l'action refuse et le service n'est jamais appelé", async () => {
    etat.session = false;
    await expect(validerBrouillonsPinterestAction()).rejects.toThrow("Session requise");
    expect(service).not.toHaveBeenCalled();
  });

  it("avec une session : appelle le service UNE fois avec les dépôts du Studio, l'heure réelle et la session", async () => {
    service.mockResolvedValue(RESULTATS);

    const r = await validerBrouillonsPinterestAction();

    expect(service).toHaveBeenCalledTimes(1);
    const [depots, options] = service.mock.calls[0] as [{ publications: unknown; visuels: unknown }, { maintenant: string; joursMax: number; validePar: string }];
    expect(depots.publications).toBeDefined();
    expect(depots.visuels).toBeDefined();
    expect(options.joursMax).toBe(7);
    expect(options.validePar).toBe("s1");
    expect(Number.isNaN(Date.parse(options.maintenant))).toBe(false);
    expect(r).toEqual({
      validees: 1,
      laissees: [{ cle: "pub-sans-image", raison: "Image absente : rien n'est validé." }],
    });
    expect(revalidatePath).toHaveBeenCalledWith("/calendrier");
  });
});

describe("bouton · message en français simple", () => {
  it("porte le libellé demandé et n'appelle l'action qu'au clic", async () => {
    const valider = vi.fn(async () => ({ validees: 0, laissees: [] }));
    const m = monter(BoutonValiderBrouillonsPinterest, { valider });
    const bouton = trouver(m.rendre(), (e) => e.type === "button")[0];

    expect(texteDe(bouton)).toContain("Valider les brouillons Pinterest (7 prochains jours)");
    expect(valider).not.toHaveBeenCalled();

    (bouton.props.onClick as () => void)();
    await attendre();
    expect(valider).toHaveBeenCalledTimes(1);
  });

  it("affiche « N épingles validées, M laissées (raison) »", async () => {
    const valider = vi.fn(async () => ({
      validees: 2,
      laissees: [{ cle: "pub-sans-image", raison: "Image absente : rien n'est validé." }],
    }));
    const m = monter(BoutonValiderBrouillonsPinterest, { valider });
    (trouver(m.rendre(), (e) => e.type === "button")[0].props.onClick as () => void)();
    await attendre();

    expect(texteDe(m.rendre())).toContain("2 épingles validées, 1 laissée (Image absente : rien n'est validé).");
  });

  it("rassemble les raisons identiques et dit clairement quand rien n'est laissé", () => {
    expect(phraseValidation({ validees: 1, laissees: [] })).toBe("1 épingle validée, 0 laissée.");
    expect(
      phraseValidation({
        validees: 3,
        laissees: [
          { cle: "a", raison: "Heure passée : rien n'est validé." },
          { cle: "b", raison: "Heure passée : rien n'est validé." },
        ],
      }),
    ).toBe("3 épingles validées, 2 laissées (Heure passée : rien n'est validé).");
  });

  it("une action qui plante affiche une phrase simple et le bouton redevient utilisable", async () => {
    const valider = vi.fn(async () => {
      throw new Error("réseau coupé");
    });
    const m = monter(BoutonValiderBrouillonsPinterest, { valider });
    (trouver(m.rendre(), (e) => e.type === "button")[0].props.onClick as () => void)();
    await attendre();

    expect(texteDe(m.rendre())).toContain("La validation n'a pas pu être faite. Réessayez dans un instant.");
    expect(trouver(m.rendre(), (e) => e.type === "button")[0].props.disabled).toBeFalsy();
  });
});
