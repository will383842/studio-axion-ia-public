/** X-40 : le relevé par vidéo (outils/releve-facecam/relever.mjs), sur des documents fabriqués. */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const OUTIL = resolve(__dirname, "../../outils/releve-facecam/relever.mjs");
const dossier = mkdtempSync(join(tmpdir(), "releve-"));
afterAll(() => rmSync(dossier, { recursive: true, force: true }));

const versions = [
  {
    id: "ver-1", videoId: "vid-1", numero: 2, creeLe: "2026-03-01T10:00:00.000Z", commande: { formatId: "facecam", script: "TEXTE DIT SECRET" }, coutReel: { centimes: 8, devise: "EUR" },
    projetMontage: {
      chaine: "chaine-facecam-1", styleNumero: 4, facecam: "https://exemple.invalid/adresse-signee",
      controleFin: { version: 1, lignes: [{ cle: "taille", ratio: "9:16", etat: "reussi", detail: "DETAIL LIBRE" }, { cle: "son", ratio: "9:16", etat: "reussi" }, { cle: "cadence", ratio: "9:16", etat: "averti" }] },
    },
  },
  { id: "ver-2", videoId: "vid-2", numero: 1, commande: { formatId: "facecam" } },
  { id: "ver-3", videoId: "vid-3", numero: 1, commande: { formatId: "avatar" } },
];
const travaux = [
  { id: "t1", type: "fabrication", versionId: "ver-1", titre: "TITRE SECRET", statut: "termine", creeLe: "2026-03-01T10:00:00.000Z", debuteLe: "2026-03-01T10:01:00.000Z", termineLe: "2026-03-01T10:11:00.000Z", parametres: { chaine: { travaux: { cadrage: { essais: 2, resultat: { texte: "TEXTE DIT SECRET" } }, mots: { essais: 0 } } } } },
];

function lancer(t: unknown, v: unknown, plus: string[] = []) {
  writeFileSync(join(dossier, "t.json"), JSON.stringify(t));
  writeFileSync(join(dossier, "v.json"), JSON.stringify(v));
  return spawnSync(process.execPath, [OUTIL, "--travaux", join(dossier, "t.json"), "--versions", join(dossier, "v.json"), ...plus], { cwd: dossier, encoding: "utf8" });
}
const lignes = (s: string) => s.trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>);

describe("X-40 · relevé par vidéo", () => {
  it("une ligne par vidéo face caméra, avec ses nombres", () => {
    const r = lancer(travaux, versions);
    expect(r.status, r.stderr).toBe(0);
    const l = lignes(r.stdout);
    expect(l).toHaveLength(2);
    expect(l[0]).toEqual({
      video: "vid-1", version: "ver-1", numero: 2, dureeSec: 600, essais: { cadrage: 2, mots: 0 }, dureeParEtape: "non mesuré", picMemoire: "non mesuré",
      controles: { reussi: 2, averti: 1, rate: 0, "non-fait": 0 }, style: 4, chaine: "chaine-facecam-1", versionCode: "non mesuré", cout: { centimes: 8, devise: "EUR" },
    });
  });

  it("champ manquant = « non mesuré », jamais 0", () => {
    const l = lignes(lancer(travaux, versions).stdout)[1];
    for (const k of ["dureeSec", "essais", "controles", "style", "chaine", "versionCode", "cout"]) expect(l[k], k).toBe("non mesuré");
  });

  it("ni titre, ni texte dit, ni adresse, ni détail libre ; rien n'est écrit sur le disque", () => {
    const r = lancer(travaux, versions);
    expect(r.stdout).not.toMatch(/SECRET|exemple\.invalid|DETAIL LIBRE/);
    expect(readdirSync(dossier).sort()).toEqual(["t.json", "v.json"]);
  });

  it("accepte des documents enveloppés { data } (extraction de la table)", () => {
    const r = lancer(travaux.map((data) => ({ id: data.id, data })), versions.map((data) => ({ id: data.id, data })));
    expect(lignes(r.stdout)).toHaveLength(2);
  });

  it("arguments manquants ou fichier illisible : code différent de 0", () => {
    expect(spawnSync(process.execPath, [OUTIL], { encoding: "utf8" }).status).toBe(2);
    expect(spawnSync(process.execPath, [OUTIL, "--travaux", "absent.json", "--versions", "absent.json"], { encoding: "utf8" }).status).toBe(1);
  });
});

describe("X-09 · durée par étape et mémoire", () => {
  const avecCalcul = [
    {
      ...travaux[0],
      parametres: {
        chaine: {
          travaux: {
            son: { essais: 1, resultat: { calcul: { dureeSec: 120, attenteSec: 600, picMo: 900 } } },
            cadrage: { essais: 1, resultat: { calcul: { dureeSec: 30, picMo: 1500 } } },
            mots: { essais: 0, resultat: { calcul: { dureeSec: "ADRESSE SECRET", picMo: null } } },
          },
        },
      },
    },
  ];

  it("lus dans `resultat.calcul` de chaque étape : calcul et attente à part, mémoire la plus haute", () => {
    const r = lancer(avecCalcul, versions);
    const l = lignes(r.stdout)[0];
    expect(l.dureeParEtape).toEqual({ son: { calculSec: 120, attenteSec: 600 }, cadrage: { calculSec: 30, attenteSec: "non mesuré" } });
    expect(l.picMemoire).toBe(1500);
    expect(r.stdout).not.toMatch(/SECRET/);
  });

  it("ancienne vidéo sans `calcul` : « non mesuré », jamais 0", () => {
    const l = lignes(lancer(travaux, versions).stdout)[0];
    expect([l.dureeParEtape, l.picMemoire]).toEqual(["non mesuré", "non mesuré"]);
  });
});
