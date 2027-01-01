/** X-21 · La liste des versions à l'écran. Sans DOM : le composant est rendu en texte, ou son arbre est lu. */
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { monter, monterRerendable, texteDe, trouver } from "../aides/crochets-factices";
import { controlerEcran, ECRANS_SUIVIS } from "./garde-contrat-ecran";
import type { LigneVersion, VueVersions } from "@/services/versions-facecam";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
const lecture = vi.fn();
const revenir = vi.fn();
const toutes = vi.fn();
vi.mock("@/app/(studio)/videos/actions-facecam", () => ({
  lectureDeLaVersionAction: (...a: unknown[]) => lecture(...a),
  revenirAVersionAction: (...a: unknown[]) => revenir(...a),
  versionsDeLaVideoAction: (...a: unknown[]) => toutes(...a),
}));

const { ListeVersions } = await import("@/components/facecam/ListeVersions");

const ligne = (numero: number, plus: Partial<LigneVersion> = {}): LigneVersion => ({ id: `v${numero}`, numero, creeLe: "2026-12-01T13:05:00.000Z", choisie: false, refus: null, changements: [`${numero} coupes en plus`], autres: 0, ...plus });
const vue = (plus: Partial<VueVersions> = {}): VueVersions => ({ lignes: [ligne(4, { choisie: true }), ligne(3, { refus: "Cette version n'a pas été terminée." }), ligne(2, { autres: 2 }), ligne(1)], enFabrication: false, publiee: false, ...plus });

type El = ReturnType<typeof trouver>[number];
const boutons = (n: ReactNode) => trouver(n, (e) => e.type === "button");
const bouton = (n: ReactNode, nom: string) => boutons(n).filter((b) => (b.props["aria-label"] ?? texteDe(b)) === nom);
const cliquer = async (b: El) => {
  (b.props.onClick as () => void)();
  await new Promise((r) => setTimeout(r, 0));
};
/** Tout le texte écrit de l'arbre, une ligne par morceau. */
const ecran = (n: ReactNode) => texteDe(n);

function monte(v: VueVersions = vue()) {
  return monter(ListeVersions, { videoId: "vid", vue: v });
}

beforeEach(() => {
  lecture.mockReset().mockResolvedValue({ ok: true, donnees: { adresse: "/media/2.mp4", numero: 2 } });
  revenir.mockReset().mockResolvedValue({ ok: true, donnees: { numero: 2, phrase: "La version 2 est la vidéo choisie." } });
  toutes.mockReset();
});

