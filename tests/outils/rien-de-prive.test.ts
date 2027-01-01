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

const rougesLigne = (texte: string) => rouges({ fichiers: [f("src/a.ts", [texte])] });
const vertes = (lignes: string[]) => {
  for (const l of lignes) expect(rougesLigne(l), l).toEqual([]);
};
// Jeton inventé, assemblé.
const jeton = (n = 32) => "a1B2c3D4".repeat(8).slice(0, n);

describe("adresse IP : seule une vraie écriture de version l'excuse", () => {
  it("après une flèche, une balise ou un chemin : rouge", () => {
    for (const avant of ["a >", "a > ", "a -> ", "a => ", "<code>", "<td>", "deploiement/", "hote/"]) {
      expect(rougesLigne(avant + ipPublique()), avant).toEqual(["adresse-ip"]);
    }
  });
  it("les numéros de version passent toujours", () => {
    const v = [120, 0, 6099, 109].join(".").replace("6099", "99");
    vertes(["version ", "Versions: ", '"version": "', "~", "^", ">=", ">= ", "<= ", "Chrome/", "Chromium/", "Edg/", "OPR/", "Version/"].map((a) => a + v));
  });
  it("plages partagée et de lien local acceptées, leurs voisines refusées", () => {
    const ip = (...n: number[]) => n.join(".");
    vertes([ip(100, 64, 0, 1), ip(100, 127, 255, 254), ip(169, 254, 10, 20)]);
    for (const a of [ip(100, 63, 0, 1), ip(100, 128, 0, 1), ip(169, 253, 0, 1), ip(169, 255, 0, 1)]) expect(rougesLigne(a), a).toEqual(["adresse-ip"]);
  });
});

describe("chemins personnels", () => {
  const chemin = (...p: string[]) => p.join("/");
  it("forme des terminaux Windows et autres formes : rouge", () => {
    for (const c of [chemin("", "c", "users", "personne"), chemin("", "c", "Users", "personne"), chemin("D:", "Users", "personne")]) {
      expect(rougesLigne(c), c).toEqual(["chemin-personnel"]);
    }
  });
  it("le dépôt dans le bac à sable du cloud passe ; tout autre dossier personnel est refusé", () => {
    const depot = chemin("", "home", "user", "studio-axion-ia-public");
    vertes([depot, `"${depot}/src/a.ts"`, `cd ${depot} && ls`]);
    for (const c of [chemin("", "home", "user", "autre"), `${depot}-perso/x`, chemin("", "home", "personne-inventee", "studio-axion-ia-public", "x")]) {
      expect(rougesLigne(c), c).toEqual(["chemin-personnel"]);
    }
  });
});

describe("clés : chaque préfixe connu, seul sur sa ligne", () => {
  const a = (...p: string[]) => p.join("");
  const cas: [string, string][] = [
    ["clé secrète en sk_", a("s", "k_") + jeton()],
    ["clé secrète en sk_ à segments", a("s", "k_V2_hgu_") + jeton(24)],
    ["stripe restreinte", a("r", "k_li", "ve_") + jeton(24)],
    ["stripe crochet", a("whs", "ec_") + jeton(24)],
    ["AKIA", a("AK", "IA") + "ABCD1234".repeat(2)],
    ["ASIA", a("AS", "IA") + "ABCD1234".repeat(2)],
    ["AIza", a("AI", "za") + jeton(35)],
    ["xox", a("xo", "xb-") + jeton(24)],
    ["hf_", a("h", "f_") + jeton(32)],
    ["npm_", a("np", "m_") + jeton(36)],
    ["JWT", [a("ey", "J") + jeton(20), a("ey", "J") + jeton(20), jeton(20)].join(".")],
    ["github_pat_", a("github", "_pat_") + jeton(32)],
    ["glpat-", a("gl", "pat-") + jeton(24)],
  ];
  it.each(cas)("%s", (_nom, valeur) => {
    expect(rougesLigne(`voir ${valeur} ici`)).toEqual(["cle"]);
  });
  it("un identifiant ordinaire en sk_ passe", () => vertes(["const sk_colonne_du_tableau_des_ventes = 1;", a("s", "k_") + "xxxx"]));
});

