/** Essais de la garde du contrat d'écran « Face caméra » (docs/facecam/CONTRAT-ECRAN.md). */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { controlerEcran, ECRANS_SUIVIS, fichiersSuivis } from "./garde-contrat-ecran";

/** Règles signalées pour un faux écran fabriqué ici. */
const regles = (source: string) => [...new Set(controlerEcran(source, "faux.tsx").map((d) => d.regle))];
const avecClasse = (classes: string) => `export const E = () => <p className="${classes}">Bonjour</p>;`;
const avecStyle = (style: string) => `export const E = () => <p style={{ ${style} }}>Bonjour</p>;`;
const avecTexte = (texte: string) => `export const E = () => <p>${texte}</p>;`;

describe("garde du contrat d'écran : couleurs", () => {
  it.each([
    "bg-fond", "text-blue-500", "bg-[#ffffff]", "text-white", "bg-black/50", "hover:bg-accent", "md:border-t-trait",
    "bg-surface-2", "text-texte-doux", "ring-statut-valider-fond/40", "bg-(--accent)", "text-orange", "bg-[red]",
    "bg-[rgb(0,0,0)]", "bg-[oklch(0.5_0.1_20)]", "text-[#14100eff]", "from-sky-100",
  ])("refuse la classe %s", (classe) => {
    expect(regles(avecClasse(classe))).not.toEqual([]);
  });

  it.each([
    `color: "var(--accent)"`, `color: "var(--toast-fond)"`, `background: "var(--inconnu)"`, `color: "#fff"`,
    `color: "white"`, `borderColor: "hsl(0 0% 0%)"`,
  ])("refuse le style %s", (style) => {
    expect(regles(avecStyle(style))).not.toEqual([]);
  });

  it("refuse un jeton interdit même hors d'un style, et un jeton inconnu dans une classe de couleur", () => {
    expect(regles(`export const c = "var(--accent)";`)).toEqual(["jeton"]);
    expect(regles(avecClasse("bg-[var(--inconnu)]"))).toEqual(["jeton"]);
    expect(regles(`export const css = ".a { color: var(--inconnu); }";`)).toEqual(["jeton"]);
  });

  it("laisse passer les jetons admis, les mots-clés et un jeton inconnu qui n'est pas une couleur", () => {
    expect(regles(avecStyle(`color: "var(--sur-orange)", width: "var(--largeur)", background: "transparent"`))).toEqual([]);
    expect(regles(avecClasse("w-[var(--largeur)] text-current bg-sauge-doux border-inherit"))).toEqual([]);
  });
});

describe("garde du contrat d'écran : tailles et focus", () => {
  it.each(["text-xs", "md:text-xs", "text-[13px]", "text-[0.75rem]"])("refuse %s", (classe) => {
    expect(regles(avecClasse(classe))).toEqual(["taille"]);
  });

  it.each([`fontSize: 13`, `fontSize: "12px"`])("refuse %s", (style) => {
    expect(regles(avecStyle(style))).toEqual(["taille"]);
  });

  it("refuse un contour coupé sans remplacement", () => {
    expect(regles(avecClasse("outline-none"))).toEqual(["focus"]);
    expect(regles(avecClasse("focus:outline-none focus-visible:ring-0"))).toEqual(["focus"]);
    expect(regles(avecStyle(`outline: "none"`))).toEqual(["focus"]);
    expect(regles(`export const css = "button { outline: none; }";`)).toEqual(["focus"]);
  });

  it("accepte un contour remplacé au focus", () => {
    expect(regles(avecClasse("outline-none focus-visible:ring-[3px]"))).toEqual([]);
    expect(regles(`export const E = () => <p className={cn("outline-none", "focus:border-charte-orange")} />;`)).toEqual([]);
    expect(regles(`export const css = "a { outline: none; } a:focus-visible { box-shadow: 0 0 0 3px #B23F16; }";`)).toEqual([]);
  });
});

describe("garde du contrat d'écran : mots, marque et images", () => {
  it.each(["Choisir une LUT", "Habillage", "Dosage", "Une carte simple", "Vidéo HDR", "Profil Log", "Export ProRes"])(
    "refuse le texte « %s »",
    (texte) => {
      expect(regles(avecTexte(texte))).toEqual(["mot"]);
    },
  );

  it("cherche aussi les mots dans les attributs lisibles, les libellés et les phrases", () => {
    expect(regles(`export const E = () => <input aria-label="Dosage" />;`)).toEqual(["mot"]);
    expect(regles(`export const o = { label: "Habillage" };`)).toEqual(["mot"]);
    expect(regles(`export const E = ({ a }: { a: boolean }) => <p>{a ? "LUT" : "Couleurs"}</p>;`)).toEqual(["mot"]);
  });

  it("accepte un terme technique expliqué, et les valeurs qui ne s'affichent pas", () => {
    expect(regles(avecTexte("HDR (image très lumineuse)"))).toEqual([]);
    expect(regles(avecTexte("Couleurs plates à corriger (Log)"))).toEqual([]);
    expect(regles(`export const f = (m: string) => m === "habillage" ? "lut" : "dosage";`)).toEqual([]);
  });

  it("veut « Axion-IA.com » en entier", () => {
    expect(regles(avecTexte("Bienvenue sur Axion-IA"))).toEqual(["marque"]);
    expect(regles(avecTexte("Bienvenue sur Axion-IA.com"))).toEqual([]);
  });

  it("veut un texte de remplacement sur chaque image", () => {
    expect(regles(`export const E = () => <img src="/a.png" />;`)).toEqual(["image"]);
    expect(regles(`import Image from "next/image"; export const E = () => <Image src="/a.png" />;`)).toEqual(["image"]);
    expect(regles(`export const E = () => <img src="/a.png" alt="" />;`)).toEqual([]);
  });
});

