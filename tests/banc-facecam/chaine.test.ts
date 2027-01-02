/**
 * Banc d'essai face caméra : les 9 prises passent par la chaîne, fournisseurs simulés (toujours lancé), puis, si ffmpeg,
 * ffprobe et python3 répondent, par un montage réel mesuré.
 *
 * Le montage réel est un RENDU D'ESSAI : coupes de la chaîne, filtre de préparation (couleurs, 25 images/s) et chaîne
 * voix du studio-aligneur, puis recadrage 1080×1920. Ni la passe image ni le détourage (cv2, mediapipe) n'y sont.
 * Variable facultative `BANC_SORTIE` : dossier où garder les prises, les montages et le tableau des mesures.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, statSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { CommandeFabrication } from "@/domaine/types";
import { DIMENSIONS_FACECAM, RATIOS_DECLINAISON } from "@/briques/formats-facecam/ratios";
import { creerFacecamSimule } from "@/fournisseurs/facecam";
import { avancerChaine, etatChaineInitial, type DependancesChaine, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { fabriquer } from "../../outils/banc-facecam/fabriquer.mjs";
import { mesurer } from "../../outils/banc-facecam/mesurer.mjs";
import { PRISES } from "../../outils/banc-facecam/prises.mjs";

type Prise = (typeof PRISES)[number];
type Garde = { debutSec: number; finSec: number };

const texte = (p: Prise) => p.mots.map((m) => m.texte).join(" ");

/** La chaîne face caméra jusqu'au bout ; la transcription simulée rend les mots écrits de la prise. */
async function chaine(prise: Prise) {
  const facecam = creerFacecamSimule();
  const suivre = facecam.suivre;
  const mots = prise.mots.map((m) => ({ mot: m.texte, debutSec: m.debut, finSec: m.fin }));
  const deps: DependancesChaine = {
    facecam: {
      ...facecam,
      suivre: (async (route, id) =>
        route === "transcrire" ? { statut: "termine", resultat: { transcriptionCle: `simulation/${prise.id}`, dureeSec: prise.dureeSec, mots } } : suivre(route, id)) as typeof facecam.suivre,
    },
  };
  const commande = {
    videoId: `banc-${prise.id}`,
    formatId: "facecam",
    moteurId: "montage-facecam",
    ratios: ["9:16"],
    dureeCibleSec: prise.dureeSec,
    script: { blocs: [], texteComplet: texte(prise) },
    distribution: [{ role: "Face caméra", source: "rush" }],
    prises: [{ id: "p1", partie: "version", cle: `banc/${prise.id}.mp4`, mime: "video/mp4", dureeSec: prise.dureeSec, segmentIds: [] }],
    briques: { etalonnage: true, "sous-titres": true, "mention-ia": false },
    styles: { lut: null },
    entrees: {},
    reglages: {},
    plans: [],
    prononciations: [],
  } as unknown as CommandeFabrication;
  let etat: EtatChaine = etatChaineInitial();
  for (let i = 0; i < 30 && !etat.fini && !etat.echec; i++) etat = await avancerChaine(etat, commande, { travailId: "t", versionId: "v" }, deps);
  return { etat, soumises: facecam.soumises };
}

describe("banc face caméra : chaîne avec fournisseurs simulés", () => {
  for (const prise of PRISES) {
    it(`${prise.id} : la chaîne va au bout, coupes dans la prise, aucun mot perdu`, async () => {
      const { etat, soumises } = await chaine(prise);
      expect(etat.echec).toBeUndefined();
      expect(etat.fini).toBe(true);
      expect(etat.sauts).toEqual([]);
      const { gardes } = etat.coupes!;
      for (const g of gardes) {
        expect(g.debutSec).toBeGreaterThanOrEqual(0);
        expect(g.finSec).toBeLessThanOrEqual(prise.dureeSec);
      }
      for (const m of prise.mots) {
        expect(gardes.some((g) => g.debutSec <= m.debut + 0.001 && g.finSec >= m.fin - 0.001), `${m.texte} à ${m.debut} s`).toBe(true);
      }
      expect(soumises.find((s) => s.route === "son")!.demande.parametres?.gardes).toEqual(gardes);
    });
  }
});

// --- Partie réelle -----------------------------------------------------------------------------------------------