describe("clés écrites dans le code courant", () => {
  const nom = ["API", "_KEY"].join("");
  const v = jeton();
  const pieges = [
    `const ${nom}: string = "${v}";`,
    `export const ${nom}: string | undefined = '${v}';`,
    `env["${nom}"] = "${v}";`,
    `process.env['${nom}'] = '${v}';`,
    `const c = process.env.${nom} ?? "${v}";`,
    `const c = process.env.${nom} || '${v}';`,
    `const c = env["${nom}"] ?? "${v}";`,
    `curl -H "Authorization: Bearer ${v}" https://exemple.test`,
    `headers: { Authorization: "Bearer ${v}" },`,
  ];
  it.each(pieges.map((l, i) => [i, l]))("écriture %i : rouge", (_i, ligne) => expect(rougesLigne(ligne as string)).toEqual(["cle"]));
  it("références, variables vides et exemples évidents passent", () => {
    vertes([
      `const ${nom}: string = "";`,
      `const ${nom}: string = process.env.${nom} ?? "";`,
      `env["${nom}"] = process.env.${nom};`,
      `const c = process.env.${nom} ?? "cle-essai";`,
      `const c = process.env.${nom} || autreValeurDeLaConfiguration2;`,
      `headers: { Authorization: \`Bearer \${jetonDeSession}\` },`,
      "Authorization: Bearer <votre-jeton>",
      "Authorization: Bearer xxxx",
      `Bearer ${"abcdefghij"}klmnop0123456789`,
    ]);
  });
});

describe("mots de passe", () => {
  const mdp = ["Zq8", "!vRt2", "mLp"].join("");
  const pieges = [
    `const password = "${mdp}";`,
    `const pwd: string = '${mdp}';`,
    `{ "password": "${mdp}" }`,
    `const motDePasse = process.env.X ?? "${mdp}";`,
    `env["DB_PASSWORD"] = "${mdp}";`,
    `mot de passe : ${mdp}`,
    `POSTGRES_PASSWORD=${mdp}`,
  ];
  it.each(pieges.map((l, i) => [i, l]))("écriture %i : rouge, sans recopier la valeur", (_i, ligne) => {
    const demande = { fichiers: [f("src/a.ts", [ligne as string])] };
    expect(rouges(demande)).toEqual(["cle"]);
    expect(rediger(chercher(demande)) as string).not.toContain(mdp);
  });
  it("champs, libellés, références et exemples évidents passent", () => {
    vertes([
      'const password = "";',
      "const password = process.env.DB_PASSWORD;",
      "POSTGRES_PASSWORD=",
      "POSTGRES_PASSWORD=${POSTGRES_PASSWORD}",
      'autoComplete="current-password"',
      '<input type="password" name="password" />',
      'const champMotDePasse = "nouveau-mot-de-passe";',
      'password: "xxxxxxxx",',
      'password: "changeme",',
      "mot de passe : l'ancien est exigé",
      "password: z.string().min(12),",
      "const pwd = saisie.motDePasse2;",
      `'{"password":"${["hun", "ter2"].join("")}","a":1}'`,
      '"@exemple/react-password-toggle-field": "0.2.1",',
    ]);
  });
});

it("une très longue ligne se lit vite", () => {
  const debut = Date.now();
  for (const l of ["password".repeat(20_000), "KEY: ".repeat(20_000), "1 ".repeat(50_000)]) expect(rougesLigne(l)).toEqual([]);
  expect(Date.now() - debut).toBeLessThan(4000);
});

