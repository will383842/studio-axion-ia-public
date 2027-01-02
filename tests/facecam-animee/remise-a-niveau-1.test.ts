/**
 * D-07 : remise à niveau, première moitié (neuf animations). Éteint : le dessin d'avant, à l'identique (empreintes
 * relevées AVANT la fiche). Mode uni (`mouvementUni`) : mêmes mouvements, chiffre arrêté net, aucun texte qui déborde.
 * AUCUN rendu vidéo : HTML statique. Les essais de dessin sautent sans les dépendances de `studio-rendu`.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ElementV4Plan } from "@/domaine/facecam-animee/plan";
import { EMPRISE_V4, ficheV4 } from "@/moteurs/montage-facecam-animee/realisateur/catalogue-v4";
import { adapterPlaquette } from "@/moteurs/montage-facecam/plaquettes-face-camera";

const AVEC_RENDU = existsSync("studio-rendu/node_modules/remotion/dist/esm/index.mjs");
const etat = vi.hoisted(() => ({ image: 0, uni: false }));
vi.mock("../../studio-rendu/node_modules/remotion/dist/esm/index.mjs", async (origine) => {
  const vrai = await origine<Record<string, unknown>>();
  // @ts-expect-error le react de studio-rendu n'a pas de types ici
  const { createElement: element, Fragment } = (await import("../../studio-rendu/node_modules/react/index.js")) as typeof import("react");
  return { ...vrai, Sequence: (p: { children?: React.ReactNode }) => element(Fragment, null, p.children), Audio: () => null, getInputProps: () => (etat.uni ? { mouvementUni: true } : {}), useCurrentFrame: () => etat.image, useVideoConfig: () => ({ fps: 30, width: 1080, height: 1920, durationInFrames: 90 }) };
});

// @ts-expect-error le react de studio-rendu n'a pas de types ici
const { createElement } = AVEC_RENDU ? ((await import("../../studio-rendu/node_modules/react/index.js")) as typeof import("react")) : ({} as typeof import("react"));
// @ts-expect-error le react de studio-rendu n'a pas de types ici
const { renderToStaticMarkup } = AVEC_RENDU ? ((await import("../../studio-rendu/node_modules/react-dom/server.js")) as typeof import("react-dom/server")) : ({} as typeof import("react-dom/server"));
const { RENDUS_V4 } = AVEC_RENDU ? await import("../../studio-rendu/compositions/interface-claire/motion-v4/registre-v4") : { RENDUS_V4: {} as Record<string, never> };

const DUREE = 90;
const IMAGES = [0, 5, 10, 20, DUREE - 1];
const dessin = (e: ElementV4Plan, image: number, duree = DUREE): string => {
  etat.image = image;
  const rendu = RENDUS_V4[e.id] as (e: ElementV4Plan, c: { rang: number }, d: number) => React.ReactNode;
  return renderToStaticMarkup(createElement("div", null, rendu(e, { rang: 0 }, duree)));
};
const el = (id: string, x: Partial<ElementV4Plan>): ElementV4Plan => ({ id, debut: 0, fin: DUREE / 30, ...x });
const ligne = (texte: string, a: number) => ({ texte, a });

const NEUF: Record<string, ElementV4Plan> = {
  EtiquetteTete: el("EtiquetteTete", { mots: ["VOS CLIENTS", "ATTENDENT"], lignes: [ligne("LE SOIR", 0)], instants: [0.4] }),
  MotSaute: el("MotSaute", { mots: ["GAGNEZ", "DU TEMPS"] }),
  RangeePastilles: el("RangeePastilles", { mots: ["3 ÉTAPES"], lignes: [ligne("1", 0.3), ligne("2", 0.9), ligne("3", 1.5)] }),
  CarteChecklist: el("CarteChecklist", { mots: ["À FAIRE"], lignes: [ligne("Les relances", 0.2), ligne("Les devis", 0.8), ligne("Les appels", 1.4)] }),
  CarteComparaison: el("CarteComparaison", { mots: ["SEUL", "AIDÉ", "1 HEURE", "AVANT OU APRÈS"], lignes: [ligne("MOIS 1", 0), ligne("MOIS 2", 0), ligne("MOIS 3", 0)], instants: [0.2, 0.9, 1.3] }),
  CarteStatuts: el("CarteStatuts", { mots: ["trie", "écrit", "envoie", "L'ÉQUIPE"], lignes: [ligne("AGENT TRI", 0.2), ligne("AGENT TEXTE", 0.8), ligne("AGENT ENVOI", 1.4)] }),
  GraphiqueBarres: el("GraphiqueBarres", { mots: ["RÉPONSES", "×2"], instants: [0.2, 1.2, 1.8] }),
  Chrono: el("Chrono", { mots: ["PAR AGENT"], nombre: 2700, instants: [0.33, 0.4] }),
  JaugePourcentage: el("JaugePourcentage", { mots: ["MONTAGE"], nombre: 100, instants: [0.2, 0.4, 0.6, 0.8] }),
};
/** Textes au plus long permis par le schéma (40 caractères), valeurs dites pour les barres. */
const LONG = "LES CLIENTS ATTENDENT TOUJOURS UNE SUITE";
const LONGS: Record<string, ElementV4Plan> = Object.fromEntries(
  Object.entries(NEUF).map(([id, e]) => [id, { ...e, mots: e.mots?.map(() => LONG), lignes: e.lignes?.map((l) => ({ ...l, texte: id === "RangeePastilles" ? "PROSPECTION" : LONG })) }]),
);
const DITES: ElementV4Plan = { ...NEUF.GraphiqueBarres, valeurs: [{ valeur: 40 }, { valeur: 20 }] };
const empreinte = (e: ElementV4Plan) => createHash("sha256").update(IMAGES.map((i) => dessin(e, i)).join("\n")).digest("hex").slice(0, 16);

