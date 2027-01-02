/** X-34 : la règle qui se propose après deux vidéos. Comptée, jamais devinée. Demandes inventées. */
import { describe, expect, it } from "vitest";
import { reglesProposees, type VideoCorrigee } from "@/moteurs/montage-facecam/monteur/apprentissage";

const video = (i: number, plus: Partial<VideoCorrigee> = {}): VideoCorrigee => ({ videoId: `v-${i}`, le: `2026-10-0${i}`, valeurs: {}, choisis: [], demandes: [], ...plus });
const serrees = { valeurs: { rythmeCoupes: "pose" as const }, choisis: ["rythmeCoupes" as const] };
const proposer = (videos: VideoCorrigee[], plus: Partial<Parameters<typeof reglesProposees>[0]> = {}) =>
  reglesProposees({ videos, courant: { rythmeCoupes: "actuel" }, ouverts: ["rythmeCoupes", "profilSon"], refusees: [], habitudes: [], ...plus });

describe("X-34 · les règles proposées", () => {
  it("choisi une fois : rien ; deux fois : proposé, avec le compte", () => {
    expect(proposer([video(1, serrees), video(2)])).toEqual([]);
    const [r] = proposer([video(1, serrees), video(2, serrees), video(3)]);
    expect(r).toMatchObject({ sorte: "reglage", champ: "rythmeCoupes", valeur: { rythmeCoupes: "pose" }, vues: 2 });
    expect(r.phrase).toContain("choisi sur 2 de vos 3 dernières vidéos");
  });
  it("une valeur héritée, un champ fermé ou la règle déjà en vigueur : rien", () => {
    const herite = { valeurs: { rythmeCoupes: "pose" as const }, choisis: [] };
    expect(proposer([video(1, herite), video(2, herite)])).toEqual([]);
    expect(proposer([video(1, serrees), video(2, serrees)], { ouverts: [] })).toEqual([]);
    expect(proposer([video(1, serrees), video(2, serrees)], { courant: { rythmeCoupes: "pose" } })).toEqual([]);
  });
  it("un « Non » est retenu ; une autre valeur reste proposable", () => {
    const [r] = proposer([video(1, serrees), video(2, serrees)]);
    expect(proposer([video(1, serrees), video(2, serrees)], { refusees: [r.id] })).toEqual([]);
    const autre = { valeurs: { rythmeCoupes: "naturel" as const }, choisis: ["rythmeCoupes" as const] };
    expect(proposer([video(1, autre), video(2, autre)], { refusees: [r.id] })).toHaveLength(1);
  });
  it("la même demande dans deux vidéos devient une habitude, une seule fois", () => {
    const videos = [video(2, { demandes: ["Écris les chiffres en gros !"] }), video(1, { demandes: ["écris les chiffres en gros", "écris les chiffres en gros"] })];
    const [r] = proposer(videos);
    expect(r).toMatchObject({ sorte: "habitude", texte: "Écris les chiffres en gros !", vues: 2 });
    expect(proposer(videos.slice(1))).toEqual([]);
    expect(proposer(videos, { habitudes: ["écris les chiffres en gros"] })).toEqual([]);
    expect(proposer(videos, { refusees: [r.id] })).toEqual([]);
  });
  it.each([
    "zoome doucement",
    "mets une musique",
    "mets une carte à 0:32",
    "enlève ce passage",
    "écris Certifexemple en grand",
    "change le décor",
    "agrandis le texte ici",
    "retiens ça pour la suite",
    "enlève le zoom du début",
    "coupe le silence du milieu",
    "raccourcis la fin",
    "supprime l'intro",
    "soigne la conclusion",
    "enlève mon hésitation",
    "remets mon début",
    "change le titre du début",
    "avant",
    "recommence",
    "encore",
    "refais",
    "oui",
    "non",
    "ok",
  ])("« %s » ne devient jamais une règle", (demande) => {
    const videos = [1, 2, 3, 4, 5].map((i) => video(i, { demandes: [demande] }));
    expect(proposer(videos)).toEqual([]);
  });
  it("trois au plus, les plus vues d'abord, les réglages avant les habitudes", () => {
    const tout = { valeurs: { rythmeCoupes: "pose" as const, profilSon: "clair" as const }, choisis: ["rythmeCoupes" as const, "profilSon" as const], demandes: ["texte plus grand", "couleurs plus vives"] };
    const r = proposer([video(1, tout), video(2, tout), video(3, { demandes: ["couleurs plus vives"] })]);
    expect(r.map((x) => [x.sorte, x.vues])).toEqual([["habitude", 3], ["reglage", 2], ["reglage", 2]]);
  });
  it("seules les huit vidéos les plus récentes comptent", () => {
    const videos = [video(0, serrees), video(1, serrees), ...Array.from({ length: 8 }, (_, i) => video(i + 2))];
    expect(proposer(videos)).toEqual([]);
  });
});