describe("adresse de base de données avec mot de passe", () => {
  const adresse = (protocole: string, compte: string, mdp: string, hote: string) => [protocole, "://", compte, ":", mdp, "@", hote].join("");
  const mdp = ["Zq8", "vRt2mLp"].join("");
  it("mot de passe écrit : rouge", () => {
    for (const p of ["postgres", "postgresql", "mysql", "mongodb+srv", "redis"]) {
      expect(rougesLigne(`URL=${adresse(p, "studio", mdp, "base.interne:5432/studio")}`), p).toEqual(["cle"]);
    }
    expect(rougesLigne(adresse("redis", "", mdp, "cache:6379"))).toEqual(["cle"]);
  });
  it("valeurs factices, références et exemples évidents passent", () => {
    vertes([
      adresse("postgresql", "stub", "stub", "stub.invalid:5432/stub"),
      adresse("postgresql", "studio", "${POSTGRES_PASSWORD}", "base:5432/studio"),
      adresse("postgresql", "studio", "x", "base:5432/studio"),
      adresse("postgres", "postgres", "postgres", "localhost:5432"),
      adresse("postgres", "u", "motdepasse", "hote/base"),
      adresse("postgres", "user", "password", "host/db"),
      adresse("postgres", "user", mdp, "base.example/db"),
    ]);
  });
});

describe("prix : toutes les écritures", () => {
  const n = String(40 + 2);
  const k = "k" + EUR;
  const formes = [
    n + " " + EUR, n + "\u00a0" + EUR, n + "\u202f" + EUR, n + EUR, EUR + "12", EUR + "\u00a012",
    `${n} ${k}`, `${n}\u202f${k}`, n + k, n + "&nbsp;" + EUR, n + "&euro;", n + "&nbsp;&euro;", "1 000 " + EUR, "0,50 " + EUR,
  ];
  it.each(formes.map((v, i) => [i, v]))("forme %i : rouge", (_i, v) => expect(rougesLigne(`<p>${v}</p>`)).toEqual(["prix-ecrit"]));
  it("zéro euro n'est pas un prix", () => vertes([`0 ${EUR}`, `0\u00a0${EUR}`, `${EUR}0`, `0,00 ${EUR}`, `0&nbsp;${EUR}`, "0 euro"]));
  it("l'exception du zéro ne vaut que pour l'euro", () => expect(rougesLigne(`<p>0 ${USD}</p>`)).toEqual(["prix-ecrit"]));
});

