/** D-12 : le logo dans la vidéo face caméra. Logo d'essai inventé, aucun vrai logo, aucun réseau. */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { commandeEssai, passerCommande, scenarioComplet } from "./aide-chaine";
import { resultatChaine } from "@/moteurs/montage-facecam/etapes-chaine";
import { compteRenduMontage } from "@/domaine/compte-rendu-montage";
import { NOMS_OUTILS } from "@/briques/sous-titres/noms-outils";
import { LOGO_DES_OUTILS } from "@/briques/sous-titres/logos-des-outils";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { empreinteTexte, instantsTexte } from "../../studio-rendu/src/composition/texte-instants";
import { parametresComposition, type EntreeComposition } from "@/briques/composition";
import { formeEmpreinte } from "@/briques/motion/logos-outils/permis";
import type { DessinLogo } from "@/briques/motion/logos-outils/types";
import { LOGOS_MARQUES } from "@/briques/motion/logos-marques/donnees";
import { logoDiscretAuTemps, sceneAuTemps, type DonneesCalque } from "@/briques/sous-titres/scene";
import { recetteFacecam, RECETTE_COMPOSITION_FACECAM } from "@/moteurs/montage-facecam/habillage";
import { figerSousTitres } from "@/domaine/facecam-style/sous-titres";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import { zoneTexte } from "@/reseaux/zone-texte";
import type { CommandeFabrication, Video } from "@/domaine/types";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

const DESSIN: DessinLogo = { vue: [0, 0, 24, 24], noeuds: [["path", { d: "M2 2L22 12L2 22Z", fill: "#1B5E9E" }]] };
const essai = vi.hoisted(() => ({ entrees: [] as unknown[], panne: false, dessins: ["notion"] as string[] }));
vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
vi.mock("@/briques/motion/logos-outils/manifeste", async (original) => {
  const vrai = await original<typeof import("@/briques/motion/logos-outils/manifeste")>();
  return { ...vrai, get MANIFESTE_LOGOS() { if (essai.panne) throw new Error("panne d'essai"); return essai.entrees; } };
});
vi.mock("@/briques/sous-titres/logos-des-outils", async (original) => {
  const vrai = await original<typeof import("@/briques/sous-titres/logos-des-outils")>();
  return { ...vrai, vraiDessin: vrai.dessinLogoOutil, dessinLogoOutil: (id: string) => (essai.dessins.includes(id) ? DESSIN : null) };
});

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { construireCommande, avecLogosFacecam } = await import("@/services/fabrication");
const { ecrireParametre } = await import("@/services/_commun");
const { tableLogosPermis } = await import("@/services/logos-outils");

const ENTREE = { id: "outil-essai", nature: "outil", outil: "notion", source: "essai", adresse: "https://exemple.invalid/logo", adresseCharte: "https://exemple.invalid/charte", dateRecuperation: "2027-01-01", versionSource: "1", licenceFichier: "essai", reglesCharte: "essai", charte: {}, preuve: "essai", empreinteSha256: createHash("sha256").update(formeEmpreinte(DESSIN)).digest("hex"), risque: "aucun", statut: "a-valider" };

beforeAll(async () => {
  await preparerMotDePasse("essai-logos-discrets");
});
beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  await auth.seConnecter("essai-logos-discrets", false);
  essai.entrees = [ENTREE];
  essai.panne = false;
  essai.dessins = ["notion"];
});

