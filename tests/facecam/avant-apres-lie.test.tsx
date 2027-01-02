/** C-07 : `AvantApres` branché sur ses actions. Aucun calcul tant que rien n'est demandé à l'écran. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ plancheVisageAction: vi.fn(), garderNiveauVisageAction: vi.fn() }));
vi.mock("@/app/(studio)/videos/actions-planche-visage", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const { AvantApresLie } = await import("@/components/facecam/parcours/AvantApresLie");

describe("C-07 · avant / après posé", () => {
  it("non demandé : un bouton, aucun calcul", () => {
    const html = renderToStaticMarkup(<AvantApresLie videoId="v" numeroStyle={0} />);
    expect(html).toContain("Voir avant / après");
    expect(actions.plancheVisageAction).not.toHaveBeenCalled();
  });
  it("demandé par le style : la préparation s'affiche tout de suite", () => {
    const html = renderToStaticMarkup(<AvantApresLie videoId="v" numeroStyle={0} montrer />);
    expect(html).toContain("Images en préparation");
    expect(html).not.toContain("Voir avant / après");
  });
});
