/**
 * Calendrier T12 : l'Agenda du téléphone montre le libellé du format, la pastille « 1er commentaire » (mêmes règles que la
 * grille) et un bilan compact de la semaine, sans tableau ni défilement horizontal. Rendu serveur, données fictives.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BilanCompact } from "@/components/calendrier/BilanCompact";
import type { EntreeApercu } from "@/components/calendrier/apercu-reseau";
import { VueAgenda } from "@/components/calendrier/VueAgenda";
import { annotationsAgenda, type EntreeLue } from "@/components/calendrier/rangees-calendrier";
import { bilanSemaine } from "@/domaine/calendrier/format-editorial";

const AUJOURDHUI = "2026-11-11";
const carte = (sur: Partial<EntreeLue>): EntreeLue => ({ cle: "a", jour: "2026-11-12", reseau: "instagram", type: "video", etat: "programme", heure: "09:00", titre: "T", ...sur }) as EntreeLue;
const entrees: EntreeLue[] = [
  carte({ cle: "reel", reel: true, premierCommentaire: "Lien en bio" }),
  carte({ cle: "epingle", reseau: "pinterest", type: "image", premierCommentaire: "x" }),
  carte({ cle: "story", story: true, type: "image", premierCommentaire: "x" }),
  carte({ cle: "tiktok", reseau: "tiktok", premierCommentaire: "x" }),
  carte({ cle: "inconnu-com", reseau: "facebook", type: "carrousel" }),
];
const rendre = () => renderToStaticMarkup(<VueAgenda entrees={entrees as unknown as EntreeApercu[]} semaineDu={AUJOURDHUI} aujourdhui={AUJOURDHUI} {...annotationsAgenda(entrees)} />);

const carteRendue = (cle: string) => rendre().split("data-carte=").find((b) => b.startsWith(`"${cle}"`)) ?? "";

describe("Agenda mobile : format et pastille", () => {
  it("affiche le libellé du format sur chaque carte", () => {
    const h = rendre();
    expect(h).toContain(">Reel<");
    expect(h).not.toMatch(/data-format-libelle[^>]*>Épingle</); // déjà dans le libellé de type : pas de pastille en double
    expect(h).toContain(">Story<");
    expect(h).not.toMatch(/data-format-libelle[^>]*>Carrousel</);
    expect(h).toContain("Instagram, Reel, 09:00");
    expect(h).not.toContain("Vidéo, Reel");
    expect(h).not.toContain("format Reel");
  });
  it("Épingle n'apparaît qu'une fois sur la carte de l'épingle", () => {
    const c = carteRendue("epingle");
    expect(c.match(/>Épingle</g)).toHaveLength(1);
  });
  it("Carrousel n'apparaît qu'une fois sur la carte du carrousel", () => {
    const c = rendre().split("<button").filter((b) => b.includes("Carrousel"))[0] ?? "";
    expect(c.match(/>Carrousel</g)).toHaveLength(1);
  });
  it("Reel : une seule pastille de format, aucun ancien repère", () => {
    const c = carteRendue("reel");
    expect(c.match(/data-format="/g)).toHaveLength(1);
    expect(c).toContain('data-format="reel"');
    expect(c).not.toMatch(/data-format-libelle|data-video|data-reel/);
  });
  it("reel marqué sur story, TikTok ou carrousel : une seule pastille, celle du vrai format (Story, Vidéo, Carrousel)", () => {
    const es = [carte({ cle: "rs", reel: true, story: true, type: "image" }), carte({ cle: "rt", reel: true, reseau: "tiktok" }), carte({ cle: "rc", reel: true, reseau: "facebook", type: "carrousel" }), carte({ cle: "rl", reel: true, reseau: "linkedin" })];
    const h = renderToStaticMarkup(<VueAgenda entrees={es as unknown as EntreeApercu[]} semaineDu={AUJOURDHUI} aujourdhui={AUJOURDHUI} {...annotationsAgenda(es)} />);
    const attendu = { rs: "story", rt: "video", rc: "carrousel", rl: "video" };
    for (const [k, f] of Object.entries(attendu)) {
      const c = h.split("data-carte=").find((b) => b.startsWith(`"${k}"`)) ?? "";
      expect(c.match(/data-format="/g), k).toHaveLength(1);
      expect(c, k).toContain(`data-format="${f}"`);
      expect(c, k).not.toContain("Reel");
    }
  });
  it("montre la pastille 1er commentaire seulement si connue et utile", () => {
    const h = rendre();
    expect(h.match(/data-pastille-commentaire="oui"/g)).toHaveLength(1);
    expect(h).toContain("1er commentaire : oui");
    // story, TikTok, Pinterest : sans objet ; commentaire inconnu : pas de bruit.
    expect(h).not.toContain("sans objet");
    expect(h).not.toContain("à vérifier");
  });
  it("sans annotations, le rendu reste celui d'avant", () => {
    const h = renderToStaticMarkup(<VueAgenda entrees={entrees as unknown as EntreeApercu[]} semaineDu={AUJOURDHUI} aujourdhui={AUJOURDHUI} />);
    expect(h).not.toContain("data-format-libelle");
    expect(h).not.toContain("data-pastille-commentaire");
  });
  it("les cartes ont une cible tactile d'au moins 44 px", () => {
    expect(rendre()).toMatch(/<button[^>]*min-h-11/);
  });
});

describe("Bilan compact (téléphone)", () => {
  const bilan = bilanSemaine([{ jour: "2026-11-09", reseau: "instagram", type: "video", ratio: "9:16", dureeSec: 20 }], [{ format: "reel", reseau: "instagram", parSemaine: 3 }], AUJOURDHUI, AUJOURDHUI);
  const h = renderToStaticMarkup(<BilanCompact bilan={bilan} />);
  it("dit cible, programmé et manque par format, avec aria-label", () => {
    expect(h).toContain('data-format="reel"');
    expect(h).toContain("1 / 3");
    expect(h).toContain("Manque 2");
    expect(h).toContain('aria-label="Instagram, Reel : cible 3, programmé 1, manque 2"');
  });
  it("sans tableau, sans défilement horizontal, lignes de 44 px", () => {
    expect(h).not.toContain("<table");
    expect(h).not.toContain("overflow-x-auto");
    expect(h).toContain("min-h-11");
  });
  it("reprend les jours manqués du bilan ordinateur", () => {
    const b = bilanSemaine([], [{ format: "reel", reseau: "instagram", parSemaine: 3 }], "2026-11-15", "2026-11-09");
    expect(b.lignes[0].joursManques.length).toBeGreaterThan(0);
    const h = renderToStaticMarkup(<BilanCompact bilan={b} />);
    expect(h).toContain("Jours manqués :");
    expect(h).toMatch(/aria-label="[^"]*jours manqués [^"]+"/);
  });
  it("sans cible : une phrase", () => {
    expect(renderToStaticMarkup(<BilanCompact bilan={{ lignes: [], inconnus: 0 }} />)).toContain("Aucune cible définie");
  });
});