describe("D-12 · la table des logos permis", () => {
  it("éteint : rien", async () => {
    expect(await tableLogosPermis()).toEqual({});
  });

  it("allumé : l'outil accepté et relevé ; un « non » le retire ; panne ou décisions illisibles : rien de bloqué", async () => {
    await ecrireParametre("logosOutils.actif", true);
    expect(await tableLogosPermis()).toEqual({ notion: DESSIN });
    // Décisions illisibles : l'une d'elles peut être un « non », aucun logo ne sort.
    for (const illisible of ["illisible", [{ outil: "notion", decision: "non" }]]) {
      await ecrireParametre("logosOutils.decisions", illisible);
      expect(await tableLogosPermis()).toEqual({});
    }
    await ecrireParametre("logosOutils.decisions", [{ outil: "notion", empreinte: ENTREE.empreinteSha256, decision: "non", le: "2027-01-01", auteur: "proprietaire" }]);
    expect(await tableLogosPermis()).toEqual({});
    await ecrireParametre("logosOutils.decisions", []);
    essai.panne = true;
    expect(await tableLogosPermis()).toEqual({});
  });

  it("sans conditions relevées : aucun dessin", async () => {
    await ecrireParametre("logosOutils.actif", true);
    essai.entrees = [];
    expect(await tableLogosPermis()).toEqual({});
    essai.entrees = [{ ...ENTREE, nature: "client" }];
    expect(await tableLogosPermis()).toEqual({});
  });
});

describe("D-12 · figé au lancement et à chaque retouche", () => {
  const video = async () => {
    const modele = (await depots().videos.obtenir("v-04"))!;
    const v: Video = { ...modele, id: "v-d12", formatId: "facecam" };
    await depots().videos.enregistrer(v);
    return v.id;
  };

  it("éteint : la commande n'a rien de plus ; allumé : la table est figée", async () => {
    const id = await video();
    expect((await construireCommande(id)).entrees).not.toHaveProperty("facecamLogos");
    await ecrireParametre("logosOutils.actif", true);
    expect((await construireCommande(id)).entrees).toMatchObject({ facecamLogos: { table: { notion: DESSIN } } });
  });

  it("les logos n'écrasent pas les réglages figés au lancement", async () => {
    const id = await video();
    const v = (await depots().videos.obtenir(id))!;
    await depots().videos.enregistrer({ ...v, entrees: { ...v.entrees, fournisseurIllustration: "ancien", facecamLogos: { table: { notion: DESSIN } } } });
    await ecrireParametre("fournisseur.illustration", "nouveau");
    const entrees = (await construireCommande(id)).entrees!;
    expect(entrees.fournisseurIllustration).toBe("nouveau");
    expect(entrees).not.toHaveProperty("facecamLogos");
  });

  it("un logo retiré ne revient pas ; le choix « aucun » est gardé", async () => {
    const avant = { autre: 1, facecamLogos: { table: { notion: DESSIN } } };
    expect(await avecLogosFacecam(avant)).toEqual({ autre: 1 });
    const rien = { autre: 1 };
    expect(await avecLogosFacecam(rien)).toBe(rien);
    await ecrireParametre("logosOutils.actif", true);
    expect(await avecLogosFacecam({ facecamLogos: { choix: "aucun", table: { notion: DESSIN } } })).toEqual({ facecamLogos: { choix: "aucun" } });
  });
});

const mots = "avec Notion on range toutes les idées chaque matin".split(" ").map((mot, i) => ({ mot, debutSec: +(3 + i * 0.5).toFixed(3), finSec: +(3 + i * 0.5 + 0.45).toFixed(3) }));
/** Quatre mots au plus par groupe, comme les sous-titres maison. */
const groupes = [0, 3, 6].map((k, i) => ({ id: `s${i}`, debutSec: mots[k]!.debutSec, finSec: mots[k + 2]!.finSec, mots: mots.slice(k, k + 3) }));
const maison = figerSousTitres(STYLE_NEUTRE, true);
const commande = (entrees: Record<string, unknown>) =>
  ({ videoId: "v-logo", formatId: "facecam", moteurId: "montage-facecam", ratios: ["9:16"], briques: { "sous-titres": true }, styles: { styleVerrouille: maison, lut: null }, entrees, plans: [], script: { blocs: [], texteComplet: "" }, sousTitres: { base: "simple", intensite: "equilibre" }, prononciations: [], distribution: [], reglages: {}, versionFormat: 1, mentionIA: { incrustee: false } }) as unknown as CommandeFabrication;
