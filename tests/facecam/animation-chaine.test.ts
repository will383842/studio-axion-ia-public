/**
 * A-10a · les animations dans la chaîne : tout est simulé. Sans la marque, rien ne change ; avec elle, un seul appel à
 * Claude, un rendu sur la piste montée, et une vidéo livrée même quand l'animation rate.
 */
import { describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation } from "../helpers/next-mocks";
import { creerServiceRenduSimule } from "@/fournisseurs/simulation/rendu";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import type { DemandeRendu } from "@/fournisseurs/types";
import { ErreurRendu } from "@/fournisseurs/rendu/client";
import type { OutilsMontage } from "@/briques/composition/montage";
import { avancerChaine, etatChaineInitial, type DependancesChaine, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { bilanDeLaChaine } from "@/moteurs/montage-facecam/controle-fin";
import { RECETTE_COMPOSITION_FACECAM } from "@/moteurs/montage-facecam/habillage";
import { etatPourRetouche, repriseDeLaChaine, signatureMontage } from "@/moteurs/montage-facecam/retouche";
import { scenarioNu, TOURS_MAX } from "./aide-chaine";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);

export type Options = { marque?: boolean; niveau?: "aucun" | "sobre" | "equilibre" | "dynamique"; cadence?: 25 | 30; panne?: boolean; plafond?: boolean; entrees?: Record<string, unknown>; formats?: string[] };

export function scenarioAnime(o: Options = {}) {
  const m = scenarioNu();
  const rendus: DemandeRendu[] = [];
  const compteur = { claude: 0 };
  const horloge = { ms: 0 };
  let tic = 0;
  const service = creerServiceRenduSimule(() => (tic += 60_000));
  const habillage: OutilsMontage = {
    rendu: () => ({
      soumettre: async (d: DemandeRendu) => {
        if (o.panne && d.operation === "facecam-animation") throw new ErreurRendu({ code: "indisponible", reessayable: true, message: "muet" });
        rendus.push(d);
        return service.soumettre(d);
      },
      etat: (id) => service.etat(id),
    }),
    recette: RECETTE_COMPOSITION_FACECAM,
    signer: async (lectures, depots) => ({ lectures: Object.fromEntries(Object.entries(lectures).map(([n, c]) => [n, `https://r2.exemple/lire/${c}`])), depots: Object.fromEntries(depots.map((d) => [d.cle, `https://r2.exemple/deposer/${d.cle}`])) }),
    cle: (c, nom) => `facecam/${c.videoId}/${nom}`,
  };
  const style = structuredClone(STYLE_NEUTRE);
  style.numero = 1;
  style.sortie.cadence = o.cadence ?? 30;
  style.animation.niveauParDefaut = o.niveau ?? "dynamique";
  m.commande = {
    ...m.commande,
    ...(o.plafond ? { plafondClaudeAtteint: true } : {}),
    styles: { ...m.commande.styles, styleVerrouille: style },
    entrees: { ...(o.marque === false ? {} : { facecamAnimation: { etape: 1 } }), ...(o.formats ? { facecamFormats: { version: 1, ratios: o.formats } } : {}), ...o.entrees },
  };
  const deps: DependancesChaine = {
    ...m.deps,
    habillage,
    maintenant: () => horloge.ms,
    animation: { appeler: async () => (compteur.claude++, { ok: false as const, message: "indisponible" }) },
  };
  return { ...m, deps, rendus, compteur, horloge };
}

export async function jusquAuBout(s: ReturnType<typeof scenarioAnime>, depart: EtatChaine = etatChaineInitial()) {
  let etat = depart;
  for (let i = 0; i < TOURS_MAX * 2 && !etat.fini && !etat.echec; i++) {
    etat = JSON.parse(JSON.stringify(await avancerChaine(etat, s.commande, s.ctx, s.deps))) as EtatChaine;
    s.horloge.ms += 120_000;
  }
  return etat;
}

const animations = (rendus: DemandeRendu[]) => rendus.filter((r) => r.operation === "facecam-animation");
const composition = (rendus: DemandeRendu[]) => rendus.filter((r) => r.operation === "composition" && JSON.stringify(r).includes("sousTitres")).at(-1)!;

describe("A-10a · la marque", () => {
  it("absente : aucune animation, aucune demande, aucun champ d'état", async () => {
    const s = scenarioAnime({ marque: false });
    const etat = await jusquAuBout(s);
    expect(etat.fini).toBe(true);
    expect(etat.animation).toBeUndefined();
    expect(animations(s.rendus)).toHaveLength(0);
    expect(s.compteur.claude).toBe(0);
  });
});

