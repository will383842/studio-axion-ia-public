/**
 * X-47 : aucune plaquette ne cache un mot, n'en coupe un, ni n'affiche un mot que le plan ne donne pas.
 * AUCUN rendu vidéo : HTML statique, largeurs CALCULÉES (lettres × corps × chasse, comme `corpsPour`).
 * Les essais de dessin sautent sans les dépendances de `studio-rendu` ; la lecture des mots écrits en dur, elle, tourne toujours.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { ElementV4Plan } from "@/domaine/facecam-animee/plan";

const AVEC_RENDU = existsSync("studio-rendu/node_modules/remotion/dist/esm/index.mjs");
if (!AVEC_RENDU) console.warn("X-47 : studio-rendu/node_modules absent, dessins NON vérifiés");
const etat = vi.hoisted(() => ({ image: 0, uni: false }));
vi.mock("../../studio-rendu/node_modules/remotion/dist/esm/index.mjs", async (origine) => {
  const vrai = await origine<Record<string, unknown>>();
  // @ts-expect-error le react de studio-rendu n'a pas de types ici
  const { createElement: element, Fragment } = (await import("../../studio-rendu/node_modules/react/index.js")) as typeof import("react");
  return { ...vrai, Sequence: (p: { children?: React.ReactNode }) => element(Fragment, null, p.children), Audio: () => null, OffthreadVideo: () => null, staticFile: (c: string) => c, getInputProps: () => (etat.uni ? { mouvementUni: true } : {}), useCurrentFrame: () => etat.image, useVideoConfig: () => ({ fps: 30, width: 1080, height: 1920, durationInFrames: 90 }) };
});

// @ts-expect-error le react de studio-rendu n'a pas de types ici
const { createElement } = AVEC_RENDU ? ((await import("../../studio-rendu/node_modules/react/index.js")) as typeof import("react")) : ({} as typeof import("react"));
// @ts-expect-error le react de studio-rendu n'a pas de types ici
const { renderToStaticMarkup } = AVEC_RENDU ? ((await import("../../studio-rendu/node_modules/react-dom/server.js")) as typeof import("react-dom/server")) : ({} as typeof import("react-dom/server"));
const { RENDUS_V4 } = AVEC_RENDU ? await import("../../studio-rendu/compositions/interface-claire/motion-v4/registre-v4") : { RENDUS_V4: {} as Record<string, never> };

const DUREE = 90;
const TOUTES = Array.from({ length: DUREE }, (_, i) => i);
const dessin = (e: ElementV4Plan, image: number): string => {
  etat.image = image;
  const rendu = RENDUS_V4[e.id] as (e: ElementV4Plan, c: { rang: number }, d: number) => React.ReactNode;
  return renderToStaticMarkup(createElement("div", null, rendu(e, { rang: 0 }, DUREE)));
};
const decoder = (t: string) => t.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
const noeuds = (html: string) => [...html.matchAll(/>([^<]+)</g)].map((m) => decoder(m[1]));

const INVENTES = ["ZAZA", "ZOZO", "ZIZI", "ZUZU", "ZEZE", "ZYZY"];
const LIGNES = ["KAKA", "KOKO", "KIKI"];
const plan = (id: string, x: Partial<ElementV4Plan> = {}): ElementV4Plan => ({
  id, debut: 0, fin: DUREE / 30, mots: [...INVENTES], lignes: LIGNES.map((texte, k) => ({ texte, a: 0.3 + 0.5 * k })), instants: [0.3, 0.9, 1.5, 1.8, 2.1], nombre: 42, ...x,
});
/** Plaquettes qui exigent une vidéo d'illustration : leur dessin s'arrête sans elle. */
const AVEC_VIDEO = new Set(["AvantApres", "MosaiqueVideos", "duel-video"]);
const IDS = Object.keys(RENDUS_V4).filter((id) => !AVEC_VIDEO.has(id));

/**
 * Liste blanche : des mots d'INTERFACE, pas des affirmations. « COMMENTAIRES », « Vous », « Écrire », « PUBLIER » : la carte d'un commentaire ;
 * « COMMANDE », « Tapez une commande… » : l'en-tête et le champ de la carte de saisie ; les jours : un calendrier.
 */
