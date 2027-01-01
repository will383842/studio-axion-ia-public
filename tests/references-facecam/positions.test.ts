/**
 * X-41 : position et taille des sous-titres de chaque prise du banc, sans rendu. La chaîne simulée prépare la demande
 * de rendu ; `sceneAuTemps` dit où chaque groupe serait dessiné. Comparé à `releve.json` quand il existe.
 * Avec `REFERENCES_SORTIE=<dossier>`, écrit aussi `positions.json`, lu par `relever.mjs --positions`, et ne compare
 * pas ici : c'est `relever.mjs` qui compare, acceptations comprises.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/services/_commun", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  lireParametre: async (_cle: string, defaut: unknown) => defaut,
}));

import type { OutilsMontage } from "@/briques/composition/montage";
import type { ProprietesTexteComposition } from "@/briques/composition/scene";
import { sceneAuTemps, type DonneesCalque } from "@/briques/sous-titres/scene";
import type { CommandeFabrication } from "@/domaine/types";
import { creerFacecamSimule } from "@/fournisseurs/facecam";
import { creerServiceRenduSimule } from "@/fournisseurs/simulation/rendu";
import type { DemandeRendu } from "@/fournisseurs/types";
import { avancerChaine, etatChaineInitial, type DependancesChaine, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { RECETTE_COMPOSITION_FACECAM } from "@/moteurs/montage-facecam/habillage";
import "@/services/facecam-branchements";
import { PRISES } from "../../outils/banc-facecam/prises.mjs";
import { comparer } from "../../outils/references-facecam/comparer.mjs";

type Prise = (typeof PRISES)[number];

function outilsRendu(soumises: DemandeRendu[]): OutilsMontage {
  let t = 0;
  const simule = creerServiceRenduSimule(() => (t += 6_000));
  return {
    rendu: () => ({ soumettre: async (d) => (soumises.push(d), simule.soumettre(d)), etat: (id) => simule.etat(id) }),
    recette: RECETTE_COMPOSITION_FACECAM,
    signer: async (lectures, depots) => ({ lectures: Object.fromEntries(Object.entries(lectures).map(([n, c]) => [n, `https://r2.exemple/lire/${c}`])), depots: Object.fromEntries(depots.map((d) => [d.cle, `https://r2.exemple/deposer/${d.cle}`])) }),
    cle: (c, nom) => `facecam/${c.videoId}/${nom}`,
  };
}

/** Les données du calque des sous-titres telles que la chaîne les demande au rendu (mode « complet »). */
async function calque(prise: Prise): Promise<DonneesCalque> {
  const facecam = creerFacecamSimule();
  const suivre = facecam.suivre;
  const mots = prise.mots.map((m) => ({ mot: m.texte, debutSec: m.debut, finSec: m.fin }));
  const soumises: DemandeRendu[] = [];
  const deps: DependancesChaine = {
    facecam: {
      ...facecam,
      suivre: (async (route, id) =>
        route === "transcrire" ? { statut: "termine", resultat: { transcriptionCle: `simulation/${prise.id}`, dureeSec: prise.dureeSec, mots } } : suivre(route, id)) as typeof facecam.suivre,
    },
    habillage: outilsRendu(soumises),
  };
  const commande = {
    videoId: `banc-${prise.id}`, formatId: "facecam", moteurId: "montage-facecam", ratios: ["9:16"], dureeCibleSec: prise.dureeSec,
    script: { blocs: [], texteComplet: prise.mots.map((m) => m.texte).join(" ") }, distribution: [{ role: "Face caméra", source: "rush" }],
    prises: [{ id: "p1", partie: "version", cle: `banc/${prise.id}.mp4`, mime: "video/mp4", dureeSec: prise.dureeSec, segmentIds: [] }],
    briques: { etalonnage: true, "sous-titres": true, "mention-ia": false }, styles: { lut: null }, entrees: {}, reglages: {}, plans: [], prononciations: [],
    sousTitres: { base: "karaoke", intensite: "equilibre" },
  } as unknown as CommandeFabrication;
  let etat: EtatChaine = etatChaineInitial();
  for (let i = 0; i < 60 && !etat.fini && !etat.echec; i++) etat = await avancerChaine(etat, commande, { travailId: "t", versionId: "v" }, deps);
  expect(etat.echec).toBeUndefined();
  const complet = soumises.find((d) => (d.parametres as { mode?: string }).mode === "complet");
  return (complet!.parametres as unknown as { texte: ProprietesTexteComposition }).texte.sousTitres as DonneesCalque;
}

