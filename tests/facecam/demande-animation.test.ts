/** Fiche A-09a : la demande de rendu des animations, fabriquée à partir du bloc et des mots montés. Pure. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as animation from "@/domaine/facecam-animation";
import type { ElementV4Plan } from "@/domaine/facecam-animee/plan";
import { empreinteScene, type SceneInventee } from "@/domaine/scene-inventee";
import type { MotHorodate } from "@/domaine/types";
import { demandeAnimation, type EntreeDemandeAnimation } from "@/moteurs/montage-facecam/demande-animation";

vi.mock("@/domaine/facecam-animation", async (importer) => {
  const vrai = await importer<typeof animation>();
  return { ...vrai, versTemps: vi.fn(vrai.versTemps) };
});

const MOTS: MotHorodate[] = Array.from({ length: 10 }, (_, i) => ({ mot: `m${i}`, debutSec: i * 0.5, finSec: i * 0.5 + 0.4 }));
const BLOC = animation.depuisElements([{ id: "Chrono", debut: 1, fin: 2.4 }], MOTS, { moteur: "plaquettes-v4", niveau: "equilibre", numeroStyle: 1 });
const ENTREE: EntreeDemandeAnimation = { allume: true, bloc: BLOC, mots: MOTS, pisteCle: "studio/essai/piste.mov", dureeSec: 5, cadence: 30, ratio: "9:16" };

beforeEach(() => {
  vi.mocked(animation.versTemps).mockClear();
});

describe("A-09a · demande d'animation", () => {
  it("réglage éteint : rien, et rien n'est calculé", () => {
    expect(demandeAnimation({ ...ENTREE, allume: false })).toEqual({ rien: "eteint" });
    expect(animation.versTemps).not.toHaveBeenCalled();
  });

  it("allumé : la piste seule en lecture, les plaquettes en secondes de la vidéo montée", () => {
    const mots = MOTS.map((m) => ({ ...m, debutSec: m.debutSec + 1, finSec: m.finSec + 1 }));
    expect(demandeAnimation({ ...ENTREE, mots })).toEqual({
      demande: {
        operation: "facecam-animation",
        file: "longue",
        lectures: { piste: "studio/essai/piste.mov" },
        parametres: { dureeSec: 5, cadence: 30, largeur: 1080, hauteur: 1920, plan: { elementsV4: [{ id: "Chrono", debut: 2, fin: 3.4, motIndex: 2 }] } },
      },
    });
  });

  it("25 images par seconde, autre format, aucune animation : rien, avec la raison", () => {
    expect(demandeAnimation({ ...ENTREE, cadence: 25 })).toEqual({ rien: "cadence" });
    expect(demandeAnimation({ ...ENTREE, ratio: "2:1" as never })).toEqual({ rien: "format" });
    // A-10b : chaque format part à sa taille.
    expect(demandeAnimation({ ...ENTREE, ratio: "1:1" })).toMatchObject({ demande: { parametres: { largeur: 1080, hauteur: 1080 } } });
    expect(demandeAnimation({ ...ENTREE, bloc: null })).toEqual({ rien: "sans-animation" });
    expect(demandeAnimation({ ...ENTREE, bloc: { ...BLOC, plaquettes: [] } })).toEqual({ rien: "sans-animation" });
    expect(demandeAnimation({ ...ENTREE, mots: [] })).toEqual({ rien: "sans-animation" });
  });

  it("D-11 : les animations de la face caméra sont toujours demandées muettes", () => {
    const parametres = (demandeAnimation({ ...ENTREE, bruitages: true } as EntreeDemandeAnimation) as { demande: { parametres: Record<string, unknown> } }).demande.parametres;
    expect(parametres).not.toHaveProperty("bruitages");
  });

  const CAPTURES = [{ id: "cap_1", cle: "studio/essai/c.png", largeur: 800, hauteur: 600, zone: { x: 0, y: 0, l: 0.5, h: 0.5 } }];
  const AVEC = animation.depuisElements(
    [{ id: "Chrono", debut: 1, fin: 2.4 }, { id: "capture-inclinee", debut: 2.5, fin: 4.5, medias: ["capture/cap_1"] }],
    MOTS,
    { moteur: "plaquettes-v4", niveau: "equilibre", numeroStyle: 1 },
  );
  const lue = (e: Partial<EntreeDemandeAnimation>) => demandeAnimation({ ...ENTREE, bloc: AVEC, ...e }) as unknown as { demande: { lectures: Record<string, string>; parametres: { plan: { elementsV4: Record<string, unknown>[] } } } };

  it("D-10 : une lecture par capture, nommée d'après l'identifiant, avec sa taille et sa zone", () => {
    const { demande } = lue({ captures: CAPTURES });
    expect(demande.lectures).toEqual({ piste: ENTREE.pisteCle, "capture:cap_1.png": "studio/essai/c.png" });
    expect(demande.parametres.plan.elementsV4[1]).toMatchObject({ medias: ["capture-cap_1.png"], capture: { largeur: 800, hauteur: 600, zone: { x: 0, y: 0, l: 0.5, h: 0.5 } } });
  });

  it("D-10 : capture retirée, type inconnu ou capacité absente : la plaquette ne part pas, le reste reste", () => {
    for (const captures of [undefined, [], [{ ...CAPTURES[0]!, cle: "studio/essai/c.gif" }], [{ ...CAPTURES[0]!, id: "../x" }]]) {
      const { demande } = lue({ captures });
      expect(demande.lectures).toEqual({ piste: ENTREE.pisteCle });
      expect(demande.parametres.plan.elementsV4.map((e) => e.id)).toEqual(["Chrono"]);
    }
  });

  it("D-10 : il ne reste rien à poser : aucune demande", () => {
    const seule = { ...AVEC, plaquettes: [AVEC.plaquettes[1]!] };
    expect(demandeAnimation({ ...ENTREE, bloc: seule })).toEqual({ rien: "sans-animation" });
  });
});

describe("D-16b · la porte du rendu : aucune scène sans son « oui »", () => {
  const scene: SceneInventee = {
    version: 1,
    pieces: [
      { id: "a", sorte: "mots", texte: "m2", case: { x: 0, y: 0, l: 3, h: 1 }, quand: 0, depuis: "place" },
      { id: "b", sorte: "icone", icone: "doc", case: { x: 3, y: 0, l: 1, h: 1 }, quand: 1, depuis: "bas" },
    ],
    gestes: [{ type: "barrer", piece: "a", quand: 1 }],
  };
  const autre: SceneInventee = { ...scene, gestes: [{ type: "barrer", piece: "b", quand: 1 }] };
  const oui = (s: SceneInventee) => ({ le: "2027-01-02", empreinte: empreinteScene(s) });
  const pose = (debut: number, extra: object) => ({ id: "scene-inventee", debut, fin: debut + 1.5, instants: [debut, debut + 0.5], ...extra });
  const rendus = (...elements: object[]) => {
    const bloc = animation.depuisElements([{ id: "Chrono", debut: 0, fin: 0.9 }, ...(elements as ElementV4Plan[])], MOTS, { moteur: "plaquettes-v4", niveau: "dynamique", numeroStyle: 1 });
<<<<<<< HEAD
    const r = demandeAnimation({ ...ENTREE, bloc }) as unknown as { demande: { parametres: { plan: { elementsV4: Record<string, unknown>[] } } } };
=======
    const r = demandeAnimation({ ...ENTREE, bloc }) as { demande: { parametres: { plan: { elementsV4: Record<string, unknown>[] } } } };
>>>>>>> origin/master
    return r.demande.parametres.plan.elementsV4;
  };

  it("acceptée : elle part, avec sa scène et sans l'accord", () => {
    const [, s] = rendus(pose(1, { scene, accord: oui(scene) }));
    expect(s).toMatchObject({ id: "scene-inventee", scene });
    expect(s).not.toHaveProperty("accord");
  });

  it("sans accord, accord d'une autre scène, scène changée après : absente", () => {
    for (const extra of [{ scene }, { scene, accord: oui(autre) }, { scene: autre, accord: oui(scene) }, { scene: {}, accord: oui(scene) }])
      expect(rendus(pose(1, extra)).map((e) => e.id)).toEqual(["Chrono"]);
  });

  it("deux scènes : la première acceptée part, l'autre non", () => {
    const r = rendus(pose(1, { scene }), pose(2, { scene, accord: oui(scene) }), pose(3.5, { scene: autre, accord: oui(autre) }));
    expect(r.map((e) => e.id)).toEqual(["Chrono", "scene-inventee"]);
    expect(r[1]).toMatchObject({ debut: 2 });
  });

  it("un bloc sans scène : demande identique à l'octet", () => {
    expect(JSON.stringify(rendus())).toBe(JSON.stringify(animation.versTemps(animation.depuisElements([{ id: "Chrono", debut: 0, fin: 0.9 }], MOTS, { moteur: "plaquettes-v4", niveau: "dynamique", numeroStyle: 1 }), MOTS)));
  });
});
