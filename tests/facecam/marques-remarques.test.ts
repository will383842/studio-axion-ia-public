/** X-19c : les marques sous la vidéo et le magasin du lecteur. PUR, sans DOM. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LecteurVideo } from "@/components/ui/LecteurVideo";
import { marques } from "@/domaine/marques-remarques";
import { allerAuTemps, enregistrerLecteur, lireTemps, mettreEnPause, publierDuree, publierTemps } from "@/components/videos/tempsLecture";

const r = (id: string, sec: number) => ({ id, place: { sec } });

describe("X-19c · les marques", () => {
  it("390 px, 60 s, remarques à 10 et 12 s : une seule marque de deux", () => {
    expect(marques([r("b", 12), r("a", 10)], 60, 390)).toEqual([{ ids: ["a", "b"], sec: 10, pct: (10 / 60) * 100 }]);
  });

  it("à 44 px ou plus, deux marques", () => {
    expect(marques([r("a", 10), r("b", 20)], 60, 390)).toHaveLength(2);
  });

  it("la marque est à `place`, jamais à l'ancien instant", () => {
    expect(marques([{ id: "a", place: { sec: 35 }, dansMontageSec: 40 } as never], 60, 390)[0].sec).toBe(35);
  });

  it("une remarque coupée n'a pas de marque", () => {
    expect(marques([{ id: "a", place: { retire: true } }], 60, 390)).toEqual([]);
  });

  it.each([0, Infinity, NaN, -1])("durée %s : aucune marque", (duree) => {
    expect(marques([r("a", 10)], duree, 390)).toEqual([]);
  });

  it("après la fin, ou instant illisible : aucune marque hors de la barre", () => {
    expect(marques([r("a", 75), r("b", NaN), r("c", -3)], 60, 390)).toEqual([]);
    expect(marques([r("a", 60.2)], 60, 390)[0].pct).toBe(100);
  });
});

describe("X-19c · le magasin du lecteur", () => {
  it("pause, instant sans abonnement ; un lecteur neuf repart de zéro", () => {
    const pause = vi.fn();
    const aller = vi.fn();
    enregistrerLecteur(aller, pause);
    publierTemps(12.4);
    expect(lireTemps()).toBe(12.4);
    mettreEnPause();
    expect(pause).toHaveBeenCalledTimes(1);
    allerAuTemps(30);
    expect([aller.mock.calls[0][0], lireTemps()]).toEqual([30, 30]);
    publierDuree(60);
    enregistrerLecteur(aller);
    expect(lireTemps()).toBe(0);
    mettreEnPause();
    expect(pause).toHaveBeenCalledTimes(1);
  });
});

describe("X-19c · les autres vidéos", () => {
  it("le HTML du lecteur est le même avec ou sans les nouvelles propriétés", () => {
    const rendre = (x: object) => renderToStaticMarkup(createElement(LecteurVideo, { src: "/v.mp4", titre: "V", ...x }));
    expect(rendre({ onPret: () => undefined, onDuree: () => undefined })).toBe(rendre({}));
  });
});
