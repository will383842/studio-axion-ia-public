/** Fiche A-09a : l'opération « facecam-animation » est connue du rendu, lit ses paramètres et refuse sans le paquet construit à part. */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { dureeDemandeeSec } from "../../studio-rendu/src/files";
import { OPERATIONS, ErreurRendu, verifierDemande, type DemandeRendu } from "../../studio-rendu/src/contrat";
import { executerAnimation, facecamAnimation, lireParametresAnimation, optionsRenduAnimation, PISTE_MONTEE, VOIE_RETENUE, type OutilsAnimation, type VoiePiste } from "../../studio-rendu/src/operations/facecam-animation";

const lire = (chemin: string) => readFileSync(join(__dirname, "../..", chemin), "utf8");
const NOM = "facecam-animation";

function union(chemin: string): string[] {
  const texte = lire(chemin);
  const bloc = texte.slice(texte.indexOf("export type OperationRendu =")).split("\n").map((l) => l.replace(/\/\/.*$/, "").trimEnd());
  const fin = bloc.findIndex((l) => l.endsWith(";"));
  return bloc.slice(0, fin + 1).flatMap((l) => [...l.matchAll(/"([a-z0-9-]+)"/g)].map((m) => m[1]));
}

const PARAMETRES = { dureeSec: 12, cadence: 30, largeur: 1080, hauteur: 1920, plan: { elementsV4: [{ id: "Chrono", debut: 1, fin: 3 }] } };
const demande = (parametres: Record<string, unknown>): DemandeRendu => ({ idRendu: "essai", operation: NOM, file: "longue", entrees: { piste: "https://exemple.test/piste" }, sortie: { urlDepot: "https://exemple.test/depot", cle: "k" }, parametres });
const refus = (parametres: Record<string, unknown>) => {
  try {
    lireParametresAnimation(parametres);
  } catch (e) {
    expect(e).toBeInstanceOf(ErreurRendu);
    expect((e as ErreurRendu).erreur).toMatchObject({ code: "refuse", reessayable: false });
    return (e as ErreurRendu).message;
  }
  return null;
};