const BLANCHE = ["COMMENTAIRES", "Vous", "Écrire", "PUBLIER", "COMMANDE", "Tapez une commande…", "LUN", "MAR", "MER", "JEU", "VEN", "SAM", "DIM"];

/** Mots de trois lettres ou plus qui ne viennent ni du plan ni de la liste blanche. Un texte tapé lettre à lettre est un début de mot du plan. */
function inconnus(e: ElementV4Plan, images = TOUTES): string[] {
  const dits = [...(e.mots ?? []), ...(e.lignes ?? []).map((l) => l.texte)];
  const permis = [...dits, ...BLANCHE].flatMap((t) => t.toLocaleUpperCase("fr-FR").split(/\s+/));
  const res = new Set<string>();
  for (const i of images) {
    for (const t of noeuds(dessin(e, i))) {
      if (BLANCHE.includes(t)) continue;
      for (const m of t.match(/\p{L}{3,}/gu) ?? []) if (!permis.some((p) => p.startsWith(m.toLocaleUpperCase("fr-FR")))) res.add(m);
    }
  }
  return [...res];
}

/**
 * TROUVÉS par cet essai et PAS corrigés ici (fichiers hors de la fiche X-47) : la liste est exacte, elle ne peut que baisser.
 * `FenetreDouble` : un faux message avec son devis ; `JaugePourcentage` : des paliers de montage écrits en dur.
 */
const RESTE = ["FenetreDouble : DEVIS", "FenetreDouble : ENVOYER", "FenetreDouble : ENVOYÉ", "FenetreDouble : MESSAGE", "FenetreDouble : NOUVEAU", "FenetreDouble : OBJET", "FenetreDouble : PDF", "FenetreDouble : VOTRE", "JaugePourcentage : PRÊT", "JaugePourcentage : SON", "JaugePourcentage : TEXTE", "JaugePourcentage : VIDÉO"];

