/** X-41 : comparaison du relevé de la face caméra et acceptations. Pur : aucune vidéo, aucun ffmpeg. */
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { changementsNonAcceptes, comparer, nouveauReleve, TOLERANCES } from "../../outils/references-facecam/comparer.mjs";
import { ecrireReleve, lancer, prisesAttendues } from "../../outils/references-facecam/relever.mjs";
import { PRISES } from "../../outils/banc-facecam/prises.mjs";

// Valeurs fictives : elles ne servent qu'aux comparaisons, ce n'est pas un relevé.
const prise = () => ({ cadence: 25, dureeSec: 10, coupes: [[0, 2], [3, 10]], niveauLufs: -14, creteDbtp: -1.5, peauLab: [70, 15, 25], decalageDebutMs: null as number | null, decalageFinMs: null as number | null });
const releve = () => ({ version: 1, ffmpeg: "6.1.1", prises: { verticale: prise() }, sousTitres: { verticale: [{ debutSec: 1, finSec: 2, yPx: 1500, taillePx: 80, mots: 3 }] }, acceptes: [] as { prise: string; mesure: string; avant: unknown; apres: unknown; raison: string }[] });
type Releve = ReturnType<typeof releve>;
const avec = (change: (r: Releve) => void, depart = releve()) => {
  const r = structuredClone(depart);
  change(r);
  return r;
};
const mesures = (b: Releve) => comparer(releve(), b).map((e) => e.mesure);

describe("comparer", () => {
  it("deux passages identiques : liste vide", () => {
    expect(comparer(releve(), releve())).toEqual([]);
  });

  it("les tolérances sont celles prévues", () => {
    expect(TOLERANCES).toEqual({ tempsMs: 40, lufs: 0.5, creteDb: 0.5, deltaE: 1, part: 0.01 });
  });

  const cas: [string, (r: Releve) => void, (r: Releve) => void][] = [
    ["dureeSec", (r) => void (r.prises.verticale.dureeSec = 10.04), (r) => void (r.prises.verticale.dureeSec = 10.041)],
    ["coupes[1].debut", (r) => void (r.prises.verticale.coupes[1][0] = 3.04), (r) => void (r.prises.verticale.coupes[1][0] = 3.041)],
    ["coupes[0].fin", (r) => void (r.prises.verticale.coupes[0][1] = 1.96), (r) => void (r.prises.verticale.coupes[0][1] = 1.959)],
    ["niveauLufs", (r) => void (r.prises.verticale.niveauLufs = -13.5), (r) => void (r.prises.verticale.niveauLufs = -13.4)],
    ["creteDbtp", (r) => void (r.prises.verticale.creteDbtp = -1), (r) => void (r.prises.verticale.creteDbtp = -0.9)],
    ["cadence", (r) => void (r.prises.verticale.cadence = 25.25), (r) => void (r.prises.verticale.cadence = 25.3)],
    ["sousTitres[0].debut", (r) => void (r.sousTitres.verticale[0].debutSec = 1.04), (r) => void (r.sousTitres.verticale[0].debutSec = 1.041)],
    ["sousTitres[0].fin", (r) => void (r.sousTitres.verticale[0].finSec = 2.04), (r) => void (r.sousTitres.verticale[0].finSec = 2.041)],
    ["sousTitres[0].yPx", (r) => void (r.sousTitres.verticale[0].yPx = 1515), (r) => void (r.sousTitres.verticale[0].yPx = 1516)],
    ["sousTitres[0].taillePx", (r) => void (r.sousTitres.verticale[0].taillePx = 80.8), (r) => void (r.sousTitres.verticale[0].taillePx = 80.9)],
  ];
  it.each(cas)("%s : juste dessous rien, juste dessus un écart", (nom, dessous, dessus) => {
    expect(mesures(avec(dessous))).toEqual([]);
    expect(mesures(avec(dessus))).toEqual([nom]);
  });

  it("couleur de peau : ΔE sous 1 rien, ΔE au-dessus de 1 un écart", () => {
    expect(mesures(avec((r) => void (r.prises.verticale.peauLab = [70.9, 15, 25])))).toEqual([]);
    const [ecart] = comparer(releve(), avec((r) => void (r.prises.verticale.peauLab = [72, 15, 25])));
    expect(ecart.mesure).toBe("peauLab");
    expect(ecart.ecart).toBeGreaterThan(1);
  });

  it("une coupe de plus, un mot de plus dans un sous-titre, un sous-titre de moins", () => {
    expect(mesures(avec((r) => void r.prises.verticale.coupes.push([11, 12])))).toEqual(["coupes"]);
    expect(mesures(avec((r) => void (r.sousTitres.verticale[0].mots = 4)))).toEqual(["sousTitres[0].mots"]);
    expect(mesures(avec((r) => void r.sousTitres.verticale.pop()))).toEqual(["sousTitres"]);
  });

  it("180 s contre 181,5 s : écart", () => {
    const long = (d: number) => avec((r) => void (r.prises.verticale.dureeSec = d));
    expect(comparer(long(180), long(181.5)).map((e) => e.mesure)).toEqual(["dureeSec"]);
  });

  it("une prise absente d'un côté", () => {
    const sans = avec((r) => void delete (r.prises as Partial<Releve["prises"]>).verticale);
    expect(comparer(releve(), sans).map((e) => e.mesure)).toEqual(["prise"]);
    expect(comparer(sans, releve()).map((e) => e.mesure)).toEqual(["prise"]);
  });

  it("décalage : null d'un seul côté = écart, jamais pris pour 0 ; 40 ms passe, 41 non", () => {
    const d = (x: number | null) => avec((r) => void (r.prises.verticale.decalageDebutMs = x));
    expect(comparer(d(null), d(0))).toHaveLength(1);
    expect(comparer(d(0), d(null))).toHaveLength(1);
    expect(comparer(d(0), d(40))).toEqual([]);
    expect(comparer(d(0), d(41))).toHaveLength(1);
  });

  it("mesure non finie : écart, même des deux côtés", () => {
    const nan = avec((r) => void (r.prises.verticale.niveauLufs = Number.NaN));
    expect(comparer(nan, structuredClone(nan))).toHaveLength(1);
  });

  it("autre version de ffmpeg : un seul écart, « ffmpeg », pas une liste", () => {
    const autre = avec((r) => {
      r.ffmpeg = "8.1.1";
      r.prises.verticale.dureeSec = 20;
    });
    expect(mesures(autre)).toEqual(["ffmpeg"]);
  });
});