describe("A-09a · contrat et aiguillage", () => {
  it("les deux unions et OPERATIONS portent les mêmes noms, dans le même ordre", () => {
    const rendu = union("studio-rendu/src/contrat.ts");
    expect(union("src/fournisseurs/types.ts")).toEqual(rendu);
    expect([...OPERATIONS]).toEqual(rendu);
    expect(rendu.at(-1)).toBe(NOM);
    expect(rendu.at(-2)).toBe("toile-continue");
  });

  it("une demande n'est plus refusée comme « opération inconnue »", () => {
    expect(verifierDemande(demande(PARAMETRES))).toBeNull();
  });

  it("elle est aiguillée, en import dynamique enveloppé", () => {
    const index = lire("studio-rendu/src/index.ts");
    expect(index).toMatch(/"facecam-animation": async[^\n]*charger\("facecam-animation", \(\) => import\("\.\/operations\/facecam-animation\.js"\)/);
    expect(index).not.toMatch(/^import[^\n]*operations\/facecam-animation/m);
  });
});

describe("A-09a · lecture des paramètres", () => {
  it("lit une demande valable, CRF 14 par défaut", () => {
    expect(lireParametresAnimation(PARAMETRES)).toEqual({ ...PARAMETRES, crf: 14 });
    expect(lireParametresAnimation({ ...PARAMETRES, crf: 0 }).crf).toBe(0);
    expect(lireParametresAnimation({ ...PARAMETRES, dureeSec: 600 }).dureeSec).toBe(600);
    expect(PISTE_MONTEE).toBe("piste-montee");
  });

  it("le délai du rendu lit la durée de la demande (`dureeDemandeeSec` lit `dureeSec`)", () => {
    expect(dureeDemandeeSec(demande(PARAMETRES))).toBe(PARAMETRES.dureeSec);
  });

  it("refuse clairement, sans nouvel essai", () => {
    const cas: Record<string, unknown>[] = [
      { plan: undefined },
      { plan: { elementsV4: [] } },
      { plan: { ...PARAMETRES.plan, sons: [[1, "clic", 0.5]] } },
      { cadence: 25 },
      { cadence: undefined },
      // A-10b : les quatre formats sont acceptés ; tout autre taille est refusée.
      { largeur: 1080, hauteur: 1200 },
      { dureeSec: undefined },
      { dureeSec: 0 },
      { dureeSec: 601 },
      { crf: 31 },
      { crf: -1 },
      { plan: { elementsV4: [{ id: "AvantApres", debut: 1, fin: 3 }] } },
    ];
    for (const c of cas) expect(refus({ ...PARAMETRES, ...c }), JSON.stringify(c)).toBeTruthy();
  });

  it("voie « directe » ; sans le paquet construit à part, refus clair avant tout téléchargement", async () => {
    expect(VOIE_RETENUE).toBe("directe");
    vi.stubEnv("STUDIO_RENDU_PAQUET_SEPARE", "");
    const contexte = { progression: () => {}, dossier: "/inexistant", signal: new AbortController().signal };
    await expect(facecamAnimation(demande(PARAMETRES), contexte)).rejects.toMatchObject({ erreur: { code: "indisponible", reessayable: false, message: expect.stringContaining("processus à part") } });
    await expect(facecamAnimation(demande({ ...PARAMETRES, cadence: 25 }), contexte)).rejects.toMatchObject({ erreur: { code: "refuse" } });
    vi.unstubAllEnvs();
  });
});

/* ------------------------------------------------------------------ */
/* Étapes 4 et 5 (A-09a) et encodage unique (A-09b)                     */
/* ------------------------------------------------------------------ */

const PLAN = PARAMETRES.plan;

function faux(surcharge: Partial<OutilsAnimation> = {}) {
  const ffmpeg: string[][] = [];
  const rendus: Parameters<OutilsAnimation["rendre"]>[0][] = [];
  const deposes: string[] = [];
  let ferme = 0;
  const outils: OutilsAnimation = {
    paquetSepare: true,
    telecharger: async (_url, fichier) => void writeFileSync(fichier, "piste"),
    executer: async (_c, args) => {
      ffmpeg.push(args);
      return "";
    },
    preparerMedias: async () => 0,
    paquet: async () => "/paquet",
    servir: async () => ({ base: "http://127.0.0.1:1", fermer: async () => void ferme++ }),
    rendre: async (o) => void rendus.push(o),
    mesurer: async () => ({ dureeSec: 12 }),
    deposer: async (_url, fichier) => void deposes.push(fichier),
    placeLibre: async () => Number.MAX_SAFE_INTEGER,
    lire: async () => "",
    ...surcharge,
  };
  return { outils, ffmpeg, rendus, deposes, fermetures: () => ferme };
}

const contexte = (signal = new AbortController().signal) => ({ progression: () => {}, dossier: mkdtempSync(join(tmpdir(), "anim-")), signal });
const lance = (voie: VoiePiste, parametres: Record<string, unknown> = {}, surcharge: Partial<OutilsAnimation> = {}) => {
  const f = faux(surcharge);
  return { f, resultat: executerAnimation(demande({ ...PARAMETRES, ...parametres }), contexte(), voie, f.outils) };
};
const avecPerte = (commandes: string[][]) => commandes.filter((a) => a.includes("-crf") || a[a.indexOf("-c:v") + 1] === "h264");

describe("A-09a · exécution", () => {
  it("sert la piste telle quelle (voie directe), sans barre ni sous-titres, en BT.709, caches bornés", async () => {
    const { f, resultat } = lance("directe");
    const { mesures } = await resultat;
    const [r] = f.rendus;
    expect(r.inputProps).toMatchObject({ fps: 30, duree: 12, largeur: 1080, hauteur: 1920, groupes: [], sansBarre: true, prise: { src: "piste-montee.mov", finSec: 12 }, mediasBase: "http://127.0.0.1:1" });
    expect(r.options).toMatchObject({ codec: "h264", crf: 14, pixelFormat: "yuv420p", colorSpace: "bt709", jpegQuality: 95, offthreadVideoCacheSizeInBytes: 400 * 1024 * 1024, mediaCacheSizeInBytes: 400 * 1024 * 1024 });
    expect(mesures).toMatchObject({ dureeSec: 12, encodages: 1, encodagesImage: 1, encodagesSon: 1, sonDeLaPiste: 1, plaquettes: 1 });
    expect(f.deposes).toHaveLength(1);
    expect(f.fermetures()).toBe(1);
  });

  it("refuse sans le paquet construit à part : rien n'est téléchargé", async () => {
    const telecharger = vi.fn();
    const { resultat } = lance("directe", {}, { paquetSepare: false, telecharger });
    await expect(resultat).rejects.toMatchObject({ erreur: { code: "indisponible", reessayable: false } });
    expect(telecharger).not.toHaveBeenCalled();
  });

  it("sans entrée « piste » : refus", async () => {
    const d = { ...demande(PARAMETRES), entrees: {} };
    await expect(executerAnimation(d, contexte(), "directe", faux().outils)).rejects.toMatchObject({ erreur: { code: "refuse" } });
  });

  it("le serveur local est fermé même si le rendu tombe", async () => {
    const { f, resultat } = lance("directe", {}, { rendre: async () => Promise.reject(new Error("navigateur tombé")) });
    await expect(resultat).rejects.toThrow("navigateur tombé");
    expect(f.fermetures()).toBe(1);
    expect(f.deposes).toHaveLength(0);
  });

  it("la barre de progression n'est retirée que sur demande", () => {
    expect(lire("studio-rendu/compositions/interface-claire/VideoAnimeeV4.tsx")).toContain("{plan.sansBarre ? null : <BarreProgression");
  });
});

describe("A-09b · une seule compression", () => {
  it.each(["directe", "copie-h264"] as const)("voie %s : aucune commande ffmpeg avec perte sur l'image", async (voie) => {
    const { f, resultat } = lance(voie);
    const { mesures } = await resultat;
    expect(avecPerte(f.ffmpeg)).toEqual([]);
    expect(mesures.encodagesImage).toBe(1);
    expect(f.ffmpeg.filter((a) => a.includes("aac"))).toHaveLength(1);
    expect(f.rendus[0].options).toMatchObject({ muted: true });
    expect(f.rendus[0].options).not.toHaveProperty("audioCodec");
    expect(f.ffmpeg.some((a) => a.includes("-qp"))).toBe(voie === "copie-h264");
  });

  it("des bruitages : le mélange de Remotion est gardé, le son n'est pas reposé", async () => {
    const { f, resultat } = lance("directe", { bruitages: true });
    const { mesures } = await resultat;
    expect(f.rendus[0].options).toMatchObject({ audioCodec: "aac", audioBitrate: "320k" });
    expect(f.rendus[0].options).not.toHaveProperty("muted");
    expect(f.ffmpeg).toEqual([]);
    expect(mesures).toMatchObject({ encodagesSon: 1, sonDeLaPiste: 0 });
  });

  it("place trop petite : copie CRF 12, comptée, et le rendu finit", async () => {
    const { f, resultat } = lance("copie-h264", {}, { placeLibre: async () => 1 });
    const { mesures } = await resultat;
    expect(f.ffmpeg[0][f.ffmpeg[0].indexOf("-crf") + 1]).toBe("12");
    expect(mesures).toMatchObject({ copieAvecPerte: 1, encodagesImage: 2, encodages: 2 });
    expect(f.deposes).toHaveLength(1);
  });

  it("note VMAF seulement sur demande ; une panne de la mesure est avalée", async () => {
    const note = JSON.stringify({ frames: [{ metrics: { vmaf: 96 } }] });
    const long = { dureeSec: 60, plan: PLAN };
    const sans = lance("directe", long);
    expect(((await sans.resultat).mesures as Record<string, number>).vmaf).toBeUndefined();
    const avec = lance("directe", { ...long, mesurerQualite: true }, { lire: async () => note });
    expect((await avec.resultat).mesures).toMatchObject({ vmaf: 96, vmafMin: 96 });
    const panne = lance("directe", { ...long, mesurerQualite: true }, { lire: async () => "illisible" });
    expect(((await panne.resultat).mesures as Record<string, number>).vmaf).toBeUndefined();
    expect(panne.f.deposes).toHaveLength(1);
  });
});

describe("D-10 · les captures dans le rendu des animations", () => {
  const capture = (nom: string) => ({ id: "capture-inclinee", debut: 5, fin: 8, medias: [`capture-${nom}`], capture: { largeur: 800, hauteur: 600 } });

  it("l'image reçue est gardée ; celle qui n'est pas une image fait retirer sa plaquette, comptée, sans arrêter le rendu", async () => {
    const f = faux({ telecharger: async (url, fichier) => void writeFileSync(fichier, url === "png" ? Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) : "piste") });
    const d = demande({ ...PARAMETRES, plan: { elementsV4: [...PARAMETRES.plan.elementsV4, capture("a.png"), capture("b.png")] } });
    const r = await executerAnimation({ ...d, entrees: { ...d.entrees, "capture:a.png": "png", "capture:b.png": "autre" } }, contexte(), "directe", f.outils);
    const rendus = (f.rendus[0]!.inputProps as { elementsV4: { medias?: string[] }[] }).elementsV4;
    expect(rendus).toEqual([...PARAMETRES.plan.elementsV4, capture("a.png")]);
    expect(r.mesures).toMatchObject({ "captures-retirees": 1, plaquettes: rendus.length });
  });
});

describe("avant allumage : une seule page et le réglage du paquet séparé transmis (vide)", () => {
  it("les animations se rendent sur une seule page, quel que soit le réglage général", () => {
    expect(optionsRenduAnimation(18, false).concurrency).toBe(1);
    expect(optionsRenduAnimation(18, true).concurrency).toBe(1);
  });

  it("le conteneur de rendu reçoit STUDIO_RENDU_PAQUET_SEPARE, vide par défaut", () => {
    const compose = readFileSync("deploiement/docker-compose.yml", "utf8");
    const rendu = compose.slice(compose.indexOf("\n  studio-rendu:"), compose.indexOf("\n  studio-aligneur:") > compose.indexOf("\n  studio-rendu:") ? compose.indexOf("\n  studio-aligneur:") : undefined);
    expect(rendu).toContain("STUDIO_RENDU_PAQUET_SEPARE: ${STUDIO_RENDU_PAQUET_SEPARE:-}");
    expect(readFileSync("deploiement/env.exemple", "utf8")).toMatch(/^STUDIO_RENDU_PAQUET_SEPARE=$/m);
  });
});