describe("garde du contrat d'écran : écran sain et écrans déclarés", () => {
  it("ne signale rien sur un écran sain", () => {
    const sain = `
      export const E = () => (
        <main className="bg-[#faf8f3] text-[#14100E]">
          <button className="bg-charte-orange text-center text-sm min-h-[56px]">Continuer</button>
        </main>
      );
    `;
    expect(controlerEcran(sain, "sain.tsx")).toEqual([]);
  });

  it("ne compte pas les commentaires, même après un « /* » écrit dans une chaîne", () => {
    const commente = `
      // bg-fond text-xs Axion-IA
      /* var(--accent) #ffffff outline: none */
      export const E = () => <div>{/* LUT <img /> */}<input accept="video/*" /></div>;
    `;
    expect(controlerEcran(commente, "commente.tsx")).toEqual([]);
    expect(regles(`export const E = () => <div><input accept="video/*" /><p className="text-xs">a</p>{/* b */}</div>;`)).toEqual(["taille"]);
  });

  it("nomme le fichier et la ligne du défaut", () => {
    const [defaut] = controlerEcran(`\nexport const c = "var(--accent)";`, "x.tsx");
    expect(defaut).toMatchObject({ fichier: "x.tsx", regle: "jeton" });
    expect(defaut?.detail).toContain("ligne 2");
  });

  it("chaque écran déclaré existe et respecte le contrat", () => {
    const defauts = ECRANS_SUIVIS.flatMap((ecran) => {
      const chemin = join(process.cwd(), ecran);
      expect(existsSync(chemin), `écran déclaré introuvable : ${ecran}`).toBe(true);
      return fichiersSuivis(chemin).flatMap((f) => controlerEcran(readFileSync(f, "utf8"), relative(process.cwd(), f)));
    });
    expect(defauts).toEqual([]);
  });
});

describe("garde du contrat d'écran : écrans de D-17", () => {
  it("les écrans de D-17 sont suivis", () => {
    const suivis = ECRANS_SUIVIS.flatMap((e) => fichiersSuivis(join(process.cwd(), e))).map((f) => relative(process.cwd(), f));
    for (const ecran of [
      "src/app/(studio)/face-camera/page.tsx",
      "src/app/(studio)/face-camera/loading.tsx",
      "src/app/(studio)/face-camera/[videoId]/page.tsx",
      "src/app/(studio)/face-camera/[videoId]/loading.tsx",
      "src/components/facecam/parcours/FriseParcours.tsx",
    ]) expect(suivis).toContain(ecran);
  });

  it("contrôle aussi les feuilles de style d'un dossier suivi", () => {
    const dossier = mkdtempSync(join(tmpdir(), "contrat-"));
    try {
      mkdirSync(join(dossier, "sous"));
      writeFileSync(join(dossier, "sous", "a.css"), "");
      expect(fichiersSuivis(dossier)).toEqual([join(dossier, "sous", "a.css")]);
    } finally {
      rmSync(dossier, { recursive: true });
    }
    const css = (source: string) => [...new Set(controlerEcran(source, "faux.css").map((d) => d.regle))];
    expect(css(".a { color: #fff; }")).toEqual(["couleur"]);
    expect(css(".a { border: 1px solid red }")).toEqual(["couleur"]);
    expect(css(".a { color: var(--accent); }")).toEqual(["jeton"]);
    expect(css(".a { font-size: 12px; }")).toEqual(["taille"]);
    expect(css(".a { outline: none; }")).toEqual(["focus"]);
    expect(css(".a { @apply bg-fond text-xs; }")).toEqual(["jeton", "taille"]);
    expect(css("/* #fff */ .a { color: #14100E; } .a:focus-visible { outline: 3px solid #2A2520 }")).toEqual([]);
  });

  it("ne prend pas l'ombre « shadow-orange » pour une couleur", () => {
    expect(regles(avecClasse("shadow-orange hover:shadow-orange"))).toEqual([]);
    expect(regles(avecClasse("shadow-red-500"))).toEqual(["couleur"]);
  });

  it("ne prend pas « #100 » pour une couleur dans une phrase", () => {
    expect(regles(`export const o = { titre: "La vidéo #100 est prête" };`)).toEqual([]);
    expect(regles(avecStyle(`color: "#100"`))).toEqual(["couleur"]);
    expect(regles(avecClasse("bg-[#100]"))).toEqual(["couleur"]);
    expect(regles(`export const c = "#000";`)).toEqual(["couleur"]);
  });

  it.each(["LUT", "Habillage"])("voit « %s » écrit dans un tableau", (mot) => {
    expect(regles(`export const ONGLETS = ["Couleurs", "${mot}"] as const;`)).toEqual(["mot"]);
    expect(regles(`export const CLES = ["${mot.toLowerCase()}"];`)).toEqual([]);
  });
});