const entreeComposition = (plus: Partial<EntreeComposition> = {}, ratio: EntreeComposition["ratio"] = "9:16"): EntreeComposition =>
  ({ ratio, plans: [], segments: groupes, dureeSec: 12, audioCle: "son.flac", positionSousTitresPct: 55, ...plus }) as unknown as EntreeComposition;
const composer = (entrees: Record<string, unknown>, plus: Partial<EntreeComposition> = {}, ratio: EntreeComposition["ratio"] = "9:16") => {
  const c = commande(entrees);
  return parametresComposition(c, entreeComposition(plus, ratio), recetteFacecam(c));
};
const AVEC = { facecamLogos: { table: { notion: DESSIN } } };
const calque = (plus: Partial<EntreeComposition> = {}, ratio: EntreeComposition["ratio"] = "9:16") => composer(AVEC, plus, ratio).texte.sousTitres as DonneesCalque;

describe("D-12 · dans la composition", () => {
  it("sans table : demande identique ; recette sans sous-titres maison : identique même avec une table", () => {
    const c = commande({});
    expect(composer({ facecamLogos: {} })).toEqual(parametresComposition(c, entreeComposition(), recetteFacecam(c)));
    expect(calque()).toHaveProperty("logosDiscrets");
    expect(parametresComposition(commande(AVEC), entreeComposition(), RECETTE_COMPOSITION_FACECAM).texte.sousTitres).not.toHaveProperty("logosDiscrets");
  });

  it("une carte plein écran : pas de logo à ce moment-là", () => {
    expect(calque({ cartesPleinEcran: [{ debutSec: 3, finSec: 6, carteCle: "c.mp4" }] })).not.toHaveProperty("logosDiscrets");
  });

  it("mêmes instants dans chaque format ; sous la ligne, dans la zone du texte, sinon absent", () => {
    const ratios = ["9:16", "4:5", "1:1", "16:9"] as const;
    for (const ratio of ratios) {
      const d = calque({}, ratio);
      expect(d.logosDiscrets!.poses).toEqual([{ outil: "notion", debutSec: 3.5, finSec: 5.5 }]);
      const r = logoDiscretAuTemps(d, 4.5);
      if (!r) continue;
      const bas = r.geometrie.pastille.y + r.geometrie.pastille.h;
      expect(bas).toBeLessThanOrEqual(((100 - zoneTexte(ratio).bas) / 100) * d.hauteur + 0.5);
      expect(r.geometrie.pastille.y).toBeGreaterThan(sceneAuTemps(d, 3.5)!.yPx);
      expect(r.geometrie.fond).toBe("ivoire");
      expect(r.geometrie.logo!.dessin).toEqual(DESSIN);
    }
    expect(logoDiscretAuTemps(calque(), 4.5)).not.toBeNull();
    const basse = { ...calque(), logosDiscrets: { ...calque().logosDiscrets!, basMaxPx: 100 } };
    expect(logoDiscretAuTemps(basse, 4.5)).toBeNull();
  });

  it("il ne reste pas figé : quatre états à l'entrée au moins, un à la sortie", () => {
    const p = composer(AVEC).texte;
    const sans = composer({}).texte;
    const etats = (x: typeof p, de: number, a: number) => new Set(Array.from({ length: Math.round((a - de) * 30) }, (_, i) => empreinteTexte(x, de + i / 30))).size;
    const instants = (x: typeof p) => instantsTexte({ ...x, images: 360, fps: 30 }).instants;
    expect(instants(p).filter((t) => t >= 3.5 && t < 3.8).length).toBeGreaterThanOrEqual(4);
    expect(instants(p).filter((t) => t >= 5.5 && t < 5.66).length).toBeGreaterThanOrEqual(1);
    expect(etats(p, 3.5, 3.8)).toBeGreaterThan(etats(sans, 3.5, 3.8));
  });
});

