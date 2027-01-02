/** X-09 : le tableau de recette (`outils/releve-facecam/recette.mjs`) et son mode d'emploi, sur des données FABRIQUÉES. */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { CommandeFabrication } from "@/domaine/types";
import { creerFacecamSimule } from "@/fournisseurs/facecam";
import { avancerChaine, etatChaineInitial, type DependancesChaine, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { lireOptions } from "../../outils/mesures-facecam/avant-apres.mjs";
import { PRISES } from "../../outils/banc-facecam/prises.mjs";
import { enMarkdown, NOMS_PRISES, tableauRecette } from "../../outils/releve-facecam/recette.mjs";
import { relever } from "../../outils/releve-facecam/relever.mjs";

const RACINE = resolve(__dirname, "../..");
const OUTIL = join(RACINE, "outils/releve-facecam/recette.mjs");
const dossier = mkdtempSync(join(tmpdir(), "recette-"));
afterAll(() => rmSync(dossier, { recursive: true, force: true }));

const releve = (nom: string, extra: Record<string, unknown> = {}) => ({
  video: `vid-${nom}`, version: `ver-${nom}`, numero: 1, dureeSec: 600, prete: true,
  essais: { son: 1, cadrage: 2 }, dureeParEtape: { son: { calculSec: 120, attenteSec: 600 }, cadrage: { calculSec: 60, attenteSec: 5 } }, picMemoire: 1500,
  controles: { reussi: 5, averti: 1, rate: 0, "non-fait": 0 }, style: 4, chaine: "chaine-facecam-1", versionCode: "non mesuré",
  cout: { centimes: 8, devise: "EUR" }, ...extra,
});
const prises = NOMS_PRISES.map((nom) => ({ nom, version: `ver-${nom}`, dureePriseSec: 180 }));
const releves = NOMS_PRISES.map((nom) => releve(nom));
const montre = NOMS_PRISES.map((nom) => ({ nom, envoiSec: 40, interventions: 0, constats: [] as { instantSec: number; quoi: string; grave: boolean }[] }));
const avec = (i: number, extra: Record<string, unknown>) => releves.map((r, j) => (j === i ? { ...r, ...extra } : r));
const ligne = (t: ReturnType<typeof tableauRecette>, nom: string) => t.lignes.find((l) => l.ligne === nom)!.valeurs;

describe("X-09 · tableau de recette", () => {
  it("trois prises complètes, sans intervention ni constat grave : prêt à être regardé", () => {
    const t = tableauRecette(releves, prises, montre);
    expect(t.manques).toEqual([]);
    expect(t.pret).toBe(true);
    expect(ligne(t, "temps pour une minute de prise (s)")).toEqual(["200", "200", "200"]);
  });

  it("deux prises, ou trois fois la même : pas prêt", () => {
    expect(tableauRecette(releves, prises.slice(0, 2), montre).pret).toBe(false);
    const memes = prises.map((p) => ({ ...p, version: prises[0].version }));
    expect(tableauRecette(releves, memes, montre).pret).toBe(false);
  });

  it("un temps manquant n'est jamais 0 : « non mesuré », pas prêt", () => {
    for (const champ of ["dureeSec", "dureeParEtape"]) {
      const t = tableauRecette(avec(1, { [champ]: "non mesuré" }), prises, montre);
      expect(t.pret, champ).toBe(false);
      expect(enMarkdown(t)).toContain("non mesuré");
      expect(t.manques.join(" "), champ).toContain(NOMS_PRISES[1]);
    }
  });

  it("une étape sans temps de calcul ou sans attente : un manque par étape, pas prêt", () => {
    const son = { calculSec: 120, attenteSec: 600 };
    const cas = [{ son }, { son, cadrage: { calculSec: 60, attenteSec: "non mesuré" } }];
    for (const dureeParEtape of cas) {
      const t = tableauRecette(avec(1, { dureeParEtape }), prises, montre);
      expect(t.pret).toBe(false);
      expect(t.manques).toEqual([`${NOMS_PRISES[1]} : temps de l'étape cadrage non mesuré`]);
    }
    // Étape sans temps sur les trois vidéos : elle apparaît quand même, grâce à ses essais.
    const partout = tableauRecette(releves.map((r) => ({ ...r, dureeParEtape: { son } })), prises, montre);
    expect(partout.pret).toBe(false);
    expect(ligne(partout, "calcul · cadrage (s)")).toEqual(["non mesuré", "non mesuré", "non mesuré"]);
  });

  it("l'étape facultative « controle » n'est exigée d'aucune prise, mais reste au tableau", () => {
    const essayee = avec(0, { essais: { son: 1, cadrage: 2, controle: 1 }, dureeParEtape: { ...releves[0].dureeParEtape, controle: { calculSec: 30, attenteSec: 2 } } });
    const t = tableauRecette(essayee, prises, montre);
    expect(t.manques).toEqual([]);
    expect(t.pret).toBe(true);
    expect(ligne(t, "calcul · controle (s)")).toEqual(["30", "non mesuré", "non mesuré"]);
    // Essayée sans aucun temps : pas un manque non plus.
    expect(tableauRecette(avec(1, { essais: { son: 1, cadrage: 2, controle: 1 } }), prises, montre).manques).toEqual([]);
  });

  it("deux lignes de parcours pour la même prise : pas prêt, même si la première est sans défaut", () => {
    const double = [...montre, { ...montre[0], constats: [{ instantSec: 3, quoi: "son", grave: true }] }];
    const t = tableauRecette(releves, prises, double);
    expect(t.pret).toBe(false);
    expect(t.manques.join(" ")).toContain(`${NOMS_PRISES[0]} : parcours noté plusieurs fois`);
  });

  it("coût inconnu : « coût non connu », pas prêt", () => {
    const t = tableauRecette(avec(2, { cout: "non mesuré" }), prises, montre);
    expect(ligne(t, "coût réel")[2]).toBe("coût non connu");
    expect(t.pret).toBe(false);
  });

  it("vidéo non livrée, intervention, ou parcours non noté : pas prêt", () => {
    expect(tableauRecette(avec(0, { prete: false }), prises, montre).pret).toBe(false);
    expect(tableauRecette(releves, prises, montre.map((m, i) => (i ? m : { ...m, interventions: 1 }))).pret).toBe(false);
    expect(tableauRecette(releves, prises).pret).toBe(false);
    expect(ligne(tableauRecette(releves, prises), "vidéo livrée sans intervention")).toEqual(["non mesuré", "non mesuré", "non mesuré"]);
  });

  it("un constat grave bloque et donne son instant", () => {
    const t = tableauRecette(releves, prises, montre.map((m, i) => (i ? m : { ...m, constats: [{ instantSec: 42, quoi: "coupe", grave: true }] })));
    expect(t.pret).toBe(false);
    expect(t.manques.join(" ")).toContain("coupe à 42 s");
  });

  it("l'attente n'est pas comptée comme du calcul : deux lignes", () => {
    const t = tableauRecette(releves, prises, montre);
    expect(ligne(t, "calcul · son (s)")[0]).toBe("120");
    expect(ligne(t, "attente · son (s)")[0]).toBe("600");
  });

  it("« prêt » n'est jamais « publiable » : la phrase est sous le tableau", () => {
    expect(enMarkdown(tableauRecette(releves, prises, montre))).toContain("jamais que c'est publiable");
  });
});

describe("X-09 · en ligne de commande", () => {
  const ecrire = (nom: string, donnees: unknown) => {
    const f = join(dossier, nom);
    writeFileSync(f, JSON.stringify(donnees));
    return f;
  };
  const version = (nom: string) => ({
    id: `ver-${nom}`, videoId: `vid-${nom}`, numero: 1, statut: "prete", commande: { formatId: "facecam", script: "PHRASE SECRET" }, coutReel: { centimes: 8, devise: "EUR" },
    projetMontage: { facecam: "https://exemple.invalid/adresse-signee?jeton=SECRET", controleFin: { lignes: [{ etat: "reussi", detail: "SECRET" }] } },
  });
  const travail = (nom: string) => ({
    id: `t-${nom}`, type: "fabrication", versionId: `ver-${nom}`, titre: "TITRE SECRET", debuteLe: "2026-03-01T10:00:00.000Z", termineLe: "2026-03-01T10:10:00.000Z",
    parametres: { chaine: { travaux: { son: { essais: 1, resultat: { texte: "PHRASE SECRET", source: "https://exemple.invalid/SECRET", calcul: { dureeSec: 120, attenteSec: 5, picMo: 900 } } } } } },
  });
  const lancer = (p: unknown, m: unknown = montre, t: string = ecrire("travaux.json", NOMS_PRISES.map(travail))) =>
    spawnSync(process.execPath, [OUTIL, "--travaux", t, "--versions", ecrire("versions.json", NOMS_PRISES.map(version)), "--prises", ecrire("prises.json", p), "--montre", ecrire("montre.json", m)], { cwd: dossier, encoding: "utf8" });

  it("écrit le tableau à l'écran, sans texte dit ni adresse, et n'écrit aucun fichier", () => {
    const r = lancer(prises);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain("Prêt à être regardé : oui");
    expect(r.stdout + r.stderr).not.toMatch(/SECRET|exemple\.invalid/);
    expect(readdirSync(dossier).filter((f) => f !== "maison").sort()).toEqual(["montre.json", "prises.json", "travaux.json", "versions.json"]);
  });

  it("nom de prise inconnu, absent ou répété : sortie 1, sans recopier le contenu", () => {
    for (const p of [prises.slice(0, 2), [...prises.slice(0, 2), prises[0]], [...prises.slice(0, 2), { ...prises[2], nom: "SECRET" }], [...prises, prises[0]]]) {
      const r = lancer(p);
      expect(r.status).toBe(1);
      expect(r.stdout + r.stderr).not.toMatch(/SECRET/);
    }
  });

  it("une phrase libre dans montre.json ou un fichier illisible : sortie 1, rien ne sort", () => {
    const phrase = lancer(prises, montre.map((m) => ({ ...m, constats: [{ instantSec: 1, quoi: "PHRASE SECRET", grave: false }] })));
    expect(phrase.status).toBe(1);
    writeFileSync(join(dossier, "casse.json"), "PHRASE SECRET {");
    const casse = lancer(prises, montre, join(dossier, "casse.json"));
    expect(casse.status).toBe(1);
    expect(phrase.stdout + phrase.stderr + casse.stdout + casse.stderr).not.toMatch(/SECRET/);
  });

  it("un nom de prise répété dans montre.json : sortie 1, rien ne sort", () => {
    const r = lancer(prises, [...montre, { ...montre[0], constats: [{ instantSec: 3, quoi: "son", grave: true }] }]);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe("");
  });

  it("arguments manquants : sortie 2", () => {
    expect(spawnSync(process.execPath, [OUTIL], { encoding: "utf8" }).status).toBe(2);
  });
});

describe("X-09 · une prise du banc, de la chaîne simulée au tableau", () => {
  it("tableau complet pour cette prise", async () => {
    const prise = PRISES[0];
    const facecam = creerFacecamSimule();
    const suivre = facecam.suivre;
    const mots = prise.mots.map((m) => ({ mot: m.texte, debutSec: m.debut, finSec: m.fin }));
    const deps: DependancesChaine = {
      facecam: {
        ...facecam,
        // Résultats simulés, avec le temps de calcul que l'aligneur rendra (valeurs fabriquées).
        suivre: (async (route, id) => {
          const r = route === "transcrire" ? { statut: "termine" as const, resultat: { transcriptionCle: `simulation/${prise.id}`, dureeSec: prise.dureeSec, mots } } : await suivre(route, id);
          return r.statut === "termine" ? { ...r, resultat: { ...r.resultat, calcul: { dureeSec: 10, attenteSec: 2, picMo: 400 } } } : r;
        }) as typeof facecam.suivre,
      },
    };
    const commande = {
      videoId: "vid-banc", formatId: "facecam", moteurId: "montage-facecam", ratios: ["9:16"], dureeCibleSec: prise.dureeSec,
      script: { blocs: [], texteComplet: mots.map((m) => m.mot).join(" ") }, distribution: [{ role: "Face caméra", source: "rush" }],
      prises: [{ id: "p1", partie: "version", cle: `banc/${prise.id}.mp4`, mime: "video/mp4", dureeSec: prise.dureeSec, segmentIds: [] }],
      briques: { etalonnage: true, "sous-titres": true, "mention-ia": false }, styles: { lut: null }, entrees: {}, reglages: {}, plans: [], prononciations: [],
    } as unknown as CommandeFabrication;
    let etat: EtatChaine = etatChaineInitial();
    for (let i = 0; i < 30 && !etat.fini && !etat.echec; i++) etat = await avancerChaine(etat, commande, { travailId: "t", versionId: "ver-banc" }, deps);
    expect(etat.fini).toBe(true);
    const travaux = [{ id: "t", type: "fabrication", versionId: "ver-banc", debuteLe: "2026-03-01T10:00:00.000Z", termineLe: "2026-03-01T10:05:00.000Z", parametres: { chaine: etat } }];
    const versions = [{ id: "ver-banc", videoId: "vid-banc", numero: 1, commande, coutReel: { centimes: 3, devise: "EUR" }, projetMontage: { controleFin: { lignes: [{ etat: "reussi" }] } } }];
    const lus = (relever(travaux, versions) as Parameters<typeof tableauRecette>[0]).map((r) => ({ ...r, prete: true }));
    const t = tableauRecette(lus, [{ nom: NOMS_PRISES[0], version: "ver-banc", dureePriseSec: prise.dureeSec }], montre);
    for (const l of t.lignes) expect(l.valeurs[0], l.ligne).not.toMatch(/non (mesuré|connu)/);
    expect(t.pret).toBe(false); // les deux autres prises manquent
  });
});

describe("X-09 · mode d'emploi", () => {
  const mode = () => readFileSync(join(RACINE, "docs/facecam/RECETTE.md"), "utf8");

  it("la commande des mesures d'image et de son porte les trois prises et un dossier de sortie", () => {
    const commande = /pnpm exec tsx outils\/mesures-facecam\/avant-apres\.mjs([^\n`]*)/.exec(mode())![1];
    const options = lireOptions(commande.trim().split(/\s+/));
    expect(options.videos).toHaveLength(3);
    expect(options.sortie).toBeTruthy();
    expect(options.reel).toBe(true); // sans « --reel », le rapport est factice
  });

  it("l'extraction citée laisse travaux.json et versions.json sur le disque", () => {
    const bloc = [...mode().matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]).find((b) => b.includes("docker exec"))!;
    expect(bloc).toBeDefined();
    const maison = join(dossier, "maison");
    mkdirSync(join(maison, "bin"), { recursive: true });
    writeFileSync(join(maison, "bin/docker"), "#!/bin/sh\necho '[]'\n", { mode: 0o755 });
    const r = spawnSync("bash", ["-euc", bloc], { env: { ...process.env, HOME: maison, PATH: `${join(maison, "bin")}:${process.env.PATH}` }, encoding: "utf8" });
    expect(r.status, r.stderr).toBe(0);
    for (const nom of ["travaux", "versions"]) expect(readFileSync(join(maison, "recette", `${nom}.json`), "utf8").trim()).toBe("[]");
  });

  it("aucun prix, aucune adresse, et chaque commande citée existe dans le dépôt", () => {
    const texte = readFileSync(join(RACINE, "docs/facecam/RECETTE.md"), "utf8");
    expect(texte).not.toMatch(/\d\s*(€|\$|euros?\b|dollars?\b)|https?:\/\/|\b\d{1,3}(\.\d{1,3}){3}\b|@/i);
    for (const nom of NOMS_PRISES) expect(texte).toContain(nom);
    const cites = [...new Set(texte.match(/\b(?:outils|deploiement|docs)\/[\w./-]+\.(?:mjs|mts|ts|sh|md)\b/g))];
    expect(cites.length).toBeGreaterThanOrEqual(4);
    for (const f of cites) expect(existsSync(join(RACINE, f)), f).toBe(true);
  });
});