describe("le workflow", () => {
  const y = fs.readFileSync(".github/workflows/rien-de-prive.yml", "utf8");
  const sansCommentaires = y.split(/\r?\n/).filter((l) => !/^\s*#/.test(l)).join("\n");
  const commandes = y.slice(y.indexOf("run: |"));

  it("lit le script sur la base, sans droit d'écriture ni texte inséré dans une commande", () => {
    expect(y).toContain("types: [opened, synchronize, reopened, edited]");
    expect(y).toContain("contents: read");
    expect(y).toContain("fetch-depth: 0");
    expect(y).toContain("git show \"origin/master:$GARDE\"");
    expect(y).not.toContain("pull_request_target");
    expect(commandes).not.toContain("${{");
  });
  it("ni le titre ni le texte de la demande ne passent par une expression, que GitHub affiche au journal", () => {
    const expressions = y.match(/\$\{\{[\s\S]*?\}\}/g) ?? [];
    expect(expressions.length).toBeGreaterThan(0);
    for (const e of expressions) expect(e).not.toMatch(/pull_request\s*\.\s*(?:body|title)|toJSON\(|event\.\*/i);
  });
  it("aucun droit d'écriture, aucune étape facultative ou conditionnelle", () => {
    expect(sansCommentaires.match(/permissions\s*:/g)).toHaveLength(1);
    expect(sansCommentaires).toMatch(/^permissions:\n {2}contents: read\n(?=\n|\S)/m);
    expect(sansCommentaires).not.toMatch(/:\s*write\b|write-all/);
    expect(sansCommentaires).not.toMatch(/continue-on-error/);
    expect(sansCommentaires).not.toMatch(/^\s*(?:-\s*)?if\s*:/m);
    expect(sansCommentaires).not.toMatch(/\|\|\s*(?:true\b|:|exit\s+0)/);
  });
  it("les deux listes de mots viennent des secrets, le fichier d'événement n'est pas remplacé", () => {
    for (const n of ["MOTS_CLIENTS", "MOTS_FONDATEUR"]) {
      expect(sansCommentaires).toMatch(new RegExp(`^ {10}${n}: \\$\\{\\{ secrets\\.${n} \\}\\}$`, "m"));
      expect(sansCommentaires.match(new RegExp(n, "g"))).toHaveLength(2);
    }
    expect(sansCommentaires).not.toContain("GITHUB_EVENT_PATH");
  });

  // Les commandes du workflow, jouées telles quelles sur un dépôt jetable.
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "rien-de-prive-wf-"));
  afterAll(() => fs.rmSync(dossier, { recursive: true, force: true }));
  const depot = path.join(dossier, "depot");
  const GARDE = "outils/gardes/rien-de-prive.mjs";
  const git = (...a: string[]) =>
    execFileSync("git", ["-C", depot, "-c", "user.name=essai", "-c", "user.email=essai@exemple.test", "-c", "commit.gpgsign=false", ...a], { encoding: "utf8" }).trim();
  const ecrire = (chemin: string, contenu: string) => {
    fs.mkdirSync(path.dirname(path.join(depot, chemin)), { recursive: true });
    fs.writeFileSync(path.join(depot, chemin), contenu);
  };
  const valider = () => { git("add", "-A"); git("commit", "-q", "-m", "essai"); return git("rev-parse", "HEAD"); };

  fs.mkdirSync(depot);
  git("init", "-q");
  ecrire(GARDE, fs.readFileSync(GARDE, "utf8"));
  git("update-ref", "refs/remotes/origin/master", valider());
  // La demande désarme sa propre copie de la garde et ajoute une clé.
  ecrire(GARDE, "process.exit(0);\n");
  ecrire("src/a.ts", `export const c = "${cle()}";\n`);
  const tete = valider();

  const jouer = (evenement: string) => {
    const lignes = commandes.split("\n").slice(1);
    const fin = lignes.findIndex((l) => l.trim() && !l.startsWith(" ".repeat(10)));
    const script = lignes.slice(0, fin < 0 ? lignes.length : fin).map((l) => l.slice(10)).join("\n");
    const fichier = path.join(dossier, "evenement.json");
    fs.writeFileSync(fichier, evenement);
    const r = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", script], {
      cwd: depot, encoding: "utf8",
      env: {
        NODE_ENV: "test", PATH: process.env.PATH ?? "", BASE_REF: "master", TETE: tete, MOTS_CLIENTS: `autre\n${client}\n`, MOTS_FONDATEUR: prenom,
        GITHUB_EVENT_PATH: fichier, GITHUB_STEP_SUMMARY: path.join(dossier, "resume.md"), RUNNER_TEMP: dossier,
      },
    });
    return { code: r.status, sortie: r.stdout + r.stderr };
  };
  const evenement = (title: string, body: string | null) => JSON.stringify({ pull_request: { title, body } });

  it("la garde de la branche principale juge la demande, titre et texte compris, un mot par ligne", () => {
    const r = jouer(evenement(`Pour ${client}`, `ligne\n${montant(EUR)}`));
    expect(r.code).toBe(1);
    expect(r.sortie).toContain("cle : src/a.ts:1");
    expect(r.sortie).toContain("nom-client : texte de la demande:1");
    expect(r.sortie).toContain("prix-ecrit : texte de la demande:3");
    for (const valeur of [cle(), client, montant(EUR)]) expect(r.sortie).not.toContain(valeur);
  });
  it("un texte très long est lu jusqu'au bout", () => {
    const r = jouer(evenement("Titre", "mot ".repeat(100_000) + `\n${client}`));
    expect(r.code).toBe(1);
    expect(r.sortie).toContain("nom-client : texte de la demande:3");
  });
  it("texte vide accepté ; fichier d'événement illisible : échec qui ne recopie rien", () => {
    expect(jouer(evenement("Titre", null)).sortie).not.toContain("texte de la demande");
    const r = jouer(`{ "pull_request": ${client} `);
    expect(r.code).not.toBe(0);
    expect(r.sortie).not.toContain(client);
  });
});
