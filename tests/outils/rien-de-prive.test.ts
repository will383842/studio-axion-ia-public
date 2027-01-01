// [X-04] Garde « rien de privé dans le dépôt public ».
// Tous les cas piégés sont FABRIQUÉS à l'exécution (morceaux assemblés), jamais écrits en clair, jamais réels.
import { afterAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import {
  chercherFuites, rediger, DOSSIERS_MEDIAS_PERMIS, EXCEPTIONS_NOMMEES, PLAFOND_BANC_COUPES_OCTETS,
} from "../../outils/gardes/rien-de-prive.mjs";

type Fichier = { chemin: string; ajout: boolean; octets: number | null; lignesAjoutees: { numero: number; texte: string }[] | null; contenu?: string };
type Fuite = { motif: string; gravite: string; fichier: string; ligne: number | null };
type Demande = { fichiers?: Fichier[]; textePr?: string; motsClients?: string[] | null; motsFondateur?: string[] | null };

const client = ["Zor", "blax"].join("");
const prenom = ["Quen", "tibor"].join("");
const chercher = (d: Demande) =>
  chercherFuites({ fichiers: [], textePr: "", motsClients: [client], motsFondateur: [prenom], ...d }) as Fuite[];
const rouges = (d: Demande) => chercher(d).filter((f) => f.gravite === "rouge").map((f) => f.motif);
const f = (chemin: string, lignes: string[] | null = [], plus: Partial<Fichier> = {}): Fichier => ({
  chemin, ajout: true, octets: 100,
  lignesAjoutees: lignes && lignes.map((texte, i) => ({ numero: i + 1, texte })),
  ...plus,
});

// Valeurs piégées, assemblées.
const EUR = String.fromCharCode(0x20ac);
const USD = String.fromCharCode(36);
const montant = (unite: string) => [String(40 + 2), unite].join(" ");
const ipPublique = () => [52, 14, 200, 7].join(".");
const cheminWindows = () => ["C:", "Users", "personne-inventee", "video.txt"].join("\\");
const cheminUnix = () => ["", "home", "personne-inventee", "notes"].join("/");
const cle = () => ["gh", "p_"].join("") + "a1B2c3D4".repeat(5);
const jetonAffecte = () => ["API", "_TO", "KEN"].join("") + "=" + "9fK2mQ7x".repeat(4);
const enTeteCle = () => ["-----BEGIN ", "PRIVATE", " KEY-----"].join("");

describe("dix demandes piégées : toutes rouges", () => {
  const pieges: [string, Demande, string, string][] = [
    ["média neuf hors des dossiers permis", { fichiers: [f("docs/perso/essai.MP4", null)] }, "media-hors-dossier", ""],
    ["chemin personnel", { fichiers: [f("src/a.ts", [`const d = "${cheminWindows()}";`])] }, "chemin-personnel", cheminWindows()],
    ["adresse IP publique", { fichiers: [f("scripts/a.sh", [`ssh deploi@${ipPublique()}`])] }, "adresse-ip", ipPublique()],
    ["clé à préfixe connu", { fichiers: [f("src/a.ts", [`const c = "${cle()}";`])] }, "cle", cle()],
    ["prix écrit", { fichiers: [f("src/app/a.tsx", [`<p>${montant(EUR)}</p>`])] }, "prix-ecrit", montant(EUR)],
    ["nom de client", { fichiers: [f("docs/a.md", [`Montage pour ${client.toUpperCase()}.`])] }, "nom-client", client],
    ["phrase interdite", { fichiers: [f("docs/a.md", [`Demandé par ${prenom}.`])] }, "phrase-interdite", prenom],
    ["secret dans le texte de la demande", { textePr: `Essai avec ${jetonAffecte()}` }, "cle", jetonAffecte()],
    ["média renommé vers un dossier refusé", { fichiers: [f("public/luts/apercu.png", null, { ajout: true })] }, "media-hors-dossier", ""],
    ["clé dans un fichier à extension inhabituelle", { fichiers: [f("outils/notes.xyz", ["", enTeteCle()])] }, "cle", enTeteCle()],
  ];
  it.each(pieges)("%s", (_nom, demande, motif, valeur) => {
    const fuites = chercher(demande);
    expect(rouges(demande)).toEqual([motif]);
    const message = rediger(fuites) as string;
    const fichier = demande.fichiers?.[0].chemin ?? "texte de la demande";
    expect(message).toContain(motif);
    expect(message).toContain(fichier);
    if (valeur) {
      expect(message.toLowerCase()).not.toContain(valeur.toLowerCase());
      expect(JSON.stringify(fuites).toLowerCase()).not.toContain(valeur.toLowerCase());
    }
  });

  it("autres formes de chaque motif", () => {
    const l = (texte: string) => rouges({ fichiers: [f("src/a.ts", [texte])] });
    expect(l(cheminUnix())).toEqual(["chemin-personnel"]);
    expect(l(["", "Users", "personne", "x"].join("/"))).toEqual(["chemin-personnel"]);
    expect(l(`"${["C:", "Users", "personne"].join("\\\\")}"`)).toEqual(["chemin-personnel"]);
    expect(l(`http://${ipPublique()}:3000/`)).toEqual(["adresse-ip"]);
    for (const u of [EUR, USD, "EUR", "USD", "euros", "dollar"]) expect(l(`// coûte ${montant(u)}.`), u).toEqual(["prix-ecrit"]);
    expect(l(["sk", "-ant-", "api03-"].join("") + "Ab1".repeat(20))).toEqual(["cle"]);
    expect(l(`const clientSecret = "${"0a1b2c3d".repeat(4)}";`)).toEqual(["cle"]);
    expect(l(`ordre de ${prenom.toLowerCase()}`)).toEqual(["phrase-interdite"]);
  });

  it("nom de client dans un nom de fichier neuf : rouge, et le nom est masqué dans le message", () => {
    const demande = { fichiers: [f(`docs/formats/${client.toLowerCase()}-v2.png`, null)] };
    expect(rouges(demande)).toEqual(["nom-client"]);
    expect((rediger(chercher(demande)) as string).toLowerCase()).not.toContain(client.toLowerCase());
  });
});

describe("dix demandes saines : toutes vertes", () => {
  const saines: [string, Demande][] = [
    ["image dans un dossier permis", { fichiers: [f("docs/formats/a.png", null)] }],
    ["son FLAC du banc de coupes", { fichiers: [f("tests/fixtures/banc-coupes/son-1.flac", null)] }],
    ["numéro de version", { fichiers: [f("src/a.ts", [`const v = "version ${[14, 2, 5, 1].join(".")}";`, `"Chrome/${[120, 0, 0, 0].join(".")} Safari"`])] }],
    ["adresses locales, privées et de documentation", { fichiers: [f("src/a.ts", ["127.0.0.1 0.0.0.0 10.0.0.5 192.168.1.4 172.16.0.1 203.0.113.9"])] }],
    ["montant calculé", { fichiers: [f("src/a.ts", [`const t = \`environ \${euros} ${EUR}\`;`])] }],
    ["montant dans un essai", { fichiers: [f("src/a.test.ts", [`expect(t).toBe("${montant(EUR)}");`]), f("tests/b.ts", [montant(EUR)])] }],
    ["centimes", { fichiers: [f("src/a.ts", ["// environ 8 centimes"])] }],
    ["fichier supprimé", { fichiers: [f("docs/perso/a.mp4", null, { ajout: false, octets: null })] }],
    ["média existant modifié hors des dossiers permis", { fichiers: [f("public/luts/a.png", null, { ajout: false })] }],
    ["code ordinaire", { fichiers: [f("src/a.ts", [
      "const cacheKey = \"carrousel-2027-fond-clair-v2\";",
      "const token = creerJetonDeSession2(utilisateur);",
      "GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}",
      `remplacer(/(a)/, "${USD}1${USD}2");`,
      `const d = "${["", "home", "runner", "work"].join("/")}";`,
      `const u = "https://exemple.test/home/accueil"; // ordre de passage, ${client}isme`,
    ])] }],
  ];
  it.each(saines)("%s", (_nom, demande) => {
    expect(chercher(demande)).toEqual([]);
  });
});

describe("listes, avertissements et plafond", () => {
  it("les listes sont figées", () => {
    expect(Object.isFrozen(DOSSIERS_MEDIAS_PERMIS)).toBe(true);
    expect(Object.isFrozen(EXCEPTIONS_NOMMEES)).toBe(true);
    expect(DOSSIERS_MEDIAS_PERMIS).toHaveLength(19);
    for (const c of EXCEPTIONS_NOMMEES as string[]) expect(fs.existsSync(c), c).toBe(true);
    expect((EXCEPTIONS_NOMMEES as string[]).filter((c) => c.includes("/prise-"))).toHaveLength(4);
  });
  it("secret absent ou vide : avertissement, jamais un succès muet", () => {
    for (const absent of [null, []]) {
      const r = chercher({ motsClients: absent });
      expect(r).toEqual([{ motif: "secret-absent", gravite: "avertissement", fichier: "réglages de GitHub", ligne: null }]);
    }
    expect(chercher({ motsClients: null, motsFondateur: null })).toHaveLength(2);
  });
  it("chaque image jointe au texte de la demande : un avertissement", () => {
    const adresse = ["https://github.com", "user-attachments", "assets", "abc"].join("/");
    const r = chercher({ textePr: `![capture](${adresse})\n<img src="x">\n${adresse}` });
    expect(r.map((x) => [x.motif, x.gravite, x.ligne])).toEqual([1, 2, 3].map((n) => ["image-jointe", "avertissement", n]));
  });
  it("workflow ajouté ou modifié qui publie des pièces : avertissement", () => {
    const publie = "      - uses: actions/upload-artifact@v4";
    const attendu = [{ motif: "piece-publiee", gravite: "avertissement", fichier: ".github/workflows/a.yml", ligne: null }];
    expect(chercher({ fichiers: [f(".github/workflows/a.yml", [publie])] })).toEqual(attendu);
    expect(chercher({ fichiers: [f(".github/workflows/a.yml", ["# autre"], { ajout: false, contenu: publie })] })).toEqual(attendu);
    expect(chercher({ fichiers: [f(".github/workflows/a.yml", [], { ajout: false, octets: null })] })).toEqual([]);
  });
  it("banc de coupes : le plafond passe, un octet de plus rougit, même venu d'un fichier déjà présent", () => {
    expect(PLAFOND_BANC_COUPES_OCTETS).toBe(6 * 1024 * 1024);
    const son = (nom: string, octets: number, ajout: boolean) => f(`tests/fixtures/banc-coupes/${nom}.flac`, ajout ? null : [], { octets, ajout });
    const juste = [son("neuf", 1000, true), son("ancien", PLAFOND_BANC_COUPES_OCTETS - 1000, false)];
    expect(chercher({ fichiers: juste })).toEqual([]);
    const trop = [juste[0], son("ancien", PLAFOND_BANC_COUPES_OCTETS - 999, false)];
    expect(chercher({ fichiers: trop })).toEqual([{ motif: "media-hors-dossier", gravite: "rouge", fichier: "tests/fixtures/banc-coupes/", ligne: null }]);
  });
  it("la garde appliquée à ses propres fichiers ne signale rien", () => {
    const fichiers = ["outils/gardes/rien-de-prive.mjs", "tests/outils/rien-de-prive.test.ts", ".github/workflows/rien-de-prive.yml"]
      .map((c) => f(c, fs.readFileSync(c, "utf8").split(/\r?\n/)));
    expect(chercher({ fichiers })).toEqual([]);
  });
});

describe("le script, sur un vrai dépôt git jetable", () => {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "rien-de-prive-"));
  afterAll(() => fs.rmSync(dossier, { recursive: true, force: true }));
  const git = (...a: string[]) =>
    execFileSync("git", ["-C", dossier, "-c", "user.name=essai", "-c", "user.email=essai@exemple.test", "-c", "commit.gpgsign=false", ...a], { encoding: "utf8" }).trim();
  const ecrire = (chemin: string, contenu: string | Buffer) => {
    fs.mkdirSync(path.dirname(path.join(dossier, chemin)), { recursive: true });
    fs.writeFileSync(path.join(dossier, chemin), contenu);
  };
  const valider = (message: string) => { git("add", "-A"); git("commit", "-q", "-m", message); return git("rev-parse", "HEAD"); };

  git("init", "-q");
  ecrire("docs/formats/image.png", Buffer.from([137, 80, 78, 71, 0, 1, 2, 3]));
  ecrire("src/ancien.ts", `// ${montant(EUR)}\nexport const a = 1;\n`);
  ecrire("tests/fixtures/banc-coupes/ancien.flac", Buffer.alloc(PLAFOND_BANC_COUPES_OCTETS as number));
  const base = valider("base");

  const lancer = (tete: string, env: Record<string, string> = {}) => {
    const resume = path.join(dossier, ".git", `resume-${tete}.md`);
    const r = spawnSync("node", [path.resolve("outils/gardes/rien-de-prive.mjs"), "--base", base, "--tete", tete], {
      cwd: dossier, encoding: "utf8",
      env: { NODE_ENV: "test", PATH: process.env.PATH ?? "", MOTS_CLIENTS: `autre,\n ${client} `, MOTS_FONDATEUR: prenom, GITHUB_STEP_SUMMARY: resume, ...env },
    });
    return { code: r.status, sortie: r.stdout + r.stderr, resume: fs.existsSync(resume) ? fs.readFileSync(resume, "utf8") : "" };
  };

  it("lignes déjà présentes ignorées ; avertissements seuls : code 0", () => {
    git("checkout", "-q", "-B", "saine", base);
    ecrire("src/ancien.ts", `// ${montant(EUR)}\nexport const a = 2;\n`);
    const r = lancer(valider("saine"), { MOTS_CLIENTS: "" });
    expect(r.sortie).toContain("secret-absent");
    expect(r.sortie).toContain("MOTS_CLIENTS");
    expect(r.resume).toContain("secret-absent");
    expect(r.code).toBe(0);
  });

  it("ligne ajoutée, média renommé, texte de la demande, plafond : code 1 sans recopier les valeurs", () => {
    git("checkout", "-q", "-B", "piege", base);
    ecrire("src/ancien.ts", `// ${montant(EUR)}\nexport const a = 1;\nexport const c = "${cle()}";\n`);
    // Un attribut git de la demande ne doit pas faire taire la lecture des lignes.
    ecrire(".gitattributes", "*.ts -diff\n");
    fs.mkdirSync(path.join(dossier, "ailleurs"));
    git("mv", "docs/formats/image.png", "ailleurs/image.png");
    ecrire("tests/fixtures/banc-coupes/neuf.flac", Buffer.alloc(1));
    const r = lancer(valider("piege"), { TEXTE_PR: `Titre\nvu avec ${client}` });
    expect(r.code).toBe(1);
    expect(r.sortie).toContain("cle : src/ancien.ts:3");
    expect(r.sortie).toContain("media-hors-dossier : ailleurs/image.png");
    expect(r.sortie).toContain("media-hors-dossier : tests/fixtures/banc-coupes/");
    expect(r.sortie).toContain("nom-client : texte de la demande:2");
    expect(r.sortie).not.toContain("prix-ecrit");
    for (const valeur of [cle(), client]) expect(r.sortie + r.resume).not.toContain(valeur);
  });

  it("référence inconnue : la garde échoue, elle ne passe pas en silence", () => {
    expect(lancer("0".repeat(40)).code).not.toBe(0);
  });
});

describe("le workflow", () => {
  const y = fs.readFileSync(".github/workflows/rien-de-prive.yml", "utf8");
  it("lit le script sur la base, sans droit d'écriture ni texte inséré dans une commande", () => {
    expect(y).toContain("types: [opened, synchronize, reopened, edited]");
    expect(y).toContain("contents: read");
    expect(y).toContain("fetch-depth: 0");
    expect(y).toContain("git show \"origin/master:$GARDE\"");
    expect(y).not.toContain("pull_request_target");
    const commandes = y.slice(y.indexOf("run: |"));
    expect(commandes).not.toContain("${{");
  });
});