const ms = (x: number) => Math.round(x * 1000) / 1000;
const centieme = (x: number) => Math.round(x * 100) / 100;

function positions(donnees: DonneesCalque) {
  return donnees.segments.map((s) => {
    const e = sceneAuTemps(donnees, (s.debutSec + s.finSec) / 2)!;
    return { debutSec: ms(s.debutSec), finSec: ms(s.finSec), yPx: centieme(e.yPx), taillePx: centieme(e.taillePx), mots: s.mots.length };
  });
}

const RELEVE = resolve(__dirname, "../../outils/references-facecam/releve.json");
const seuls = (sousTitres: Record<string, ReturnType<typeof positions>>) => ({ prises: {}, sousTitres });

describe("sous-titres des prises du banc", () => {
  const donnees = new Map<string, DonneesCalque>();
  const toutes: Record<string, ReturnType<typeof positions>> = {};

  beforeAll(async () => {
    for (const p of PRISES) {
      donnees.set(p.id, await calque(p));
      toutes[p.id] = positions(donnees.get(p.id)!);
    }
    const sortie = process.env.REFERENCES_SORTIE;
    if (sortie) {
      mkdirSync(sortie, { recursive: true });
      writeFileSync(join(sortie, "positions.json"), JSON.stringify(toutes, null, 2));
    }
  }, 60_000);

  it("chaque prise a des sous-titres aux positions finies", () => {
    for (const p of PRISES) {
      expect(toutes[p.id].length, p.id).toBeGreaterThan(0);
      for (const s of toutes[p.id]) expect(Object.values(s).every(Number.isFinite), p.id).toBe(true);
    }
  });

  it("deux calculs donnent le même résultat", async () => {
    expect(positions(await calque(PRISES[0]))).toEqual(toutes[PRISES[0].id]);
  });

  it("sous-titres bougés de 2 points vers le bas : écart sur yPx", () => {
    const d = donnees.get("verticale")!;
    // En face caméra les groupes sont au milieu (`milieuPct`) : toutes les hauteurs sont déplacées, `basPct` compris.
    const { milieuPct, hautPct, basPct, poitrinePct } = d.positions;
    const bouge = positions({ ...d, positions: { milieuPct: milieuPct + 2, hautPct: hautPct + 2, basPct: basPct + 2, ...(poitrinePct ? { poitrinePct: poitrinePct + 2 } : {}) } });
    const ecarts = comparer(seuls({ verticale: toutes.verticale }), seuls({ verticale: bouge }));
    expect(ecarts.length).toBeGreaterThan(0);
    for (const e of ecarts) expect(e.mesure).toMatch(/^sousTitres\[\d+\]\.yPx$/);
  });

  const saute = !existsSync(RELEVE) ? " (SAUTÉ : relevé pas encore pris)" : process.env.REFERENCES_SORTIE ? " (SAUTÉ : comparé par relever.mjs)" : "";
  it.skipIf(!existsSync(RELEVE) || process.env.REFERENCES_SORTIE)(`positions égales à releve.json${saute}`, () => {
    const releve = JSON.parse(readFileSync(RELEVE, "utf8")) as { sousTitres: Record<string, ReturnType<typeof positions>> };
    expect(comparer(seuls(releve.sousTitres), seuls(toutes))).toEqual([]);
  });
});
