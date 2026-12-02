/** T8 : les infographies animées sont comptées dans le calendrier (classement, bilan, cible, marque lue sur la publication). */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { CIBLES_FORMAT_DEFAUT, type CiblesFormat } from "@/domaine/cadence/cibles-format";
import { formatDe, TOUS_RESEAUX } from "@/domaine/calendrier/format-editorial";
import { bilanDesEntrees, ciblesDepuisReglages, compteursParCase, rangeesDeCadence } from "@/components/calendrier/rangees-calendrier";
import { entreeDepuisPublication, type PublicationApercu } from "@/components/calendrier/apercu-reseau";
import type { EntreeCarte } from "@/components/calendrier/CarteEntreeCalendrier";

const AUJ = "2026-11-11";
const e = (cle: string, o: Partial<EntreeCarte> = {}): EntreeCarte => ({ cle, jour: AUJ, reseau: "instagram", type: "image", etat: "programme", ...o });
const cibles = (o: Partial<CiblesFormat> = {}): CiblesFormat => ({ ...CIBLES_FORMAT_DEFAUT, infographies: 2, infographiesAnimees: 2, ...o });
const ligne = (entrees: EntreeCarte[], f: "infographie" | "infographie-animee", c = cibles()) => bilanDesEntrees(entrees, c, AUJ).lignes.find((l) => l.format === f);

describe("T8 · classement", () => {
  it("animee === true : infographie animée, quel que soit le type", () => {
    for (const type of ["image", "video", "infographie", "carrousel"] as const) {
      expect(formatDe({ jour: AUJ, reseau: "instagram", type, animee: true })).toBe("infographie-animee");
    }
  });
  it("animée avant le reel et la vidéo longue", () => {
    expect(formatDe({ jour: AUJ, reseau: "instagram", type: "video", ratio: "9:16", dureeSec: 20, animee: true })).toBe("infographie-animee");
  });
  it("story et article gardent la priorité ; animee faux ou absent : inchangé", () => {
    expect(formatDe({ jour: AUJ, reseau: "instagram", type: "image", animee: true, story: true })).toBe("story");
    expect(formatDe({ jour: AUJ, reseau: "linkedin", type: "image", animee: true, article: true })).toBe("article");
    expect(formatDe({ jour: AUJ, reseau: "instagram", type: "infographie", animee: false })).toBe("infographie");
    expect(formatDe({ jour: AUJ, reseau: "instagram", type: "infographie" })).toBe("infographie");
  });
});

describe("T8 · réseaux où l'animée n'est pas permise", () => {
  it("Pinterest, YouTube, YouTube Shorts : format habituel du réseau", () => {
    expect(formatDe({ jour: AUJ, reseau: "pinterest", type: "image", animee: true })).toBe("epingle");
    expect(formatDe({ jour: AUJ, reseau: "youtube", type: "video", animee: true })).toBe("video-longue");
    expect(formatDe({ jour: AUJ, reseau: "youtube-shorts", type: "video", animee: true })).toBe("video-courte");
  });
  it("une épingle animée compte dans épingle/pinterest, pas dans l'animée", () => {
    const entrees = [e("p", { reseau: "pinterest", type: "image", animee: true })];
    const c = cibles({ epinglesPinterest: 7 });
    const b = bilanDesEntrees(entrees, c, AUJ);
    expect(b.lignes.find((l) => l.format === "epingle" && l.reseau === "pinterest")).toMatchObject({ programme: 1 });
    expect(b.lignes.find((l) => l.format === "infographie-animee")).toMatchObject({ programme: 0 });
  });
  it("une épingle animée est acceptée par pinterest-epingles", () => {
    const r = rangeesDeCadence(cibles(), [], ["pinterest"]);
    expect(r.find((x) => x.id === "pinterest-epingles")!.accepte(e("p", { reseau: "pinterest", type: "image", animee: true }))).toBe(true);
  });
});

describe("T8 · bilan et cible", () => {
  it("la cible animée est une ligne du bilan", () => {
    expect(ciblesDepuisReglages(cibles()).find((x) => x.format === "infographie-animee")).toMatchObject({ reseau: TOUS_RESEAUX, parSemaine: 2 });
    expect(ciblesDepuisReglages(cibles({ infographiesAnimees: 0 })).some((x) => x.format === "infographie-animee")).toBe(false);
  });
  it("compte les animées programmées et le manque", () => {
    const entrees = [e("a", { type: "infographie", animee: true }), e("b", { type: "image", animee: true, reseau: "linkedin" })];
    expect(ligne(entrees, "infographie-animee")).toMatchObject({ cible: 2, programme: 2, manque: 0, autorise: true });
    expect(ligne(entrees.slice(0, 1), "infographie-animee")).toMatchObject({ programme: 1, manque: 1 });
  });
  it("pas de double comptage avec l'infographie simple", () => {
    const entrees = [e("s", { type: "infographie" }), e("a", { type: "infographie", animee: true })];
    expect(ligne(entrees, "infographie")).toMatchObject({ programme: 1, manque: 1 });
    expect(ligne(entrees, "infographie-animee")).toMatchObject({ programme: 1, manque: 1 });
  });
  it("une carte « manquée » ou un essai ne compte pas", () => {
    expect(ligne([e("m", { type: "infographie", animee: true, etat: "manquee" }), e("x", { animee: true, etat: "essai" })], "infographie-animee")).toMatchObject({ programme: 0, manque: 2 });
  });
});

describe("T8 · rangées", () => {
  it("une animée tombe dans « Publications » une seule fois (pas de rangée propre)", () => {
    const r = rangeesDeCadence(cibles(), [e("a", { type: "infographie", animee: true }), e("s", { type: "infographie" })], ["instagram"]);
    const pub = r.find((x) => x.id === "instagram-publications")!;
    const anim = e("a", { type: "infographie", animee: true });
    expect(pub.accepte(anim)).toBe(true);
    expect(r.find((x) => x.id === "instagram-reels")!.accepte(anim)).toBe(false);
    const entrees = [anim, e("s", { type: "infographie" })];
    const parCase = compteursParCase(r, [anim]);
    expect(parCase.get(`instagram-publications|${AUJ}`)).toBe(1);
    expect([...parCase.values()].reduce((a, b) => a + b, 0)).toBe(ligne(entrees, "infographie-animee")!.programme);
    expect(r.filter((x) => x.accepte(e("a", { type: "infographie", animee: true }))).length).toBe(1);
  });
});

describe("T8 · la marque remonte de la publication", () => {
  const pub = (o: Partial<PublicationApercu> = {}) => ({ id: "p1", reseau: "instagram", statut: "programmee", date: "2026-11-11T09:00:00.000Z", texte: "t", visuelId: "v1", ...o }) as unknown as PublicationApercu;
  it("animee true remonte ; absent ou faux : absent", () => {
    expect(entreeDepuisPublication(pub({ animee: true })).animee).toBe(true);
    expect(entreeDepuisPublication(pub({ animee: false })).animee).toBeUndefined();
    expect(entreeDepuisPublication(pub()).animee).toBeUndefined();
  });
});

describe("T8 · entreesAvecMedias garde la marque", () => {
  it("une publication animee:true donne une entrée animee === true", async () => {
    const { entreesAvecMedias } = await import("@/app/(studio)/calendrier/charger-medias");
    const [x] = await entreesAvecMedias([{ id: "p1", reseau: "instagram", statut: "programmee", date: "2026-11-11T09:00:00.000Z", texte: "t", animee: true } as unknown as PublicationApercu]);
    expect(x.animee).toBe(true);
  });
});
