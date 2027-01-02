/** C-07 : écran « avant / après ». Images dessinées (adresses fictives), aucun réseau, aucun DOM. */
import { readFileSync } from "node:fs";
import { createElement, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AvantApres, EcranAvantApres, type ProprietesEcran } from "@/components/facecam/parcours/AvantApres";
import { PHRASES_PLANCHE, type MomentPlanche, type VuePlanche } from "@/domaine/planche-visage";
import type { NiveauRetouche } from "@/domaine/retouche-visage";

const zones = { yeux: { x: 0.25, y: 0.3, largeur: 0.5, hauteur: 0.1 }, bouche: { x: 0.35, y: 0.55, largeur: 0.3, hauteur: 0.1 } };

function vuePrete(moments: MomentPlanche[] = ["bouche-fermee", "sourire", "geste"], niveau: NiveauRetouche = "naturel"): Extract<VuePlanche, { etat: "prete" }> {
  return {
    etat: "prete",
    niveau,
    grain: { avec: "/dessin/grain-avec.jpg", sans: "/dessin/grain-sans.jpg" },
    images: moments.flatMap((moment) => (["aucun", "naturel", "soigne"] as const).map((n) => ({ moment, niveau: n, instantSec: 1, zones, url: `/dessin/${moment}-${n}.jpg` }))),
  };
}

const rien = () => {};
const html = (vue: VuePlanche) => renderToStaticMarkup(createElement(AvantApres, { vue, onChoisir: rien, onGarder: rien, onReessayer: rien }));

type Noeud = { type: string; props: Record<string, unknown> & { children?: ReactNode } };

/** Tous les éléments HTML de l'écran (ses composants n'ont aucun état). */
function elements(noeud: ReactNode): Noeud[] {
  if (Array.isArray(noeud)) return noeud.flatMap(elements);
  if (!isValidElement<Record<string, unknown>>(noeud)) return [];
  if (typeof noeud.type === "function") return elements((noeud.type as (p: unknown) => ReactNode)(noeud.props));
  const n = noeud as unknown as Noeud;
  return [...(typeof noeud.type === "string" ? [n] : []), ...elements(n.props.children)];
}

function ecran(o: Partial<ProprietesEcran> = {}): ProprietesEcran {
  return {
    vue: vuePrete(), niveau: "naturel", moment: "bouche-fermee", curseur: 50, agrandi: false, occupe: false,
    onNiveau: rien, onMoment: rien, onCurseur: rien, onAgrandir: rien, onGarder: rien, onReessayer: rien, ...o,
  };
}

const bouton = (p: ProprietesEcran, texte: string) => {
  const trouve = elements(EcranAvantApres(p)).find((n) => n.type === "button" && n.props.children === texte);
  if (!trouve) throw new Error(`bouton absent : ${texte}`);
  return trouve.props.onClick as () => void;
};