describe("A-10a · allumé", () => {
  it("un bloc, un seul appel à Claude, un rendu sur la piste montée, la composition prend le fichier animé", async () => {
    const s = scenarioAnime();
    const etat = await jusquAuBout(s);
    expect(etat.fini).toBe(true);
    expect(etat.animation?.statut).toBe("fait");
    expect(etat.animation!.bloc!.plaquettes.length).toBeGreaterThan(0);
    const appels = s.compteur.claude;
    expect(appels).toBeGreaterThan(0);
    const [rendu] = animations(s.rendus);
    expect(animations(s.rendus)).toHaveLength(1);
    const piste = (etat.travaux.cadrage!.resultat as { fichierCle: string }).fichierCle;
    expect(rendu.entrees.piste).toContain(piste);
    expect(rendu.parametres).toMatchObject({ largeur: 1080, hauteur: 1920, cadence: 30 });
    const texte = JSON.stringify(composition(s.rendus));
    expect(texte).toContain("animation.mp4");
    // Le son reste celui de la piste montée.
    expect(texte).toContain(piste);
    expect(bilanDeLaChaine(etat, { sousTitresDemandes: true }).lignes.find((l) => l.cle === "animation")?.message).toMatch(/animations? posées?\./);
  });

  it("le plan est écrit dans l'état avant le rendu : un redémarrage ne repaie pas", async () => {
    const s = scenarioAnime();
    let etat = etatChaineInitial();
    for (let i = 0; i < TOURS_MAX && !etat.animation?.bloc; i++) etat = await avancerChaine(etat, s.commande, s.ctx, s.deps);
    expect(animations(s.rendus)).toHaveLength(0);
    const appels = s.compteur.claude;
    await jusquAuBout(s, JSON.parse(JSON.stringify(etat)) as EtatChaine);
    expect(s.compteur.claude).toBe(appels);
  });

  it("crédit épuisé : aucun appel, vidéo animée par les règles, phrase du crédit", async () => {
    const s = scenarioAnime({ plafond: true });
    const etat = await jusquAuBout(s);
    expect(s.compteur.claude).toBe(0);
    expect(etat.animation?.statut).toBe("fait");
    expect(etat.animation?.cause).toBe("credit-epuise");
  });

  it("service muet : trois attentes, puis la vidéo sort sans animation, avec la phrase", async () => {
    const s = scenarioAnime({ panne: true });
    const etat = await jusquAuBout(s);
    expect(etat.fini).toBe(true);
    expect(etat.animation?.statut).toBe("sans");
    expect(etat.animation?.essais["service-en-panne"]).toBe(4);
    expect(etat.sauts.find((x) => x.brique === "Les animations")?.message).toContain("sans animation");
    expect(JSON.stringify(composition(s.rendus))).not.toContain("animation.mp4");
  });

  it.each([
    ["25 images par seconde", { cadence: 25 as const }, "cadence"],
    ["niveau « Aucune »", { niveau: "aucun" as const }, undefined],
  ])("%s : aucun appel, aucun rendu d'animation", async (_n, o, cause) => {
    const s = scenarioAnime(o);
    const etat = await jusquAuBout(s);
    expect(etat.fini).toBe(true);
    expect(etat.animation?.statut).toBe("sans");
    expect(etat.animation?.cause).toBe(cause);
    expect(s.compteur.claude).toBe(0);
    expect(animations(s.rendus)).toHaveLength(0);
  });

  it("carte du monteur à 12 s : aucune plaquette à moins de 1 s", async () => {
    const s = scenarioAnime();
    s.deps.monteur = async () => ({ cartes: [{ id: "c", debutSec: 12, finSec: 14, disposition: "plein-ecran", modele: "chiffre", textes: ["30 %"], description: "un chiffre" }] });
    const etat = await jusquAuBout(s);
    for (const p of etat.animation?.posees ?? []) expect(p.fin <= 11 || p.debut >= 15).toBe(true);
  });

  it("retouche : le bloc et le rendu sont repris, zéro appel", async () => {
    const s = scenarioAnime();
    const etat = await jusquAuBout(s);
    const reprise = repriseDeLaChaine(etat, signatureMontage(s.commande.entrees), 20);
    const appels = s.compteur.claude;
    const rendus = animations(s.rendus).length;
    const depart = etatPourRetouche(reprise, s.commande, new Set(["habillage"]), []);
    // En simulation la transcription n'est pas relue sur le stockage : ses mots sont rendus à la retouche.
    depart.travaux.transcrire = etat.travaux.transcrire;
    const retouche = await jusquAuBout(s, depart);
    expect(retouche.animation?.cause).toBeUndefined();
    expect(retouche.animation?.statut).toBe("fait");
    expect(s.compteur.claude).toBe(appels);
    expect(animations(s.rendus)).toHaveLength(rendus);
  });

  it("commande sans marque : l'état d'une retouche n'a aucune animation", async () => {
    const s = scenarioAnime();
    const etat = await jusquAuBout(s);
    const reprise = repriseDeLaChaine(etat, signatureMontage({}), 20);
    expect(etatPourRetouche(reprise, { entrees: {} }, new Set(["habillage"]), []).animation).toBeUndefined();
  });
});