describe("acceptations", () => {
  const change = () => avec((r) => void (r.prises.verticale.niveauLufs = -12));
  const ligne = { prise: "verticale", mesure: "niveauLufs", avant: -14, apres: -12, raison: "voix relevée" };
  const accepte = (l: Partial<typeof ligne>, r = change()) => avec((x) => void x.acceptes.push({ ...ligne, ...l }), r);

  it("valeur changée sans ligne, ou raison faite d'espaces : refusée", () => {
    expect(changementsNonAcceptes(releve(), change())).toHaveLength(1);
    expect(changementsNonAcceptes(releve(), accepte({ raison: "   " }))).toHaveLength(1);
    expect(changementsNonAcceptes(releve(), accepte({}))).toEqual([]);
  });

  it("une ancienne acceptation dont la raison est reformulée ne ressert pas", () => {
    const base = avec((r) => void r.acceptes.push({ ...ligne }));
    expect(changementsNonAcceptes(base, accepte({ raison: "voix remontée" }))).toHaveLength(1);
  });

  it("une vieille acceptation ne ressert pas", () => {
    expect(changementsNonAcceptes(releve(), accepte({ avant: -15 }))).toHaveLength(1);
    expect(changementsNonAcceptes(releve(), accepte({ apres: -11 }))).toHaveLength(1);
    // la même ligne, déjà présente dans la base, n'accepte pas un nouveau changement
    const base = avec((r) => void r.acceptes.push({ ...ligne }));
    expect(changementsNonAcceptes(base, accepte({}))).toHaveLength(1);
  });

  it("un changement sous la tolérance écrit à la main est refusé aussi", () => {
    expect(changementsNonAcceptes(releve(), avec((r) => void (r.prises.verticale.dureeSec = 10.01)))).toHaveLength(1);
  });

  it("nouveauReleve accepte ses propres changements avec la raison, pas sans", () => {
    const ecrit = nouveauReleve(releve(), change(), "voix relevée");
    expect(ecrit.prises.verticale.niveauLufs).toBe(-12);
    expect(ecrit.acceptes).toEqual([ligne]);
    expect(changementsNonAcceptes(releve(), ecrit)).toEqual([]);
    expect(changementsNonAcceptes(releve(), nouveauReleve(releve(), change(), ""))).toHaveLength(1);
  });

  it("dix petits glissements de 30 ms ne passent pas un par un", () => {
    let r: Parameters<typeof comparer>[0] = releve();
    for (let i = 1; i <= 10; i++) {
      const mesure = avec((x) => void (x.prises.verticale.dureeSec = 10 + i * 0.03));
      const ecarts = comparer(r, mesure);
      if (i === 1) {
        expect(ecarts).toEqual([]);
        r = nouveauReleve(r, mesure, "");
        expect(r.prises.verticale.dureeSec).toBe(10);
      } else expect(ecarts.map((e) => e.mesure)).toEqual(["dureeSec"]);
    }
  });
});