/** Mots écrits en dur dans le SOURCE d'une plaquette : texte entre deux balises, attribut `titre="…"` (les valeurs par défaut des propriétés ne sont pas lues), texte de repli `|| "…"` ou `? "" : "…"`. */
function ecritsEnDur(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/.*$/gm, "");
  const motifs = [/[\w"'}/]>([^<>{}=;()|&]*)<\//g, /\btitre="([^"]*)"/g, /\|\|[ ]*"([^"]*)"/g, /\?[ ]*""[ ]*:[ ]*"([^"]*)"/g];
  return motifs.flatMap((m) => [...code.matchAll(m)].map((x) => x[1].trim())).filter((t) => /\p{L}{3}/u.test(t));
}

describe("X-47 · mots écrits en dur dans les trois plaquettes (lecture du source, sans Remotion)", () => {
  const lire = (chemin: string) => ecritsEnDur(readFileSync(`studio-rendu/compositions/interface-claire/motion-v4/${chemin}.tsx`, "utf8"));

  it("seuls des mots d'interface de la liste blanche sont écrits", () => {
    const trouves = ["lot2/CarteCommande", "lot2/GraphiqueBarres", "lot4/FenetreTelephone"].flatMap(lire);
    expect(trouves.filter((t) => !BLANCHE.includes(t))).toEqual([]);
    // La lecture voit bien les textes : sans ces deux-là, un « aucun mot » ne prouverait rien.
    expect(trouves).toEqual(expect.arrayContaining(["COMMANDE", "Tapez une commande…"]));
  });

  it("un mot écrit entre deux balises serait vu", () => {
    expect(ecritsEnDur('<div style={x}>AVANT</div> // <b>NON</b>')).toEqual(["AVANT"]);
  });
});

describe.skipIf(!AVEC_RENDU)("X-47 · aucun mot que le plan ne donne pas", () => {
  it.each([false, true])("mode uni : %s, toutes les plaquettes, toutes les images", (uni) => {
    etat.uni = uni;
    const trouves = IDS.flatMap((id) => inconnus(plan(id)).map((m) => `${id} : ${m}`));
    expect(trouves.sort()).toEqual(RESTE);
  });

  it.each([false, true])("mode uni : %s, sans mot ni valeur", (uni) => {
    etat.uni = uni;
    const vides = ["CarteCommande", "GraphiqueBarres", "FenetreTelephone"];
    expect(vides.flatMap((id) => inconnus(plan(id, { mots: [], lignes: [] })).map((m) => `${id} : ${m}`))).toEqual([]);
  });

  it.each([false, true])("mode uni : %s, graphique avec valeurs dites : pas d'« AVANT »", (uni) => {
    etat.uni = uni;
    expect(inconnus(plan("GraphiqueBarres", { valeurs: [{ valeur: 40 }, { valeur: 20 }] }))).toEqual([]);
  });

  it("chaque mot donné aux trois plaquettes est dessiné au moins une image", () => {
    etat.uni = false;
    for (const id of ["CarteCommande", "GraphiqueBarres", "FenetreTelephone"]) {
      const e = plan(id, { mots: id === "GraphiqueBarres" ? ["ZAZA", "ZOZO"] : id === "FenetreTelephone" ? ["ZAZA", "ZOZO", "ZIZI"] : [...INVENTES] });
      const vus = TOUTES.map((i) => noeuds(dessin(e, i)).join(" ")).join(" ");
      for (const m of e.mots!) expect(vus, `${id} : ${m}`).toContain(m);
    }
  });

  it("le graphique sans valeurs ne dessine aucune barre ; avec, une par valeur", () => {
    const barres = (e: ElementV4Plan) => (dessin(e, DUREE - 10).match(/border-radius:10px 10px 0 0/g) ?? []).length;
    expect(barres(plan("GraphiqueBarres", { mots: ["ZAZA", "ZOZO"] }))).toBe(0);
    expect(barres(plan("GraphiqueBarres", { mots: ["ZAZA", "ZOZO"], valeurs: [{ valeur: 40 }, { valeur: 20 }] }))).toBe(2);
  });

  it("le téléphone sans mot n'a ni étiquette ni plaque vide, mais garde sa coche", () => {
    const html = dessin(plan("FenetreTelephone", { mots: [] }), 60);
    expect(html).not.toContain("font-family:&quot;V4 Montserrat");
    expect(noeuds(html).filter((t) => t.trim())).toEqual([]);
    expect(html).toContain("<svg");
  });
});

/* ------------------------------------------------------------------ Textes longs (40 signes : la limite du schéma) ------------------------------------------------------------------ */

type Boite = { x0: number; x1: number; y0: number; y1: number };
/** Chaque nœud de texte avec le corps et la police hérités : largeur = lettres × corps × chasse (Inter 0,62 ; Montserrat 0,79). */
function largeurs(html: string): { texte: string; corps: number; largeur: number }[] {
  const pile = [{ corps: 16, chasse: 0.79 }];
  const res: { texte: string; corps: number; largeur: number }[] = [];
  for (const m of html.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>|([^<]+)/g)) {
    const [, ferme, balise, attributs, seule, texte] = m;
    const haut = pile[pile.length - 1];
    if (texte !== undefined) res.push({ texte: decoder(texte), corps: haut.corps, largeur: decoder(texte).length * haut.corps * haut.chasse });
    else if (ferme) pile.pop();
    else if (!seule && balise !== "br") {
      const corps = Number(/font-size:\s*([\d.]+)px/.exec(attributs)?.[1] ?? haut.corps);
      const police = /font-family:(?:&quot;)?([^;&"]+)/.exec(attributs)?.[1];
      pile.push({ corps, chasse: police ? (police.includes("Inter") ? 0.62 : 0.79) : haut.chasse });
    }
  }
  return res;
}
const LONG = "LES CLIENTS ATTENDENT TOUJOURS UNE SUITE";
const SANS_ESPACE = "ANTICONSTITUTIONNELLEMENTANTICONSTITUTIO";
/** Largeur utile (px) de chaque zone des trois plaquettes, au plus large des mots qui y entrent. */
const PLACE: Record<string, number> = { CarteCommande: 860, GraphiqueBarres: 860, FenetreTelephone: 972 };
const longs = (id: string, texte: string) => plan(id, { mots: Array.from({ length: 6 }, () => texte), valeurs: id === "GraphiqueBarres" ? [{ valeur: 40 }, { valeur: 20 }] : undefined });

describe.skipIf(!AVEC_RENDU)("X-47 · textes de 40 signes : rien ne sort, aucun mot n'est perdu", () => {
  const CAS = Object.keys(PLACE).flatMap((id) => [false, true].flatMap((uni) => [LONG, SANS_ESPACE].map((t): [string, boolean, string] => [id, uni, t])));
  it.each(CAS)("%s, uni %s : %s", (id, uni, texte) => {
    etat.uni = uni;
    const e = longs(id, texte);
    const vus = new Set<string>();
    for (const i of [20, 45, 60, DUREE - 10]) {
      for (const t of largeurs(dessin(e, i))) {
        expect(t.largeur, `${t.texte} à ${t.corps}px`).toBeLessThanOrEqual(PLACE[id]);
        for (const m of t.texte.split(" ")) vus.add(m);
      }
    }
    for (const m of texte.split(" ")) expect([...vus], m).toContain(m);
  });

  it.each([LONG, SANS_ESPACE, "ZAZA ZOZO"])("carte de saisie : l'étiquette ne recouvre ni le titre ni les côtés de l'écran, à toutes les images (%s)", (texte) => {
    etat.uni = false;
    const e = plan("CarteCommande", { mots: ["ZAZA", texte, "ZOZO", "ZIZI"] });
    let vue = 0;
    for (const i of TOUTES) {
      const b = etiquetteEtTitre(dessin(e, i));
      if (!b) continue;
      vue++;
      expect(b.etiquette.x0, `image ${i}`).toBeGreaterThanOrEqual(b.titre.x1);
      expect(b.etiquette.x1, `image ${i}`).toBeLessThanOrEqual(CARTE_L);
      expect(b.etiquette.y1, `image ${i} : au-dessus du corps de la carte`).toBeLessThanOrEqual(CARTE_ENTETE + 7);
    }
    expect(vue).toBeGreaterThan(30);
  });
});

const CARTE_L = 0.86 * 1080;
const CARTE_ENTETE = 106;
/** Rectangles (repère de la carte) de l'étiquette posée en débord et du titre d'en-tête ; `null` tant que l'étiquette n'est pas là. */
function etiquetteEtTitre(html: string): { etiquette: Boite; titre: Boite } | null {
  const m = /left:([\d.]+)px;top:([\d.]+)px;transform:translate\(-50%, -50%\) translate\([^)]*\) rotate\((-?[\d.]+)deg\) scale\(([\d.]+)\)[^>]*>(<div[\s\S]*?)<\/div><\/div><\/div><\/div>/.exec(html);
  if (!m) return null;
  const [x, y, rot, e] = [Number(m[1]), Number(m[2]), (Number(m[3]) * Math.PI) / 180, Number(m[4])];
  const t = largeurs(m[5] + "</div>").filter((n) => n.texte.trim());
  const corps = t[0].corps;
  const l = Math.max(...t.map((n) => n.largeur)) + corps * 0.6 + 10;
  const h = t.length * corps * 1.1 + corps * 0.32 + 10;
  const demiL = (e * (l * Math.abs(Math.cos(rot)) + h * Math.abs(Math.sin(rot)))) / 2;
  const demiH = (e * (l * Math.abs(Math.sin(rot)) + h * Math.abs(Math.cos(rot)))) / 2;
  const titre = largeurs(html).find((n) => n.texte === "COMMANDE")!;
  return { etiquette: { x0: x - demiL, x1: x + demiL, y0: y - demiH, y1: y + demiH }, titre: { x0: 37, x1: 37 + titre.largeur + 8 * 0.04 * titre.corps, y0: 0, y1: CARTE_ENTETE } };
}