describe("A-10a · la marque figée au lancement", () => {
  it("seulement si les DEUX réglages sont allumés", { timeout: 60_000 }, async () => {
    const { depots } = await import("@/donnees/memoire");
    const { construireCommande } = await import("@/services/fabrication");
    const { ecrireParametre } = await import("@/services/_commun");
    const v = { ...(await depots().videos.obtenir("v-04"))!, id: "v-a10a", formatId: "facecam" as const };
    await depots().videos.enregistrer(v);
    const entrees = async () => (await construireCommande(v.id)).entrees;
    expect(await entrees()).not.toHaveProperty("facecamAnimation");
    for (const [etape, piste] of [[true, false], [false, true]]) {
      await ecrireParametre("facecam.animation.etape", etape);
      await ecrireParametre("facecam.renduSurPiste", piste);
      expect(await entrees()).not.toHaveProperty("facecamAnimation");
    }
    await ecrireParametre("facecam.animation.etape", true);
    expect(await entrees()).toMatchObject({ facecamAnimation: { etape: 1 } });
    await ecrireParametre("facecam.animation.etape", false);
    await ecrireParametre("facecam.renduSurPiste", false);
  });
});

/** A-12 · neuf prises (ce que la passe et le cadrage disent d'elles), aux quatre niveaux : 36 vidéos livrées. */
const PRISES: [nom: string, source: Record<string, unknown> | undefined, piste: { largeur: number; hauteur: number } | undefined, refus: string | undefined][] = [
  ["sdr", { conversion: "", dolbyVision: 0, rotation: 0 }, undefined, undefined],
  ["hlg", { conversion: "hlg", dolbyVision: 0, rotation: 0 }, undefined, undefined],
  ["pq", { conversion: "pq", dolbyVision: 0, rotation: 0 }, undefined, undefined],
  ["bt2020", { conversion: "bt2020", dolbyVision: 0, rotation: 0 }, undefined, undefined],
  ["dolby-vision-8", { conversion: "hlg", dolbyVision: 8, rotation: 0 }, undefined, undefined],
  ["dolby-vision-5", { conversion: "", dolbyVision: 5, rotation: 0 }, undefined, "couleurs-inconnues"],
  ["tournee", { conversion: "hlg", dolbyVision: 0, rotation: 90 }, { largeur: 1080, hauteur: 1920 }, undefined],
  ["ancien-aligneur", undefined, undefined, undefined],
  ["couchee", { conversion: "", dolbyVision: 0, rotation: 0 }, { largeur: 1920, hauteur: 1080 }, "sens"],
];

describe("A-12 · la garde de la piste", () => {
  const cas = PRISES.flatMap((p) => (["aucun", "sobre", "equilibre", "dynamique"] as const).map((niveau) => [p[0], niveau, p] as const));
  it.each(cas)("%s, niveau %s : livrée ; non animable = aucun appel, aucun rendu", async (_n, niveau, [, source, piste, refus]) => {
    const s = scenarioAnime({ niveau });
    const facecam = s.deps.facecam;
    s.deps.facecam = {
      ...facecam,
      suivre: (async (route, id) => {
        const r = await facecam.suivre(route, id);
        if (r.statut !== "termine") return r;
        const ajout = id.includes("-passe") ? (source ? { source } : {}) : id.includes("-cadrage") ? (piste ?? {}) : {};
        return { ...r, resultat: { ...r.resultat, ...ajout } };
      }) as typeof facecam.suivre,
    };
    const etat = await jusquAuBout(s);
    expect(etat.echec).toBeUndefined();
    expect(etat.fini).toBe(true);
    if (niveau === "aucun") return expect(animations(s.rendus)).toHaveLength(0);
    if (refus) {
      expect(etat.animation?.cause).toBe(refus);
      expect(s.compteur.claude).toBe(0);
      expect(animations(s.rendus)).toHaveLength(0);
    } else expect(etat.animation?.statut).toBe("fait");
  });
});

