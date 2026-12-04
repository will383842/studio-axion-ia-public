/** C8-L12-c1 : la pastille suit l'INSTANT reçu (calque texte) ; sans lui, image courante / fps comme avant. Éteint. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

let frameCourante = 25;
vi.mock("remotion", () => ({
  useCurrentFrame: () => frameCourante,
  useVideoConfig: () => ({ width: 1080, height: 1920, fps: 25 }),
  delayRender: () => 1,
  continueRender: () => undefined,
}));

import { geometriePastilleLogo, type DemandePastilleLogo } from "@/briques/sous-titres/pastille-logo";
import { NOMS_OUTILS } from "@/briques/sous-titres/noms-outils";
import type { DessinLogo } from "@/briques/motion/logos-outils/types";

const CHEMIN = "../../../studio-rendu/compositions/sous-titres/PastilleLogo";
const TABLE: Record<string, DessinLogo> = { "essai-carre": { vue: [0, 0, 24, 24], noeuds: [["path", { d: "M0 0H24V24H0Z" }]] } };
const outil = NOMS_OUTILS[0]!;
const base: DemandePastilleLogo = { variante: "autonome", outilId: outil.id, logoId: "essai-carre", largeurImage: 1080, hauteurImage: 1920, tailleTextePx: 64 };

type Geometrie = ReturnType<typeof geometriePastilleLogo>;
type Props = { geometrie: Geometrie; debutSec: number; finSec: number; instantSec?: number };
async function rendre(p: Props): Promise<string> {
  const { PastilleLogo } = (await import(/* @vite-ignore */ CHEMIN)) as { PastilleLogo: (p: Props) => ReturnType<typeof createElement> | null };
  return renderToStaticMarkup(createElement(PastilleLogo, p));
}

beforeEach(() => {
  frameCourante = 25;
});

describe("PastilleLogo (instant reçu)", () => {
  it("(a) sans instantSec : sortie identique à avant (mêmes styles du texte)", async () => {
    const g = geometriePastilleLogo(base, TABLE)!;
    const sansInstant = await rendre({ geometrie: g, debutSec: 0, finSec: 5 });
    const avecInstantImage = await rendre({ geometrie: g, debutSec: 0, finSec: 5, instantSec: frameCourante / 25 });
    expect(sansInstant).toBe(avecInstantImage);
    expect(sansInstant).toContain(g.nom);
    // Témoin figé des styles d'avant sans instantSec : la garde d'empreinte ne lit pas ce rendu.
    expect(sansInstant).toContain(`left:${g.texte.x}px`);
    expect(sansInstant).toContain(`top:${g.texte.y}px`);
    expect(sansInstant).toContain(`width:${g.texte.w}px`);
    expect(sansInstant).toContain(`height:${g.texte.h}px`);
    expect(sansInstant).toContain(`font-size:${g.texte.taillePx}px`);
  });

  it("(b) instantSec avant debutSec : rien, même si l'image courante est dans la tenue", async () => {
    const g = geometriePastilleLogo(base, TABLE)!;
    frameCourante = 75; // 75 / 25 = 3 s, dans [2, 5)
    expect(await rendre({ geometrie: g, debutSec: 2, finSec: 5, instantSec: 0.5 })).toBe("");
    // instantSec = 0 est un instant valide (pas un « absent ») : l'image 100 (4 s) ne doit pas prendre le relais.
    frameCourante = 100;
    expect(await rendre({ geometrie: g, debutSec: 0.5, finSec: 5, instantSec: 0 })).toBe("");
  });

  it("(c) instantSec au milieu de la tenue : le nom est écrit, quelle que soit l'image courante", async () => {
    const g = geometriePastilleLogo(base, TABLE)!;
    for (const frame of [0, 25, 75, 125]) {
      frameCourante = frame;
      const html = await rendre({ geometrie: g, debutSec: 2, finSec: 5, instantSec: 3 });
      expect(html).toContain(g.nom);
    }
  });

  it("(d) instantSec à l'entrée (t = debutSec) : montée 12 px, échelle 0,96, opacité 0", async () => {
    const g = geometriePastilleLogo(base, TABLE)!;
    frameCourante = 0; // l'image courante ne doit pas compter (sinon opacité 1, échelle 1)
    const html = await rendre({ geometrie: g, debutSec: 2, finSec: 5, instantSec: 2 });
    expect(html).toContain("opacity:0");
    expect(html).toContain("translateY(12px) scale(0.96)");
  });

  it("(e) bornes de la tenue : instantSec = finSec visible, finSec + 0,17 s invisible", async () => {
    const g = geometriePastilleLogo(base, TABLE)!;
    frameCourante = 25;
    expect(await rendre({ geometrie: g, debutSec: 0, finSec: 4, instantSec: 4 })).toContain(g.nom);
    expect(await rendre({ geometrie: g, debutSec: 0, finSec: 4, instantSec: 4.17 })).toBe("");
  });
});