describe("AvantApres : planche prête", () => {
  it("compare « Aucun » au niveau de la vidéo, au même moment", () => {
    const h = html(vuePrete());
    expect(h).toContain("/dessin/bouche-fermee-aucun.jpg");
    expect(h).toContain("/dessin/bouche-fermee-naturel.jpg");
    expect(h).not.toContain("-soigne.jpg");
    expect(h).toMatch(/<input[^>]*type="range"/);
    expect(h).toContain('aria-label="Avant / après"');
  });

  it("le curseur découpe l'image retouchée, et ses valeurs remontent", () => {
    const onCurseur = vi.fn();
    const els = elements(EcranAvantApres(ecran({ curseur: 30, onCurseur })));
    const apres = els.find((n) => n.type === "img" && n.props.src === "/dessin/bouche-fermee-naturel.jpg")!;
    expect((apres.props.style as { clipPath?: string }).clipPath).toBe("inset(0 0 0 30%)");
    const curseur = els.find((n) => n.type === "input")!;
    (curseur.props.onChange as (e: unknown) => void)({ target: { value: "70" } });
    expect(onCurseur).toHaveBeenCalledWith(70);
  });

  it("niveau « Aucun » choisi : une seule image, pas de curseur", () => {
    const h = html(vuePrete(undefined, "aucun"));
    expect(h).toContain("/dessin/bouche-fermee-aucun.jpg");
    expect(h).not.toContain('type="range"');
  });

  it("les trois niveaux et les vignettes des moments présents seulement", () => {
    const h = html(vuePrete(["bouche-fermee", "sourire"]));
    for (const nom of ["Aucun", "Naturel", "Soigné", "Bouche fermée", "Sourire"]) expect(h).toContain(nom);
    expect(h).not.toContain("Geste");
    const onMoment = vi.fn();
    const vignette = elements(EcranAvantApres(ecran({ onMoment }))).find((n) => n.type === "button" && n.props["aria-label"] === "Sourire")!;
    (vignette.props.onClick as () => void)();
    expect(onMoment).toHaveBeenCalledWith("sourire");
  });

  it("agrandir les yeux et les dents : deux zones, recadrées d'après l'image", () => {
    const onAgrandir = vi.fn();
    bouton(ecran({ onAgrandir }), "Agrandir les yeux et les dents")();
    expect(onAgrandir).toHaveBeenCalledWith(true);
    const els = elements(EcranAvantApres(ecran({ agrandi: true })));
    const avant = els.filter((n) => n.type === "img" && n.props.alt === "Avant : Aucun");
    expect(avant.map((n) => (n.props.style as { width: string }).width)).toEqual(["200%", `${100 / 0.3}%`]);
    expect((avant[0].props.style as { left: string; top: string }).left).toBe("-50%");
  });

  it("le grain : avec et sans ; absent au niveau « Aucun »", () => {
    expect(html(vuePrete())).toContain("/dessin/grain-avec.jpg");
    expect(html(vuePrete())).toContain("/dessin/grain-sans.jpg");
    expect(html({ ...vuePrete(), grain: null })).not.toContain("grain");
  });

  it("« Garder ce style » rend le niveau affiché", () => {
    const onGarder = vi.fn();
    bouton(ecran({ niveau: "soigne", onGarder }), "Garder ce style pour mes vidéos")();
    expect(onGarder).toHaveBeenCalledWith("soigne");
  });

  it("choisir un niveau le remonte", () => {
    const onNiveau = vi.fn();
    const els = elements(EcranAvantApres(ecran({ onNiveau })));
    (els.find((n) => n.type === "button" && n.props.children === "Soigné")!.props.onClick as () => void)();
    expect(onNiveau).toHaveBeenCalledWith("soigne");
  });
});

describe("AvantApres : sans planche", () => {
  it("en préparation : aucune image, aucun bouton", () => {
    const h = html({ etat: "preparation" });
    expect(h).toContain("Images en préparation");
    expect(h).not.toMatch(/<img|<button/);
  });

  it("sans visage : la phrase, zéro image, zéro erreur", () => {
    const h = html({ etat: "sans-planche", raison: "sans-visage" });
    expect(h).toContain(PHRASES_PLANCHE["sans-visage"]);
    expect(h).not.toMatch(/<img|<button|role="alert"/);
  });

  it("échec ou trop long : « Réessayer »", () => {
    for (const raison of ["echec", "trop-long"] as const) {
      expect(html({ etat: "sans-planche", raison })).toContain("Réessayer");
      const onReessayer = vi.fn();
      bouton(ecran({ vue: { etat: "sans-planche", raison }, onReessayer }), "Réessayer")();
      expect(onReessayer).toHaveBeenCalled();
    }
  });

  it("ancien serveur de montage ou prise effacée : ni erreur rouge ni « Réessayer »", () => {
    for (const raison of ["ancien-conteneur", "prise-effacee"] as const) {
      expect(html({ etat: "sans-planche", raison })).not.toMatch(/role="alert"|Réessayer/);
    }
  });
});

describe("AvantApres : posé nulle part, sans action serveur", () => {
  it("n'importe ni action ni service", () => {
    const source = readFileSync("src/components/facecam/parcours/AvantApres.tsx", "utf8");
    expect(source).not.toMatch(/from "@\/(app|services)\//);
  });
});