/** Relevées AVANT de coder la fiche. Les trois `GraphiqueBarres` : relevées après X-47 (plus de barres inventées ni d'« AVANT »). */
const AVANT: Record<string, string> = {
  "EtiquetteTete": "7de50477a41bc00c",
  "MotSaute": "83df8f23bb646485",
  "RangeePastilles": "a53bb1cd5873ab77",
  "CarteChecklist": "d4f62aca0667f029",
  "CarteComparaison": "78a97670920876ee",
  "CarteStatuts": "15766834508ff00c",
  "GraphiqueBarres": "11ce7a668d20b570",
  "Chrono": "e76723752b8d299f",
  "JaugePourcentage": "891b7cc74d181d76",
  "EtiquetteTete long": "ef798a479d7961b6",
  "MotSaute long": "baf94d40e26b8896",
  "RangeePastilles long": "a6096625801ca02e",
  "CarteChecklist long": "0e7fe7fc78444c88",
  "CarteComparaison long": "2bdcb17d1733a6ae",
  "CarteStatuts long": "60fe9ff9d01ba2ed",
  "GraphiqueBarres long": "5e5aa8cb5eaa8c09",
  "Chrono long": "0f4a6d13e4df2380",
  "JaugePourcentage long": "22e921b33aa17983",
  "GraphiqueBarres dites": "c85aaf750bb41e3a",
};

const CAS: [string, ElementV4Plan][] = [...Object.entries(NEUF), ...Object.entries(LONGS).map(([id, e]): [string, ElementV4Plan] => [`${id} long`, e]), ["GraphiqueBarres dites", DITES]];

beforeEach(() => { etat.uni = false; etat.image = 0; });

describe.skipIf(!AVEC_RENDU)("D-07 · éteint : le dessin d'avant", () => {
  it.each(CAS)("%s", (id, e) => {
    if (process.env.RELEVER_EMPREINTES) console.log(`  "${id}": "${empreinte(e)}",`);
    expect(empreinte(e)).toBe(AVANT[id]);
  });
});

