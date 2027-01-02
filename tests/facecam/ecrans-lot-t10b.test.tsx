/** Lot T10-b : les écrans qui restaient (D-20c, D-20d, X-22d, X-14, X-36, D-25, X-19a). Réglages éteints : rien de neuf. */
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MesMots, MotsAVerifier } from "@/components/facecam/parcours/MesMots";
import { MonStyle } from "@/components/facecam/parcours/MonStyle";
import { ReglagesSimples } from "@/components/facecam/parcours/ReglagesSimples";
import { attendre, monter, texteDe, trouver } from "../aides/crochets-factices";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
const regler = vi.hoisted(() => vi.fn());
const discuter = vi.hoisted(() => vi.fn());
vi.mock("@/app/(studio)/face-camera/actions-reglages", () => ({ reglerVideoAction: regler }));
vi.mock("@/app/(studio)/face-camera/actions-mots", () => ({ ajouterMotAction: vi.fn(), retirerMotAction: vi.fn() }));
vi.mock("@/app/(studio)/videos/actions-facecam", () => ({ discuterAvecMonteurAction: discuter, validerLogoOutilAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));

const rendu = (n: ReactNode) => renderToStaticMarkup(n as never);
const bouton = (n: ReactNode, t: string) => trouver(n, (e) => e.type === "button").find((b) => texteDe(b).startsWith(t))!;
const clic = (n: ReactNode, t: string) => (bouton(n, t).props.onClick as () => void)();

describe("« Plus de choix » (D-20c, D-20d)", () => {
  const tout = ["rythmePlans", "look", "cadence", "rythmeCoupes", "profilSon", "formats", "lumiereStable", "dents", "montrerVisage", "volumeBruitages"] as const;

  it("range plans, couleurs, fluidité avant les coupes ; les quatre champs de D-20d à la fin", () => {
    const h = rendu(monter(ReglagesSimples, { videoId: "v", ouverts: [...tout], valeurs: {} }).rendre());
    const titres = ["Rythme des plans", "Couleurs", "Images par seconde", "Rythme des coupes", "Son", "Formats", "Lumière stable", "Dents", "Me montrer le visage avant / après", "Volume des bruitages"];
    const places = titres.map((t) => h.indexOf(`>${t}</legend>`));
    expect(places.every((p) => p > 0)).toBe(true);
    expect([...places].sort((a, b) => a - b)).toEqual(places);
  });

  it("des valeurs qui ne sont pas du texte partent telles quelles, et « conseillé » n'est qu'une pastille", () => {
    const onChange = vi.fn();
    const m = monter(ReglagesSimples, { ouverts: ["cadence", "volumeBruitages", "lumiereStable", "look"], valeurs: {}, onChange, conseilAmbiance: "interieur" });
    expect(texteDe(bouton(m.rendre(), "Intérieur"))).toContain("conseillé");
    expect(bouton(m.rendre(), "Intérieur").props["aria-pressed"]).toBe(false);
    clic(m.rendre(), "30");
    clic(m.rendre(), "Doux");
    clic(m.rendre(), "Oui");
    expect(onChange).toHaveBeenLastCalledWith({ cadence: 30, volumeBruitages: -3, lumiereStable: true });
  });

  it("la barre (X-22d) seulement si l'aperçu rapide est allumé ; éteint : « Appliquer », comme avant", () => {
    const sans = rendu(monter(ReglagesSimples, { videoId: "v", ouverts: ["retouche"], valeurs: {} }).rendre());
    expect(sans).toContain("Appliquer");
    expect(sans).not.toContain("Faire la vidéo");
    const avec = monter(ReglagesSimples, { videoId: "v", ouverts: ["retouche"], valeurs: { retouche: "naturel" }, barre: true });
    clic(avec.rendre(), "Soigné");
    const h = rendu(avec.rendre());
    expect(h).toContain("Faire la vidéo");
    expect(h).toContain("1 changement à appliquer");
    expect(h).not.toContain(">Appliquer<");
  });
});

describe("« Mon style » (D-20d)", () => {
  const vue = { numero: 4, phrase: "Dents : claires.", precedents: [{ numero: 2, phrase: "Son : clair." }] };

  it("replié, dit ses choix, et envoie le geste avec le numéro lu", () => {
    regler.mockReset().mockResolvedValue({ ok: true, donnees: { phrase: "Gardé." } });
    const m = monter(MonStyle, { videoId: "v", vue, teint: true, claude: false });
    const h = rendu(m.rendre());
    expect(h).toContain("<details");
    for (const t of ["Mon style, n° 4", "Dents : claires.", "Aucune image de vous ne part chez Claude."]) expect(h).toContain(t);
    clic(m.rendre(), "Garder les choix de cette vidéo");
    expect(regler).toHaveBeenLastCalledWith("v", { garderPourMesVideos: true, numeroLu: 4 });
  });

  it("revenir à un style d'avant demande une confirmation", () => {
    regler.mockReset().mockResolvedValue({ ok: true, donnees: { phrase: "Fait." } });
    const m = monter(MonStyle, { videoId: "v", vue, teint: false, claude: true });
    expect(bouton(m.rendre(), "Garder ce teint")).toBeUndefined();
    clic(m.rendre(), "Reprendre");
    expect(regler).not.toHaveBeenCalled();
    expect(rendu(m.rendre())).toContain("Vos prochaines vidéos prendront le style n° 2. Celles déjà faites ne changent pas.");
    clic(m.rendre(), "Oui, revenir");
    expect(regler).toHaveBeenCalledWith("v", { reprendreStyle: 2, numeroLu: 4 });
  });
});

describe("« Mes mots » (X-36)", () => {
  it("un champ, « Ajouter », et « Retirer » par mot", () => {
    const h = rendu(monter(MesMots, { mots: ["Zorblex"] }).rendre());
    for (const t of ["Mes mots", "Ajouter", "Zorblex", 'aria-label="Retirer : Zorblex"']) expect(h).toContain(t);
  });

  it("les mots douteux : rien sans mot ; sinon la question, « Oui, corriger » et « Non »", () => {
    expect(monter(MotsAVerifier, { videoId: "v", douteux: [] }).rendre()).toBeNull();
    const h = rendu(monter(MotsAVerifier, { videoId: "v", douteux: [{ lu: "Zorblecs", propose: "Zorblex", debutSec: 12 }] }).rendre());
    for (const t of ["Zorblecs", "0:12", "Zorblex", "Oui, corriger", "Non"]) expect(h).toContain(t);
  });
});

describe("« Oui, corriger » lit la réponse du monteur", () => {
  const douteux = [{ lu: "Zorblecs", propose: "Zorblex", debutSec: 12 }];
  const corriger = async (monteur: Record<string, unknown>) => {
    discuter.mockResolvedValueOnce({ ok: true, donnees: { monteur } });
    const m = monter(MotsAVerifier, { videoId: "v", douteux });
    clic(m.rendre(), "Oui, corriger");
    await attendre();
    return rendu(m.rendre());
  };

  it("une version en route : la ligne part, la réponse est dite", async () => {
    const h = await corriger({ texte: "Seuls les sous-titres sont refaits.", versionId: "v2" });
    expect(h).toContain("Seuls les sous-titres sont refaits.");
    expect(h).not.toContain("Oui, corriger");
  });

  it("seulement proposé ou pas compris : la ligne reste, la réponse est dite", async () => {
    const h = await corriger({ texte: "Voici ce que j’ai compris." });
    expect(h).toContain("Voici ce que j’ai compris.");
    expect(h).toContain("Oui, corriger");
  });
});

describe("dictée (X-19a, étapes 5 et 6)", () => {
  it("le micro maison est NOTRE transcription", () => {
    const source = readFileSync("src/components/facecam/dictee-maison.tsx", "utf8");
    expect(source).toContain("MicroMaison");
    expect(source).toContain("transcrireRemarqueAction");
  });

  it("plus aucune dictée du navigateur sur les écrans de la face caméra", () => {
    for (const f of ["src/components/facecam/FilMonteur.tsx", "src/components/facecam/EnvoiIphone.tsx"]) {
      const source = readFileSync(f, "utf8");
      expect(source).not.toMatch(/useDictee|SpeechRecognition|matieres\/Dictee/);
      expect(source).toContain("DicteeMaison");
    }
  });
});