describe("acceptations à la chaîne", () => {
  const ligne = (avant: number, apres: number, raison = "voulu") => ({ prise: "verticale", mesure: "niveauLufs", avant, apres, raison });
  const a = (lufs: number, ...acceptes: ReturnType<typeof ligne>[]) => avec((r) => {
    r.prises.verticale.niveauLufs = lufs;
    r.acceptes = acceptes;
  });
  const refuses = (ancien: Releve, nouveau: Releve) => changementsNonAcceptes(ancien, nouveau).map((c) => c.mesure);

  it("deux écarts acceptés l'un après l'autre couvrent le changement total", () => {
    expect(refuses(a(-14), a(-11, ligne(-14, -12), ligne(-12, -11)))).toEqual([]);
  });

  it("chaîne produite par deux réécritures du relevé", () => {
    const premier = nouveauReleve(a(-14), a(-12), "voulu");
    const second = nouveauReleve(premier, a(-11), "voulu aussi");
    expect(refuses(a(-14), second as unknown as Releve)).toEqual([]);
  });

  it("chaîne rompue, maillon sans raison ou qui s'arrête avant la valeur : refusé", () => {
    for (const nouveau of [a(-11, ligne(-14, -12), ligne(-13, -11)), a(-11, ligne(-14, -12), ligne(-12, -11, " ")), a(-11, ligne(-14, -12))]) {
      expect(refuses(a(-14), nouveau)).toEqual(["niveauLufs"]);
    }
  });

  it("une chaîne déjà présente dans l'ancien relevé ne sert pas une seconde fois", () => {
    const lignes = [ligne(-14, -12), ligne(-12, -11)];
    expect(refuses(a(-14, ...lignes), a(-11, ...lignes))).toEqual(["niveauLufs"]);
  });
});

describe("relever : garde-fous", () => {
  const dossier = mkdtempSync(join(tmpdir(), "references-facecam-"));
  afterAll(() => rm(dossier, { recursive: true }));
  const racine = resolve(__dirname, "../..");
  const ids = PRISES.map((p) => p.id);

  it("une prise disparue du banc reste attendue ; une prise hors banc n'impose pas celles du banc", () => {
    expect(prisesAttendues(ids.slice(1), undefined)).toContain(ids[0]);
    expect(prisesAttendues(["essai-reel"], undefined)).toEqual(["essai-reel"]);
    expect(prisesAttendues(["essai-reel"], { prises: { autre: {} } })).toEqual(["autre", "essai-reel"]);
  });

  it("huit prises au lieu de neuf : sortie 1", async () => {
    for (const id of ids.slice(1)) writeFileSync(join(dossier, `${id}-montee.mp4`), "");
    const messages: string[] = [];
    expect(await lancer(["--dossier", dossier, "--reference", join(dossier, "absent.json")], (m) => messages.push(m))).toBe(1);
    expect(messages.join("\n")).toContain(ids[0]);
  });

  it("écrire dans le dépôt un relevé avec une prise hors du banc : refusé", () => {
    const cible = join(racine, "outils/references-facecam/essai-refuse.json");
    const hors = { ...releve(), prises: { "essai-reel": prise() }, sousTitres: {} };
    expect(() => ecrireReleve(cible, hors, undefined, "r")).toThrow(/hors du banc/);
    expect(existsSync(cible)).toBe(false);
    ecrireReleve(join(dossier, "ailleurs.json"), hors, undefined, "");
    expect(existsSync(join(dossier, "ailleurs.json"))).toBe(true);
  });

  it("réécrire dans le dépôt une valeur changée sans raison : refusé", () => {
    const cible = join(racine, "outils/references-facecam/essai-refuse.json");
    expect(() => ecrireReleve(cible, change2(), releve(), "  ")).toThrow(/raison/);
    expect(existsSync(cible)).toBe(false);
  });
  const change2 = () => avec((r) => void (r.prises.verticale.niveauLufs = -12));
});

describe("workflow references-facecam", () => {
  const yml = readFileSync(resolve(__dirname, "../../.github/workflows/references-facecam.yml"), "utf8");
  const code = yml.split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");

  it("se lance sur toute demande : aucun filtre de chemins, image fixée, aucun secret, lecture seule", () => {
    expect(code).toMatch(/pull_request:\n\s+branches: \[master\]/);
    expect(code).not.toMatch(/paths(-ignore)?:/);
    expect(code).toContain("runs-on: ubuntu-24.04");
    expect(code).not.toContain("secrets.");
    expect(code).toMatch(/permissions:\n\s+contents: read\n/);
  });

  it("pendant le contrôle, des sous-titres déplacés exprès n'arrêtent pas avant le relevé", () => {
    // Avec REFERENCES_SORTIE, la comparaison est laissée à `relever.mjs`, qui connaît les acceptations.
    const essai = readFileSync(resolve(__dirname, "positions.test.ts"), "utf8");
    expect(essai).toMatch(/it\.skipIf\([^\n]*process\.env\.REFERENCES_SORTIE[^\n]*positions égales à releve\.json/);
  });

  it("une partie réelle sautée est rouge, et seul le relevé est déposé", () => {
    expect(code).toContain("mesures.json");
    expect(code.match(/upload-artifact/g)).toHaveLength(1);
    expect(code).toMatch(/path: \$\{\{ runner\.temp \}\}\/releve-mesure\/releve\.json/);
  });
});