/** Chaque texte affiché, avec le corps et la police hérités : largeur calculée = lettres × corps × chasse. */
function textes(html: string): { texte: string; largeur: number }[] {
  const pile: { corps: number; chasse: number }[] = [{ corps: 16, chasse: 0.79 }];
  const res: { texte: string; largeur: number }[] = [];
  for (const m of html.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>|([^<]+)/g)) {
    const [, ferme, balise, attributs, seule, texte] = m;
    const haut = pile[pile.length - 1];
    if (texte !== undefined) res.push({ texte: texte.replaceAll("&#x27;", "'"), largeur: texte.replaceAll("&#x27;", "'").length * haut.corps * haut.chasse });
    else if (ferme) pile.pop();
    else if (!seule && balise !== "br") {
      const corps = Number(/font-size:\s*([\d.]+)px/.exec(attributs)?.[1] ?? haut.corps);
      const police = /font-family:([^;"]*(&quot;[^;]*)?)/.exec(attributs)?.[1];
      pile.push({ corps, chasse: police ? (police.includes("Inter") ? 0.62 : 0.79) : haut.chasse });
    }
  }
  return res;
}
const styles = (html: string, motif: RegExp) => [...html.matchAll(motif)].map((m) => m[1]);

describe.skipIf(!AVEC_RENDU)("D-07 · mode uni", () => {
  beforeEach(() => { etat.uni = true; });

  it.each(Object.keys(LONGS))("%s : aucun texte du plan plus large que sa zone", (id) => {
    const r = EMPRISE_V4[(ficheV4(id) as { gabarit: "M1" | "M2" }).gabarit];
    const zone = (r.x1 - r.x0) * 1080;
    for (const t of textes(dessin(LONGS[id], DUREE - 20))) expect(t.largeur, t.texte).toBeLessThanOrEqual(zone);
  });

  it("un texte n'est coupé ni au milieu d'un mot, ni après « de », ni avec des points de suspension", () => {
    const mots = new Set(["", "…", ...LONG.split(" ")]);
    for (const id of Object.keys(LONGS)) {
      const html = dessin(LONGS[id], DUREE - 20);
      for (const { texte } of textes(html)) {
        expect(texte).not.toContain("…");
        const dits = texte.split(" ");
        if (dits[0] !== "" && LONG.startsWith(dits[0]) && dits.length > 1) for (const d of dits) expect(mots).toContain(d);
      }
    }
  });

  it("Chrono à 2 700 s : la plaque a la même largeur à toutes les images", () => {
    const largeurs = new Set<string>();
    for (let i = 3; i < 60; i++) for (const w of styles(dessin(NEUF.Chrono, i), /data-plaque="temps"[^>]*style="width:(\d+)px/g)) largeurs.add(w);
    expect(largeurs.size).toBe(1);
  });

  it("jauge à 100 : le nombre a la même largeur à toutes les images", () => {
    const largeurs = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const w = styles(dessin(NEUF.JaugePourcentage, i), /data-plaque="pourcent"[^>]*style="width:(\d+)px/g);
      expect(w.length, `image ${i}`).toBe(i < 1 ? w.length : 1);
      for (const x of w) largeurs.add(x);
    }
    expect(largeurs.size).toBe(1);
  });

  it("Chrono : quinze images après l'arrêt, le dessin ne bouge plus", () => {
    const e = { ...NEUF.Chrono, instants: [0.33, 0.33] }; // arrêt à l'image 10 + 14 = 24
    const arret = dessin(e, 24);
    expect(arret).toContain(">45:00<");
    for (let i = 25; i <= 39; i++) expect(dessin(e, i), `image ${i}`).toBe(arret);
  });

  it("jauge : quinze images après l'arrêt, le nombre ne bouge plus et vaut la valeur du plan", () => {
    const nombre = (i: number) => /data-plaque="pourcent"[\s\S]*?<\/span>/.exec(dessin({ ...NEUF.JaugePourcentage, nombre: 73 }, i))![0];
    const arret = nombre(24); // dernier saut à l'image 24
    expect(arret).toContain(">73<");
    for (let i = 25; i <= 39; i++) expect(nombre(i), `image ${i}`).toBe(arret);
  });

  it("barres aux valeurs dites : elles s'arrêtent à la hauteur dite, sans doublement ni « AVANT », et ne bougent plus", () => {
    const e = { ...DITES, instants: [0.2, 0.6, 0.8] };
    const arret = dessin(e, 55);
    const hauteurs = styles(arret, /width:112px;height:([\d.]+)px/g).map(Number);
    expect(hauteurs).toEqual([340, 170]);
    expect(arret).not.toContain("AVANT");
    for (let i = 56; i <= 70; i++) expect(dessin(e, i), `image ${i}`).toBe(arret);
  });
});

describe.skipIf(!AVEC_RENDU)("D-07 · mode uni : la pose de 1,2 s est tenue sur le dessin", () => {
  beforeEach(() => { etat.uni = true; });
  /** Images entre le début de la sortie et la fin. */
  const SORTIES: Record<string, number> = { EtiquetteTete: 9, MotSaute: 9, RangeePastilles: 15 };
  const court = (id: string, x: Partial<ElementV4Plan> = {}): ElementV4Plan => ({ ...NEUF[id], fin: 1, ...x });
  const POSES: [string, ElementV4Plan][] = [
    ...Object.keys(NEUF).map((id): [string, ElementV4Plan] => [id, court(id)]),
    ["EtiquetteTete, une ligne seule", court("EtiquetteTete", { mots: ["VOS CLIENTS"], lignes: [], instants: [] })],
    ["EtiquetteTete, seconde ligne tardive", court("EtiquetteTete", { instants: [1.5] })],
    ["MotSaute sans sur-étiquette", court("MotSaute", { mots: ["GAGNEZ"] })],
    ["RangeePastilles, dites d'un coup", court("RangeePastilles", { lignes: [ligne("1", 0), ligne("2", 0), ligne("3", 0)] })],
    ["Chrono, libellé tardif", court("Chrono", { instants: [0.33, 2] })],
    ["CarteStatuts, « fait » dit tard", court("CarteStatuts", { instants: [3] })],
    ["GraphiqueBarres, « doublé » dit tard", court("GraphiqueBarres", { instants: [0.2, 2, 2.1] })],
    ["GraphiqueBarres dites", { ...DITES, fin: 1 }],
    ["JaugePourcentage, dernier saut tardif", court("JaugePourcentage", { instants: [0.2, 2] })],
  ];

  it.each(POSES)("%s : 36 images immobiles, tout arrivé, avant la sortie", (_nom, e) => {
    const r = adapterPlaquette(e, 60, true);
    if (!("element" in r)) throw new Error(`écartée : ${r.ecartee}`);
    const D = Math.round((r.element.fin - r.element.debut) * 30);
    const sortie = SORTIES[e.id] ?? 6;
    const images = Array.from({ length: D }, (_, i) => dessin(r.element, i, D));
    let immobile = D - sortie;
    while (immobile > 0 && images[immobile - 1] === images[D - sortie]) immobile--;
    expect(D - sortie - immobile).toBeGreaterThanOrEqual(36);
    // La sortie part bien là, et l'image posée est l'état final : une plaquette bien plus longue ne montre rien de plus.
    expect(images[D - sortie + 2]).not.toBe(images[D - sortie]);
    expect(images[D - sortie]).toBe(dessin(r.element, D + 60, D + 120));
  });
});

describe("D-07 · le mouvement n'est pas réinventé", () => {
  it("les neuf fichiers n'ont aucune exception, et l'ancien catalogue garde BadgeProfil", () => {
    const permis = JSON.parse(readFileSync("scripts/controle-mouvement-exceptions.json", "utf8")).fichiers as Record<string, unknown>;
    for (const id of Object.keys(NEUF)) expect(Object.keys(permis).filter((f) => f.endsWith(`/${id}.tsx`))).toEqual([]);
    expect(ficheV4("BadgeProfil")?.actif).toBe(true);
  });
});

describe.skipIf(!AVEC_RENDU)("D-07 · la coupe d'un texte trop long", () => {
  // Place de 14 lettres à 40 px.
  it.each([
    ["LA RELANCE DE VOS CLIENTS", "LA RELANCE"],
    ["RÉPONDEZ À CHAQUE DEMANDE", "RÉPONDEZ"],
    ["DU TEMPS POUR LES DEVIS", "DU TEMPS"],
  ])("« %s » : entre deux mots, jamais après un mot de liaison", async (phrase, attendu) => {
    const { ajuster } = await import("../../studio-rendu/compositions/interface-claire/motion-v4/lot1/EtiquetteTete");
    expect(ajuster(phrase, 14 * 40 * 0.79 + 1, 72)).toMatchObject({ texte: attendu });
    expect(ajuster(phrase, 14 * 40 * 0.79 + 1, 72).corps).toBeGreaterThanOrEqual(40);
  });
});
