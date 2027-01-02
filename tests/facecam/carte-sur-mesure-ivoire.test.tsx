/** CODE-166 · la carte sur mesure en ivoire : dessin, contrôle des couleurs, consigne du chat. Textes inventés. */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { carteExemple, couleursDe, miseEnPage, preparerCarte } from "@/briques/motion";
import { documentSurMesure, verifierSurMesure } from "@/briques/motion/sur-mesure";
import type { ConsigneFacecam } from "@/domaine/facecam";
import { entreesFacecamVides } from "@/domaine/facecam";
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import { habillageFacecam, sousTitresMaisonDe, type CartePosee, type EntreeHabillageFacecam } from "@/moteurs/montage-facecam/habillage";
import { habillageFacecamRatio } from "@/moteurs/montage-facecam/declinaisons";
import { erreursDesCartes, piloterMonteur, type EntreeMonteur } from "@/moteurs/montage-facecam/monteur/agent";
import { lireReglagesMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";

const MOTEUR = join(__dirname, "../../studio-rendu/package.json");
const requis = createRequire(existsSync(join(__dirname, "../../studio-rendu/node_modules/react")) ? MOTEUR : __filename);
const { createElement } = requis("react") as typeof import("react");
const { renderToStaticMarkup } = requis("react-dom/server") as typeof import("react-dom/server");
const faux = vi.hoisted(() => () => ({
  useCurrentFrame: () => 20,
  delayRender: () => 1,
  continueRender: () => undefined,
  AbsoluteFill: (p: { children?: unknown; style?: object }) => ({ $$typeof: Symbol.for("react.transitional.element"), type: "div", key: null, ref: null, props: { style: p.style, children: p.children } }),
}));
vi.mock("remotion", () => faux());
vi.mock("../../studio-rendu/node_modules/remotion/dist/esm/index.mjs", () => faux());
vi.mock("../../studio-rendu/compositions/commune/motion/polices", () => ({ chargerPolicesMotion: () => undefined }));

const MOTS: MotHorodate[] = "voici trois choses à retenir pour gagner du temps chaque semaine".split(" ").map((mot, i) => ({ mot, debutSec: i * 0.4, finSec: i * 0.4 + 0.35 }));
const JS = "const tl = gsap.timeline({paused:true}); AXION.enregistrer(tl);";
const VARIABLES = { html: '<div class="t">Bonjour</div>', css: ".t{color:var(--axion-creme);font-size:80px}", js: JS };
const avecCouleur = (c: string) => ({ ...VARIABLES, css: `.t{color:${c};font-size:80px}` });
const posee = (x: Partial<CartePosee>): CartePosee => ({ id: "c1", debutSec: 0.5, finSec: 5.5, disposition: "moitie-haute", ...x });
const entree = (cartes: CartePosee[], x: Partial<EntreeHabillageFacecam> = {}): EntreeHabillageFacecam => ({ pisteMonteeCle: "montage.mov", dureeSec: 12, mots: MOTS, cartes, prefixeCartes: "cartes", cartesAutoRetirees: [], occupes: [{ debutSec: 6, finSec: 12 }], ...x });
const commande = (marque: boolean) => ({ formatId: "facecam", entrees: marque ? { facecamCartesIvoire: 1 } : {}, styles: {} }) as unknown as CommandeFabrication;
const props = (r: { parametres: { proprietes: unknown } }) => r.parametres.proprietes as { palette?: string; html?: string };

describe("le dessin", () => {
  const document = (extra: object = {}, controle = false) =>
    documentSurMesure({ html: "<div>Bonjour</div>", css: "div{color:var(--axion-creme)}", js: "AXION.enregistrer(gsap.timeline({paused:true}))", largeur: 1080, hauteur: 1920, hauteurVideo: 1920, ratio: "9:16", dureeSec: 5, controle, ...extra }, { gsap: "G", troisD: "T", polices: "P" });
  const empreinte = (s: string) => createHash("sha256").update(s).digest("hex");

  it("sans palette : le document est celui d'avant, à l'octet (empreintes relevées avant)", () => {
    expect(empreinte(document())).toBe("8a77bbf41181d545e2085c48eaff4021cc60a04d79e00e44800297a579c1e4b6");
    expect(empreinte(document({}, true))).toBe("32aa5ccb9e7c1ba0ae38ccab01d8bc989b634165a1d37ecd52de6a9e55001aa6");
  });

  it("claire : les variables portent l'ivoire et l'encre ; le cadre de contrôle se voit sur l'ivoire", () => {
    const d = document({ palette: "claire" }, true);
    const c = couleursDe("claire");
    for (const v of [`--axion-fond:${c.fond}`, `--axion-creme:${c.creme}`, `--axion-orange:${c.orange}`]) expect(d).toContain(v);
    expect(d).not.toContain("rgba(250,249,245,.55)");
  });

  it("la composition passe la palette à l'iframe, et son fond de secours suit", async () => {
    const fichier = ["..", "..", "studio-rendu/compositions/commune/motion", "CarteSurMesure"].join("/");
    const { CarteSurMesure } = (await import(/* @vite-ignore */ fichier)) as { CarteSurMesure: (p: object) => import("react").ReactElement };
    const rendre = (extra: object) => renderToStaticMarkup(createElement(CarteSurMesure, { ...miseEnPage("9:16", "plein-ecran", 5), ...VARIABLES, ...extra } as object));
    const c = couleursDe("claire");
    expect(rendre({ palette: "claire" })).toContain(`--axion-fond:${c.fond}`);
    expect(rendre({})).not.toContain(c.fond);
    expect(rendre({ js: "", palette: "claire" })).toContain(`background-color:${c.fond}`);
    expect(rendre({ js: "" })).toContain("background-color:#16120F");
  });
});

describe("le contrôle des couleurs et la mise en page", () => {
  const verdict = (couleur: string, palette?: "claire") => verifierSurMesure(avecCouleur(couleur), 5, 1920, palette ? { palette } : {}).ok;

  it("claire : les couleurs ivoire passent, le corail et l'ivoire de l'ancienne charte non ; sans palette, rien ne change", () => {
    for (const c of Object.values(couleursDe("claire"))) expect(verdict(c, "claire"), c).toBe(true);
    for (const c of ["#E8603C", "#FF7A59", "#FAF9F5"]) expect(verdict(c, "claire"), c).toBe(false);
    expect(verdict("#FAF9F5")).toBe(true);
    expect(verdict("#FAF8F3")).toBe(false);
  });

  it("allumé : la carte sur mesure part claire, dans tous les formats, sans perdre son code", () => {
    const e = entree([posee({ code: avecCouleur("#14100E"), repli: carteExemple("liste") })], sousTitresMaisonDe(commande(true)));
    for (const ratio of ["9:16", "4:5", "1:1"] as const) {
      const [r] = habillageFacecamRatio(e, ratio).cartes;
      expect(r.repli, ratio).toBe(false);
      expect(props(r), ratio).toMatchObject({ palette: "claire", html: VARIABLES.html });
    }
    expect(habillageFacecam(e).cartes[0]).toMatchObject({ repli: false });
    expect(preparerCarte({ code: avecCouleur("#14100E") }, { ...miseEnPage("9:16", "plein-ecran", 5), palette: "claire" }).repli).toBe(false);
  });

  it("allumé, code écrit pour le noir : la carte de repli prend sa place, en ivoire", () => {
    const [r] = habillageFacecam(entree([posee({ code: avecCouleur("#FAF9F5"), repli: carteExemple("liste") })], { cartesIvoire: true })).cartes;
    expect(r.repli).toBe(true);
    expect(props(r).palette).toBe("claire");
  });

  it("éteint : demande identique, clé absente", () => {
    const cartes = [posee({ code: avecCouleur("#FAF9F5"), repli: carteExemple("liste") })];
    for (const ratio of ["9:16", "4:5", "1:1"] as const) {
      const avant = habillageFacecamRatio(entree(cartes), ratio);
      expect(JSON.stringify(habillageFacecamRatio(entree(cartes, sousTitresMaisonDe(commande(false))), ratio))).toBe(JSON.stringify(avant));
      expect(JSON.stringify(avant)).not.toContain("palette");
      expect(avant.cartes[0].repli).toBe(false);
    }
  });
});

describe("la consigne du chat", () => {
  const consigne: ConsigneFacecam = { id: "k1", origine: "ecrite", texte: "Monteur, montre les étapes", etat: "comprise" };
  const pilote = (x: Partial<EntreeMonteur> = {}): EntreeMonteur => ({ titre: "Essai", mots: MOTS, dureePriseSec: 12, etat: { facecam: entreesFacecamVides(), reglages: lireReglagesMonteur({}) }, consignes: [consigne], plafondAtteint: false, ...x });
  const envoye = async (x: Partial<EntreeMonteur> = {}) => {
    const appeler = vi.fn(async (e: { variable?: string }) => (void e, { ok: false as const, arret: "indisponible", message: "" }));
    await piloterMonteur(pilote(x), { appeler, nouvelId: (p) => p });
    return appeler.mock.calls[0][0].variable!;
  };

  it("allumé : le message dit les couleurs à employer ; éteint : pas un octet de plus", async () => {
    const avant = await envoye();
    const apres = await envoye({ cartesIvoire: true });
    expect(avant).not.toContain("couleurs_cartes");
    expect(apres).toContain("<couleurs_cartes>");
    for (const c of Object.values(couleursDe("claire"))) expect(apres).toContain(c);
    expect(apres.replace(/<couleurs_cartes>[\s\S]*?<\/couleurs_cartes>\n/, "")).toBe(avant);
  });

  it("le second essai juge une carte sur les couleurs de la vidéo", async () => {
    const carte = { type: "ajouterCarte", debutMot: 2, finMot: 4, modele: null, textes: [], html: { html: VARIABLES.html, css: avecCouleur("#FAF9F5").css, timeline: JS }, disposition: "plein-ecran", description: "x", animationGardeeId: null };
    const r = { reponse: "", consignes: [], operations: [carte] as never };
    expect(erreursDesCartes(r)).toEqual([]);
    expect(erreursDesCartes(r, "claire")[0]).toContain("couleurs hors charte");
    const appeler = vi.fn(async (e: { variable?: string }) => (void e, { ok: true as const, simule: false, donnees: { reponse: "Fait.", operations: [carte], consignes: [{ consigneId: "k1", comprise: true, resume: "Carte", operations: [0] }] } }));
    await piloterMonteur(pilote({ cartesIvoire: true }), { appeler, nouvelId: (p) => p, renvoyerCartes: true });
    expect(appeler).toHaveBeenCalledTimes(2);
  });
});