describe("D-06 · la première réponse est rangée avant le second appel", () => {
  const bon = { modele: "EtiquetteTete", mot: 25, motFin: 28, mots: ["formation"], idee: "outil", raison: "Le sujet se retient écrit." };

  it("fautes au premier appel : un seul appel dans le tour ; après un redémarrage, un seul de plus", async () => {
    const s = scenarioAnime();
    const messages: string[] = [];
    s.deps.animation = { appeler: async (r) => (messages.push(r.message), { ok: true as const, donnees: { choix: [{ ...bon, raison: messages.length === 1 ? "" : bon.raison }] } }) };
    let etat = etatChaineInitial();
    for (let i = 0; i < TOURS_MAX && !messages.length; i++) etat = await avancerChaine(etat, s.commande, s.ctx, s.deps);
    expect(messages).toHaveLength(1);
    expect(etat.animation?.premiere).toMatchObject({ ok: true });
    expect(etat.animation?.bloc).toBeUndefined();

    // Redémarrage : seul l'état écrit est relu.
    const fin = await jusquAuBout(s, JSON.parse(JSON.stringify(etat)) as EtatChaine);
    expect(messages).toHaveLength(2);
    expect(messages[1]).toContain("C2");
    expect(fin.animation?.premiere).toBeUndefined();
    expect(fin.animation?.bloc?.plaquettes).toMatchObject([{ modele: "EtiquetteTete" }]);
  });

  it("le journal dit la vidéo, le niveau, les appels et les codes, jamais un mot ni une raison", async () => {
    const s = scenarioAnime();
    const lignes: string[] = [];
    const journal = vi.spyOn(console, "info").mockImplementation((l: unknown) => void lignes.push(String(l)));
    s.deps.animation = { appeler: async () => ({ ok: true as const, donnees: { choix: [bon] } }) };
    await jusquAuBout(s);
    journal.mockRestore();
    const ligne = lignes.find((l) => l.includes("choix des animations"))!;
    expect(ligne).toMatch(/niveau dynamique, 1 appel\(s\), 1 posée\(s\), 0 en réserve, 0 retirée\(s\), fautes aucune, \d+ ms/);
    expect(ligne).toContain(s.commande.videoId);
    expect(ligne).not.toMatch(/formation|retient/);
  });
});

describe("D-10 · au niveau « Aucune », le bilan dit que les captures ne sont pas montrées", () => {
  const capture = (id: string) => ({ id, fichierId: "f", nom: "Tableau", phrase: "grands groupes", largeur: 800, hauteur: 600, rienACacher: true, zonesCachees: 0, valideLe: "2027-01-01", cle: "facecam/essai/c.png" });
  const ligneDe = async (marque: Record<string, unknown>, captures: ReturnType<typeof capture>[]) => {
    const s = scenarioAnime({ niveau: "aucun", entrees: { facecamAnimation: { etape: 1, ...marque } } });
    s.deps.animation = { ...s.deps.animation!, captures: async () => captures };
    const etat = await jusquAuBout(s);
    expect(s.compteur.claude).toBe(0);
    expect(animations(s.rendus)).toHaveLength(0);
    return bilanDeLaChaine(etat, { sousTitresDemandes: true }).lignes.find((l) => l.cle === "animation")?.message;
  };

  it("une ligne, au singulier et au pluriel", async () => {
    expect(await ligneDe({ captures: 1 }, [capture("c1")])).toBe("1 capture non montrée : les animations sont réglées sur « Aucune ».");
    expect(await ligneDe({ captures: 1 }, [capture("c1"), capture("c2")])).toBe("2 captures non montrées : les animations sont réglées sur « Aucune ».");
  });

  it("sans la marque des captures, ou sans capture : aucune ligne, comme avant", async () => {
    expect(await ligneDe({}, [capture("c1")])).toBeUndefined();
    expect(await ligneDe({ captures: 1 }, [])).toBeUndefined();
  });
});