const ALIGNEUR = resolve(__dirname, "../../studio-aligneur");
const MANQUANTS = ["ffmpeg", "ffprobe", "python3"].filter((p) => spawnSync(p, [p === "python3" ? "--version" : "-version"]).status !== 0);
if (MANQUANTS.length) process.stderr.write(`[banc face caméra] partie réelle SAUTÉE : ${MANQUANTS.join(", ")} absent.\n`);

const python = (script: string, args: string[], luts: string) =>
  execFileSync("python3", ["-c", script, ...args], { cwd: ALIGNEUR, env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1", ALIGNEUR_LUTS: luts } }).toString().trim();

const ffmpeg = (args: string[]) => void execFileSync("ffmpeg", ["-v", "error", "-nostdin", "-y", ...args]);

/** Morceaux gardés posés sur la grille des images (25 i/s) : le son et l'image sont coupés aux mêmes instants. */
function surLaGrille(gardes: Garde[], dureeSec: number): Garde[] {
  const sortie: Garde[] = [];
  for (const g of gardes) {
    const debutSec = Math.floor(g.debutSec * 25 + 1e-6) / 25;
    const finSec = Math.min(dureeSec, Math.ceil(g.finSec * 25 - 1e-6) / 25);
    const dernier = sortie.at(-1);
    if (dernier && debutSec <= dernier.finSec) dernier.finSec = Math.max(dernier.finSec, finSec);
    else sortie.push({ debutSec, finSec });
  }
  return sortie;
}

/** `taille` : le format de sortie ; le recadrage y suit l'ovale, posé à 30 % de la hauteur des prises. */
function monter(prise: string, gardes: Garde[], travail: string, luts: string, sortie: string, taille = DIMENSIONS_FACECAM["9:16"]) {
  const { largeur: l, hauteur: h } = taille;
  const filtre = python("import sys; from aligneur import media; print(media.filtre_preparation(media.sonder(sys.argv[1])))", [prise], luts);
  const voix = join(travail, "voix.wav");
  const n = gardes.length;
  const morceaux = gardes.map((g, i) => `[a${i}]atrim=start=${g.debutSec}:end=${g.finSec},asetpts=PTS-STARTPTS[b${i}]`).join(";");
  ffmpeg(["-i", prise, "-vn", "-filter_complex", `[0:a]aresample=48000:async=1:first_pts=0,asplit=${n}${gardes.map((_, i) => `[a${i}]`).join("")};${morceaux};${gardes.map((_, i) => `[b${i}]`).join("")}concat=n=${n}:v=0:a=1[a]`, "-map", "[a]", "-ac", "1", voix]);
  const son = join(travail, "son.flac");
  python("import sys; from aligneur import son; son.chaine_pro(sys.argv[1], sys.argv[2])", [voix, son], luts);
  const choisies = gardes.map((g) => `between(t,${g.debutSec - 0.001},${g.finSec - 0.001})`).join("+");
  ffmpeg([
    "-i", prise, "-i", son,
    "-vf", `${filtre},select='${choisies}',setpts=N/FRAME_RATE/TB,scale=${l}:${h}:force_original_aspect_ratio=increase,crop=${l}:${h}:(iw-ow)/2:'clip(ih*0.3-oh/2,0,ih-oh)',setsar=1,format=yuv420p`,
    "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-c:a", "aac", "-b:a", "128k", sortie,
  ]);
}

/** Boîte des points couleur peau d'une image de la sortie, en parts de l'image (0 à 1). */
function boitePeau(video: string, taille = DIMENSIONS_FACECAM["9:16"]) {
  const [l, h] = [taille.largeur / 10, taille.hauteur / 10];
  const brut = execFileSync("ffmpeg", ["-v", "error", "-nostdin", "-ss", "2", "-i", video, "-frames:v", "1", "-vf", `scale=${l}:${h},format=rgb24`, "-f", "rawvideo", "-"]);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < l * h; i++) {
    const [r, v, b] = [brut[i * 3], brut[i * 3 + 1], brut[i * 3 + 2]];
    if (r > v && v > b && r - b > 40) {
      xs.push(i % l);
      ys.push(Math.floor(i / l));
    }
  }
  const etendue = (a: number[]) => a.reduce(([min, max], x) => [Math.min(min, x), Math.max(max, x)], [Infinity, -Infinity]);
  const [x0, x1] = etendue(xs);
  const [y0, y1] = etendue(ys);
  return { points: xs.length, largeur: (x1 - x0) / l, hauteur: (y1 - y0) / h, centreY: (y0 + y1) / 2 / h };
}

const tailleDe = (f: string) =>
  JSON.parse(execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", f]).toString()).streams[0] as { width: number; height: number };

const couleursDe = (f: string) =>
  JSON.parse(execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_transfer,pix_fmt", "-of", "json", f]).toString()).streams[0] as { color_transfer?: string; pix_fmt: string };

describe.skipIf(MANQUANTS.length > 0)(`banc face caméra : montage réel mesuré${MANQUANTS.length ? ` (SAUTÉ : ${MANQUANTS.join(", ")} absent)` : ""}`, () => {
  const garde = process.env.BANC_SORTIE;
  let dossier = "";
  const resultats = new Map<string, { prise: string; sortie: string; dureeAttendue: number; mesures: Awaited<ReturnType<typeof mesurer>> }>();

  beforeAll(async () => {
    dossier = garde ? resolve(garde) : mkdtempSync(join(tmpdir(), "banc-facecam-"));
    const prises = join(dossier, "prises");
    await fabriquer([], prises);
    for (const p of PRISES) {
      const travail = join(dossier, "travail", p.id);
      mkdirSync(travail, { recursive: true });
      const entree = join(prises, `${p.id}.mp4`);
      const sortie = join(dossier, `${p.id}-montee.mp4`);
      const gardes = surLaGrille((await chaine(p)).etat.coupes!.gardes, p.dureeSec);
      const commande = join(dossier, `${p.id}-commande.json`);
      writeFileSync(commande, JSON.stringify({ gardes }));
      monter(entree, gardes, travail, join(dossier, "tables"), sortie);
      const mesures = await mesurer(entree, sortie, { dossierTravail: travail, commande });
      resultats.set(p.id, { prise: entree, sortie, dureeAttendue: gardes.reduce((s, g) => s + g.finSec - g.debutSec, 0), mesures });
    }
    const tableau = [...resultats].map(([id, r]) => ({ id, octetsPrise: statSync(r.prise).size, ...r.mesures }));
    if (garde) writeFileSync(join(dossier, "mesures.json"), JSON.stringify(tableau, null, 2));
    console.info(tableau.map((t) => JSON.stringify(t)).join("\n"));
  }, 15 * 60_000);

  afterAll(async () => {
    if (!garde && dossier) await rm(dossier, { recursive: true });
  });

  const resultat = (id: string) => resultats.get(id)!;

  for (const p of PRISES) {
    it(`${p.id} : 1080×1920, durée à 1 image près, prise de 6 Mo au plus`, () => {
      const { mesures, dureeAttendue, prise } = resultat(p.id);
      expect([mesures.largeur, mesures.hauteur]).toEqual([1080, 1920]);
      expect(Math.abs(mesures.dureeSec - dureeAttendue)).toBeLessThanOrEqual(0.04 + 1e-6);
      expect(statSync(prise).size).toBeLessThanOrEqual(6 * 1024 * 1024);
    });
    if (p.id !== "trente-images") it(`${p.id} : sortie à 25 images/s`, () => expect(resultat(p.id).mesures.cadence).toBe(25));
  }

  it.fails("trente-images : sortie à 30 images/s (échec attendu, levé par C-15b)", () => {
    expect(resultat("trente-images").mesures.cadence).toBe(30);
  });

  it("mesures de la sortie : place, octets et niveau sonore", () => {
    for (const p of PRISES) {
      const { mesures, sortie } = resultat(p.id);
      expect(mesures.coefficientPlace, p.id).toBeGreaterThan(0);
      expect(mesures.octets, p.id).toBe(statSync(sortie).size);
      expect(mesures.niveauLufs, p.id).toBeGreaterThanOrEqual(-17);
      expect(mesures.niveauLufs, p.id).toBeLessThanOrEqual(-11);
    }
  });

  it("cadence-variable : environ 27 images/s mesurées, avec des écarts de 1/30 et de 1/24 s", async () => {
    const { prise } = resultat("cadence-variable");
    expect((await mesurer(prise, prise)).cadence).toBeCloseTo(27, 0);
    const instants = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "frame=pts_time", "-of", "csv=p=0", prise])
      .toString()
      .split("\n")
      .filter(Boolean)
      .map((ligne) => Number.parseFloat(ligne));
    const ecarts = instants.slice(1).map((t, i) => t - instants[i]);
    const proches = (ecart: number) => ecarts.filter((e) => Math.abs(e - ecart) < 1e-4).length;
    expect(proches(1 / 30)).toBe(150);
    expect(proches(1 / 24)).toBe(119);
    expect(ecarts).toHaveLength(150 + 119);
  });

  it("les prises tournées sortent droites : ovale debout, dans le haut de l'image", () => {
    for (const id of ["tournee-90", "hdr-vertical-tourne"]) {
      const b = boitePeau(resultat(id).sortie);
      expect(b.points, id).toBeGreaterThan(500);
      expect(b.hauteur * 1920, id).toBeGreaterThan(b.largeur * 1080);
      expect(b.centreY, id).toBeLessThan(0.45);
    }
  });

  it("prises HLG et tournées, trois autres formats : taille juste, ovale debout, BT.709", async () => {
    for (const id of ["tournee-90", "hlg", "hdr-vertical-tourne"]) {
      const p = PRISES.find((x) => x.id === id)!;
      const gardes = surLaGrille((await chaine(p)).etat.coupes!.gardes, p.dureeSec);
      for (const ratio of RATIOS_DECLINAISON) {
        const nom = `${id} ${ratio}`;
        const taille = DIMENSIONS_FACECAM[ratio];
        const travail = join(dossier, "travail", `${id}-${ratio.replace(":", "x")}`);
        mkdirSync(travail, { recursive: true });
        const sortie = join(travail, "montee.mp4");
        monter(resultat(id).prise, gardes, travail, join(dossier, "tables"), sortie, taille);
        expect(tailleDe(sortie), nom).toEqual({ width: taille.largeur, height: taille.hauteur });
        const b = boitePeau(sortie, taille);
        expect(b.points, nom).toBeGreaterThan(500);
        expect(b.hauteur * taille.hauteur, nom).toBeGreaterThan(b.largeur * taille.largeur);
        expect(couleursDe(sortie), nom).toMatchObject({ color_transfer: "bt709", pix_fmt: "yuv420p" });
      }
    }
  }, 5 * 60_000);

  it("HLG et PQ sortent en SDR BT.709 8 bits", () => {
    for (const [id, transfert] of [["hlg", "arib-std-b67"], ["hdr-vertical-tourne", "smpte2084"]]) {
      expect(couleursDe(resultat(id).prise).color_transfer, id).toBe(transfert);
      expect(couleursDe(resultat(id).sortie), id).toMatchObject({ color_transfer: "bt709", pix_fmt: "yuv420p" });
    }
  });

  it("après conversion, l'ovale des prises HDR garde la couleur de la peau", () => {
    for (const id of ["hlg", "hdr-vertical-tourne"]) {
      const brut = execFileSync("ffmpeg", ["-v", "error", "-nostdin", "-ss", "2", "-i", resultat(id).sortie, "-frames:v", "1", "-vf", "crop=100:100:490:526,scale=1:1:flags=area,format=rgb24", "-f", "rawvideo", "-"]);
      for (const [i, attendu] of [0xd9, 0xa0, 0x7e].entries()) expect(Math.abs(brut[i] - attendu), `${id} composante ${i}`).toBeLessThan(30);
    }
  });

  it("prise longue à claquements : son calé à 40 ms près au début ET à la fin, coupes comptées", () => {
    const { mesures } = resultat("longue-cadence-variable");
    expect(mesures.coupes).toBeGreaterThan(10);
    expect(mesures.decalageDebutMs).not.toBeNull();
    expect(Math.abs(mesures.decalageDebutMs!)).toBeLessThanOrEqual(40);
    expect(Math.abs(mesures.decalageFinMs!)).toBeLessThanOrEqual(40);
    for (const p of PRISES) if (p.id !== "longue-cadence-variable") expect(resultat(p.id).mesures.decalageDebutMs, p.id).toBeNull();
  });
});