describe("D-12 · les couleurs restent celles du recueil", () => {
  it("les onze : couleur rendue = couleur du recueil", async () => {
    const m = (await import("@/briques/sous-titres/logos-des-outils")) as unknown as { LOGO_DES_OUTILS: Record<string, string>; vraiDessin: (id: string) => DessinLogo | null };
    expect(Object.keys(m.LOGO_DES_OUTILS)).toHaveLength(11);
    for (const [id, cle] of Object.entries(m.LOGO_DES_OUTILS)) expect(m.vraiDessin(id)!.noeuds[0]![1].fill).toBe(LOGOS_MARQUES[cle]!.couleur);
  });

  it("aucun fichier de la face caméra n'importe les logos animés (qui savent teinter)", () => {
    const fichiers = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? fichiers(join(d, e.name)) : [join(d, e.name)]));
    const face = [...fichiers("src/moteurs/montage-facecam"), "studio-rendu/compositions/sous-titres/CalqueSousTitres.tsx", "studio-rendu/compositions/sous-titres/PastilleLogo.tsx"];
    for (const f of face) expect(readFileSync(f, "utf8"), f).not.toMatch(/import[^;]*LogosAnimes/);
  });
});

describe("D-12 · étape 6 : la ligne « logos » du compte rendu", () => {
  const TEXTE = "Bonjour à tous, voici la méthode. Notion range toutes les idées chaque matin. Ensuite Canva prépare les images de la semaine sans effort.";
  const jouer = async (entrees: Record<string, unknown>) => {
    const m = scenarioComplet();
    const c = { ...commandeEssai({ ...entrees }), script: { blocs: [], texteComplet: TEXTE }, styles: { styleVerrouille: maison, lut: null } } as unknown as CommandeFabrication;
    const { etat } = await passerCommande(() => ({ ...m, commande: c, deps: { ...m.deps, habillage: { ...m.deps.habillage!, recette: recetteFacecam(c) } } }));
    const projet = resultatChaine(c, etat, false).projetMontage as Record<string, unknown>;
    return { etat, projet, cr: compteRenduMontage({ entrees: c.entrees ?? {}, projet, effetsRates: [], phraseCout: null }) };
  };

  it("les logos posés sont dits ; un outil cité dont le logo attend une réponse est dit « à valider »", async () => {
    const { cr } = await jouer({ facecamLogos: { table: { notion: DESSIN }, aValider: ["canva", "gmail"] } });
    expect(cr.ajoute.find((a) => a.sorte === "logo")).toMatchObject({ libelle: "1 logo montré : Notion." });
    expect(cr.ajoute.find((a) => a.sorte === "logo")!.instantsSec).toHaveLength(1);
    expect(cr.pasPuFaire.filter((p) => p.quoi.startsWith("Logo"))).toEqual([{ quoi: "Logo de Canva", pourquoi: "À valider." }]);
  });

  it("sans réglage : rien de plus dans l'état ni dans le compte rendu", async () => {
    const { etat, projet, cr } = await jouer({});
    expect(etat.habillage).not.toHaveProperty("logos");
    expect(projet).not.toHaveProperty("logos");
    expect(cr.ajoute.some((a) => a.sorte === "logo")).toBe(false);
  });

  it("allumé, un logo qui attend sa réponse est figé à part ; éteint, rien", async () => {
    const nouveau = NOMS_OUTILS.find((o) => !(o.id in LOGO_DES_OUTILS))!.id;
    essai.dessins = ["notion", nouveau];
    essai.entrees = [ENTREE, { ...ENTREE, id: "outil-essai-2", outil: nouveau }];
    expect(await avecLogosFacecam({ autre: 1 })).toEqual({ autre: 1 });
    await ecrireParametre("logosOutils.actif", true);
    expect(await avecLogosFacecam({ autre: 1 })).toEqual({ autre: 1, facecamLogos: { table: { notion: DESSIN }, aValider: [nouveau] } });
    expect(await avecLogosFacecam({ facecamLogos: { choix: "aucun" } })).toEqual({ facecamLogos: { choix: "aucun" } });
  });
});
