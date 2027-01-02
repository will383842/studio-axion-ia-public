/** X-25b : un « oui » sans lecture n'envoie pas l'instant 0. La page répond alors « Où ? » au lieu de poser sur l'ouverture. */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProprietesCarteImageInternet } from "@/components/facecam/parcours/CarteImageInternet";

const m = vi.hoisted(() => ({ temps: 0, carte: null as unknown, repondre: vi.fn(), poser: vi.fn() }));
vi.mock("@/app/(studio)/face-camera/actions-images", () => ({
  imagesDeLaVideoAction: vi.fn(),
  repondreImageAction: m.repondre,
  poserImageAction: m.poser,
}));
vi.mock("@/components/videos/tempsLecture", () => ({ lireTemps: () => m.temps }));
vi.mock("@/components/facecam/parcours/CarteImageInternet", () => ({
  CarteImageInternet: (p: unknown) => {
    m.carte = p;
    return null;
  },
}));

const { CarteImageInternetLie } = await import("@/components/facecam/parcours/CarteImageInternetLie");

function carte(): ProprietesCarteImageInternet {
  renderToStaticMarkup(<CarteImageInternetLie videoId="v" initiales={[]} dans={[]} />);
  return m.carte as ProprietesCarteImageInternet;
}

beforeEach(() => {
  m.repondre.mockReset().mockResolvedValue({ ok: true, donnees: [] });
  m.poser.mockReset().mockResolvedValue({ ok: true, donnees: "" });
});

describe("instant envoyé par la carte", () => {
  it.each([
    [0, undefined],
    [12.5, 12.5],
  ])("lecteur à %s s : « oui » envoie %s", (temps, attendu) => {
    m.temps = temps;
    carte().onRepondre("i", "oui");
    expect(m.repondre).toHaveBeenCalledWith("v", "i", "oui", attendu);
  });

  it.each([
    [0, undefined],
    [12.5, 12.5],
  ])("lecteur à %s s : « la mettre » envoie %s", (temps, attendu) => {
    m.temps = temps;
    carte().onPoser!("i");
    expect(m.poser).toHaveBeenCalledWith("v", "i", attendu);
  });
});
