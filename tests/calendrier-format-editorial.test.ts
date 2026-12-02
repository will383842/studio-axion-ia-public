import { describe, expect, it } from "vitest";
import { bilanSemaine, formatAutorise, formatDe, joursAttendus, RESEAUX_PAR_FORMAT, type EntreeFormat } from "@/domaine/calendrier/format-editorial";

const e = (o: Partial<EntreeFormat> = {}): EntreeFormat => ({ jour: "2026-12-02", reseau: "instagram", type: "video", ...o });

describe("formatDe", () => {
  it("story d'abord, même sur Pinterest", () => {
    expect(formatDe(e({ story: true }))).toBe("story");
    expect(formatDe(e({ story: true, reseau: "pinterest", type: "image" }))).toBe("story");
  });
  it("image sur Pinterest : épingle", () => expect(formatDe(e({ reseau: "pinterest", type: "image" }))).toBe("epingle"));
  it("infographie, animée ou non", () => {
    expect(formatDe(e({ type: "infographie" }))).toBe("infographie");
    expect(formatDe(e({ type: "infographie", animee: true }))).toBe("infographie-animee");
  });
  it("animée : vidéo 9:16 de 30 s = infographie animée (avant le reel)", () => expect(formatDe(e({ animee: true, ratio: "9:16", dureeSec: 30 }))).toBe("infographie-animee"));
  it("animée + infographie = infographie animée", () => expect(formatDe(e({ type: "infographie", animee: true }))).toBe("infographie-animee"));
  it("champ animee absent ou faux : résultat inchangé", () => {
    expect(formatDe(e({ ratio: "9:16", dureeSec: 30 }))).toBe("reel");
    expect(formatDe(e({ ratio: "9:16", dureeSec: 30, animee: false }))).toBe("reel");
    expect(formatDe(e({ type: "infographie" }))).toBe("infographie");
  });
  it("story + animée = story", () => expect(formatDe(e({ story: true, animee: true, type: "infographie" }))).toBe("story"));
  it("carrousel", () => expect(formatDe(e({ type: "carrousel", reseau: "linkedin" }))).toBe("carrousel"));
  it("reel : 9:16 avec durée", () => expect(formatDe(e({ ratio: "9:16", dureeSec: 30 }))).toBe("reel"));
  it("9:16 sans durée ou autre ratio : vidéo longue", () => {
    expect(formatDe(e({ ratio: "9:16" }))).toBe("video-longue");
    expect(formatDe(e({ ratio: "16:9", dureeSec: 30 }))).toBe("video-longue");
    expect(formatDe(e({ ratio: "9:16", dureeSec: 0 }))).toBe("video-longue");
  });
  it("image hors Pinterest : post sur LinkedIn, Instagram, Facebook ; ailleurs inconnu, jamais de repli", () => {
    expect(formatDe(e({ type: "image" }))).toBe("post");
    expect(formatDe(e({ type: "image", reseau: "tiktok" }))).toBe("inconnu");
  });
});

describe("matrice", () => {
  it("épingle seulement sur Pinterest", () => {
    expect(formatAutorise("epingle", "pinterest")).toBe(true);
    expect(formatAutorise("epingle", "linkedin")).toBe(false);
  });
  it("« inconnu » n'est permis nulle part ; réseau inconnu refusé", () => {
    expect(RESEAUX_PAR_FORMAT.inconnu).toEqual([]);
    expect(formatAutorise("reel", "mastodon")).toBe(false);
  });
});

describe("joursAttendus", () => {
  it("répartit régulièrement", () => {
    expect(joursAttendus(1)).toEqual([1]);
    expect(joursAttendus(2)).toEqual([1, 4]);
    expect(joursAttendus(3)).toEqual([1, 3, 5]);
    expect(joursAttendus(7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it("0, négatif, illisible : aucune cible ; plafonné à 7", () => {
    expect(joursAttendus(0)).toEqual([]);
    expect(joursAttendus(-2)).toEqual([]);
    expect(joursAttendus(Number.NaN)).toEqual([]);
    expect(joursAttendus(12)).toHaveLength(7);
  });
  it("jours autorisés", () => {
    expect(joursAttendus(2, [2, 4, 6, 6, 9])).toEqual([2, 4]);
    expect(joursAttendus(5, [2, 4])).toEqual([2, 4]);
    expect(joursAttendus(2, [])).toEqual([]);
  });
});

describe("bilanSemaine", () => {
  // Semaine du lundi 30/11 au dimanche 06/12/2026 ; « maintenant » = mercredi 02/12.
  const cible = [{ format: "reel" as const, reseau: "instagram", parSemaine: 3 }];
  const reel = (jour: string, etat?: string) => e({ jour, ratio: "9:16", dureeSec: 20, ...(etat ? { etat } : {}) });

  it("compte programmé et manque", () => {
    const b = bilanSemaine([reel("2026-11-30"), reel("2026-12-04")], cible, "2026-12-02");
    expect(b.lignes[0]).toMatchObject({ cible: 3, programme: 2, manque: 1, autorise: true });
  });
  it("carte « manquee » : manque, pas programmée", () => {
    const b = bilanSemaine([reel("2026-11-30", "manquee"), reel("2026-12-02")], cible, "2026-12-02");
    expect(b.lignes[0]).toMatchObject({ programme: 1, manque: 2 });
    expect(b.lignes[0].joursManques).toEqual(["2026-11-30"]);
  });
  it("semaine vide", () => {
    const b = bilanSemaine([], cible, "2026-12-02");
    expect(b.lignes[0]).toMatchObject({ programme: 0, manque: 3, joursManques: ["2026-11-30"] });
    expect(b.inconnus).toBe(0);
  });
  it("hors semaine ignoré ; le dimanche est dans la semaine du lundi", () => {
    const b = bilanSemaine([reel("2026-11-29"), reel("2026-12-07"), reel("2026-12-06")], cible, "2026-12-02");
    expect(b.lignes[0].programme).toBe(1);
  });
  it("cible 0 : aucun manque", () => {
    const b = bilanSemaine([], [{ format: "reel", reseau: "instagram", parSemaine: 0 }], "2026-12-02");
    expect(b.lignes[0]).toMatchObject({ cible: 0, manque: 0, joursManques: [] });
  });
  it("réseau inconnu pour le format : ligne non autorisée, sans manque", () => {
    const b = bilanSemaine([], [{ format: "reel", reseau: "mastodon", parSemaine: 2 }], "2026-12-02");
    expect(b.lignes[0]).toMatchObject({ autorise: false, manque: 0 });
  });
  it("entrée de format inconnu comptée à part", () => {
    const b = bilanSemaine([e({ type: "image", reseau: "tiktok" })], cible, "2026-12-02");
    expect(b.inconnus).toBe(1);
    expect(b.lignes[0].programme).toBe(0);
  });
  it("jour illisible : erreur franche", () => {
    expect(() => bilanSemaine([], cible, "2026-13-40")).toThrow(RangeError);
  });
});