describe("ListeVersions", () => {
  it("une vue rafraîchie remplace la précédente : la version finie apparaît, la fabrication n'est plus annoncée", async () => {
    const m = monterRerendable(ListeVersions, { videoId: "vid", vue: vue({ enFabrication: true }) });
    m.rendre();
    const neuve = { videoId: "vid", vue: vue({ lignes: [ligne(5, { choisie: true }), ligne(4)] }) };
    m.rendre(neuve);
    let a = m.rendre(neuve);
    expect(ecran(a)).toContain("2 versions");
    await cliquer(bouton(a, "Revenir à la version 4")[0]!);
    a = m.rendre(neuve);
    expect(ecran(a)).toContain("Vos prochaines modifications partiront de la version 4.");
    await cliquer(bouton(a, "Oui, revenir à la version 4")[0]!);
    // La même vue reçue ne défait pas le retour qui vient d'être fait.
    a = m.rendre(neuve);
    expect(bouton(a, "Revenir à la version 5")).toHaveLength(1);
  });
  it("repliée en un nombre ; la choisie est dite ; aucune suppression ni masquage", () => {
    const h = renderToStaticMarkup(<ListeVersions videoId="vid" vue={vue()} />);
    expect(h).toContain("<details");
    expect(h).not.toMatch(/<details[^>]*\sopen/);
    expect(h).toContain("4 versions");
    expect(h).toContain("celle-ci");
    expect(h).toContain("et 2 autres");
    expect(h).not.toMatch(/Supprimer|Effacer|Masquer/);
  });
  it("une version refusée dit sa raison, sans bouton ; la choisie n'a pas de retour", () => {
    const a = monte().rendre();
    expect(ecran(a)).toContain("Cette version n'a pas été terminée.");
    expect(bouton(a, "Revenir à la version 3")).toHaveLength(0);
    expect(bouton(a, "Regarder la version 3")).toHaveLength(0);
    expect(bouton(a, "Revenir à la version 4")).toHaveLength(0);
    expect(bouton(a, "Revenir à la version 2")).toHaveLength(1);
  });
  it("une seule version : aucun bouton de retour", () => {
    const a = monte(vue({ lignes: [ligne(1, { choisie: true })] })).rendre();
    expect(ecran(a)).toContain("1 version");
    expect(boutons(a).some((b) => String(b.props["aria-label"]).startsWith("Revenir"))).toBe(false);
  });
  it("« Regarder » montre un bandeau et ne change rien", async () => {
    const m = monte();
    await cliquer(bouton(m.rendre(), "Regarder la version 2")[0]);
    const a = m.rendre();
    expect(ecran(a)).toContain("Vous regardez la version 2. La version choisie est la 4.");
    expect(ecran(a)).toContain("Télécharger et Publier portent toujours sur la version 4.");
    expect(trouver(a, (e) => e.type === "video")[0].props).toMatchObject({ src: "/media/2.mp4", controlsList: "nodownload" });
    expect(trouver(a, (e) => e.type === "a")).toHaveLength(0);
    expect(revenir).not.toHaveBeenCalled();
    await cliquer(bouton(a, "Revenir à la 4")[0]);
    expect(trouver(m.rendre(), (e) => e.type === "video")).toHaveLength(0);
  });
  it("revenir demande une confirmation, qui dit ce qui se passe", async () => {
    const m = monte();
    await cliquer(bouton(m.rendre(), "Revenir à la version 2")[0]);
    expect(revenir).not.toHaveBeenCalled();
    const a = m.rendre();
    expect(ecran(a)).toContain("La version 2 redevient la vidéo choisie. La version 4 reste ici.");
    expect(ecran(a)).toContain("Vos prochaines modifications partiront de la version 2.");
    await cliquer(bouton(a, "Oui, revenir à la version 2")[0]);
    expect(revenir).toHaveBeenCalledWith("vid", "v2");
    const apres = m.rendre();
    expect(ecran(apres)).toContain("La version 2 est la vidéo choisie.");
    expect(bouton(apres, "Revenir à la version 4")).toHaveLength(1);
  });
  it("en fabrication ou déjà publiée : la confirmation le dit et ne promet rien", async () => {
    const m = monte(vue({ enFabrication: true, publiee: true }));
    await cliquer(bouton(m.rendre(), "Revenir à la version 2")[0]);
    const t = ecran(m.rendre());
    expect(t).not.toContain("partiront de la version 2");
    expect(t).toContain("Une nouvelle version est en fabrication : elle prendra la place à la fin.");
    expect(t).toContain("La vidéo déjà publiée ne change pas.");
  });
  it("en cours : boutons grisés ; erreur : dite, sans rien changer", async () => {
    let finir: (v: unknown) => void = () => {};
    revenir.mockReturnValue(new Promise((r) => (finir = r)));
    const m = monte();
    await cliquer(bouton(m.rendre(), "Revenir à la version 2")[0]);
    await cliquer(bouton(m.rendre(), "Oui, revenir à la version 2")[0]);
    expect(bouton(m.rendre(), "Regarder la version 1")[0].props.disabled).toBe(true);
    finir({ ok: false, message: "La version n'a pas pu être choisie." });
    await new Promise((r) => setTimeout(r, 0));
    const a = m.rendre();
    expect(ecran(a)).toContain("La version n'a pas pu être choisie.");
    expect(bouton(a, "Revenir à la version 4")).toHaveLength(0);
  });
  it("dix lignes, puis « Voir les autres », calculées à la demande", async () => {
    const lignes = Array.from({ length: 13 }, (_, i) => ligne(13 - i, { choisie: i === 0, changements: i < 10 ? ["x"] : [] }));
    toutes.mockResolvedValue({ ok: true, donnees: vue({ lignes: lignes.map((l) => ({ ...l, changements: [`détail ${l.numero}`] })) }) });
    const m = monte(vue({ lignes }));
    expect(trouver(m.rendre(), (e) => e.type === "li")).toHaveLength(10);
    await cliquer(bouton(m.rendre(), "Voir les autres")[0]);
    expect(toutes).toHaveBeenCalledWith("vid", true);
    expect(trouver(m.rendre(), (e) => e.type === "li")).toHaveLength(13);
    expect(ecran(m.rendre())).toContain("détail 1");
  });
  it("respecte le contrat d'écran", () => {
    const fichier = "src/components/facecam/ListeVersions.tsx";
    expect(ECRANS_SUIVIS).toContain(fichier);
    expect(controlerEcran(readFileSync(fichier, "utf8"), fichier)).toEqual([]);
  });
});
