/**
 * X-42 · Le post d'une vidéo face caméra sans script relié s'écrit d'après les mots des sous-titres de la version
 * choisie, plus jamais d'après le titre seul. Aucun appel réel : le rédacteur est une doublure, données fictives.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "./helpers/next-mocks";
import { exemplesCommeVraies } from "./helpers/videos-reelles";
import { preparerMotDePasse } from "./helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const pub = await import("@/services/publications");
const fournisseurs = await import("@/fournisseurs");
const src = await import("@/services/source-texte-post");

const MDP = "essai-texte-facecam";
const VIDEO = "v-15";
const TITRE = "Zorbluxe le titre inventé";

/** Des segments de sous-titres de `n` mots numérotés, six par segment. */
const segments = (n: number) =>
  Array.from({ length: Math.ceil(n / 6) }, (_, s) => {
    const mots = Array.from({ length: Math.min(6, n - s * 6) }, (_, i) => ({ mot: `mot${s * 6 + i}`, debutSec: s * 6 + i, finSec: s * 6 + i + 0.5 }));
    return { id: `s${s}`, debutSec: mots[0].debutSec, finSec: mots[mots.length - 1].finSec, mots };
  });
const attendu = (n: number) => Array.from({ length: n }, (_, i) => `mot${i}`).join(" ");

async function poser(e: { formatId: string; mots: number; scriptRelie?: string; autreVersion?: boolean }) {
  const d = depots();
  for (const k of await d.kits.lister((x) => x.videoId === VIDEO)) await d.kits.supprimer(k.id);
  let scriptId: string | undefined;
  if (e.scriptRelie) {
    const s = (await d.scripts.lister(() => true))[0];
    await d.scripts.modifier(s.id, { blocs: [{ id: "b1", blocRecette: "explication", segments: [{ id: "s1", texte: e.scriptRelie }] }] } as never);
    scriptId = s.id;
  }
  await d.videos.modifier(VIDEO, { titre: TITRE, formatId: e.formatId, scriptId, versionChoisieId: "v-15-ver-1" } as never);
  for (const st of await d.sousTitres.lister((s) => s.videoId === VIDEO)) await d.sousTitres.supprimer(st.id);
  const horodatage = { creeLe: "2026-12-01T00:00:00.000Z", modifieLe: "2026-12-01T00:00:00.000Z" };
  await d.sousTitres.enregistrer({ id: "st-choisie", videoId: VIDEO, versionId: "v-15-ver-1", langue: "fr", version: 1, segments: segments(e.mots), ...horodatage } as never);
  if (e.autreVersion) await d.sousTitres.enregistrer({ id: "st-autre", videoId: VIDEO, versionId: "v-15-ver-9", langue: "fr", version: 9, segments: [{ id: "z", debutSec: 0, finSec: 1, mots: [{ mot: "ailleurs", debutSec: 0, finSec: 1 }] }], ...horodatage } as never);
}

let redacteur: ReturnType<typeof vi.spyOn>;
const demandes = () => redacteur.mock.calls.map((c: unknown[]) => c[0] as { texteScript: string; titre: string });
beforeAll(async () => {
  await preparerMotDePasse(MDP);
});
beforeEach(async () => {
  vi.restoreAllMocks();
  reinitialiserDepots();
  await exemplesCommeVraies(depots(), { plusExemples: true });
  reinitialiserRequete();
  await auth.seConnecter(MDP, false);
  redacteur = vi.spyOn(fournisseurs.resoudreFournisseur("texte-reseaux", null), "ecrire");
});

describe("scriptGardeSousTitres (pur)", () => {
  it("les mots dans l'ordre du temps, en phrases", () => {
    const s = segments(24);
    expect(src.scriptGardeSousTitres([s[1], s[0], s[2], s[3]])).toBe(attendu(24));
  });
  it("moins de 20 mots, vide ou illisible : rien", () => {
    expect(src.scriptGardeSousTitres(segments(19))).toBeNull();
    expect(src.scriptGardeSousTitres(segments(20))).toBe(attendu(20));
    expect(src.scriptGardeSousTitres([])).toBeNull();
    expect(src.scriptGardeSousTitres(undefined)).toBeNull();
    expect(src.scriptGardeSousTitres([{ mots: "x" }, null])).toBeNull();
  });
});

describe("le texte demandé au rédacteur", () => {
  it("face caméra sans script, 60 mots de sous-titres : source « générateur », version choisie seulement", async () => {
    await poser({ formatId: "facecam", mots: 60, autreVersion: true });
    const kit = (await pub.obtenirKit(VIDEO))!;
    expect(demandes().length).toBeGreaterThan(0);
    for (const d of demandes()) {
      expect(d.texteScript).toBe(attendu(60));
      expect(d.titre).toBe("");
    }
    expect(kit.texteDepuis).toBeUndefined();
  });
  it("moins de 20 mots : le titre reste", async () => {
    await poser({ formatId: "facecam", mots: 12 });
    expect((await pub.obtenirKit(VIDEO))!.texteDepuis).toBe("titre");
    for (const d of demandes()) expect(d.texteScript).toBe(TITRE);
  });
  it("un script relié passe toujours devant", async () => {
    await poser({ formatId: "facecam", mots: 60, scriptRelie: "Voici le script relié." });
    await pub.obtenirKit(VIDEO);
    expect(demandes().length).toBeGreaterThan(0);
    for (const d of demandes()) expect(d.texteScript).toBe("Voici le script relié.");
  });
  it.each(["tableau-anime", "cas-concret", "image-video", "facecam-animee"])("%s : la source ne change pas (le titre)", async (formatId) => {
    await poser({ formatId, mots: 60 });
    await pub.genererKit(VIDEO);
    for (const d of demandes()) expect(d.texteScript).toBe(TITRE);
  });
});
