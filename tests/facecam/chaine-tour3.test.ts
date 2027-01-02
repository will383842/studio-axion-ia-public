/**
 * Branchements du tour 3 dans la chaîne (C-08a, B-17, X-07b, X-27) : réglage éteint = demandes d'avant. Tout est simulé.
 */
import { describe, expect, it } from "vitest";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import type { CommandeFabrication } from "@/domaine/types";
import { alertesControles, VERSION_CONTROLES, type DependancesChaine } from "@/moteurs/montage-facecam/chaine";
import { pairesCouleurs } from "@/moteurs/montage-facecam/garde-couleurs";
import { etatPourRetouche, partiesARefaire, repriseDeLaChaine, signatureMontage } from "@/moteurs/montage-facecam/retouche";
import { tempsParEtape } from "@/moteurs/montage-facecam/temps-calcul";
import { commandeEssai, passerCommande, scenarioNu } from "./aide-chaine";

type Demande = { idTravail: string; depots: Record<string, string>; parametres: Record<string, unknown> };
const demandes = (liste: unknown[], route: string, etape?: string) => (liste as [string, string, Demande][]).filter((d) => d[0] === "facecam" && d[1] === route && (!etape || d[2].parametres.etape === etape)).map((d) => d[2]);

async function passer(c: Partial<CommandeFabrication> = {}, deps: Partial<DependancesChaine> = {}) {
  let m!: ReturnType<typeof scenarioNu>;
  const r = await passerCommande(() => {
    m = scenarioNu();
    m.commande = { ...m.commande, ...c };
    m.deps = { ...m.deps, ...deps };
    return m;
  });
  expect(r.etat.fini).toBe(true);
  return { etat: r.etat, demandes: m.demandes };
}

const style = (regler: (s: typeof STYLE_NEUTRE) => void) => {
  const s = structuredClone(STYLE_NEUTRE);
  regler(s);
  return { styles: { ...commandeEssai().styles, styleVerrouille: s } };
};

describe("C-08a · hauteur utile", () => {
  it("éteinte ou illisible : aucune `echelle`", async () => {
    for (const deps of [{}, { hauteurUtile: async () => false }, { hauteurUtile: async () => Promise.reject(new Error("x")) }]) {
      const { demandes: d } = await passer({}, deps);
      expect(demandes(d, "image", "passe")[0].parametres).not.toHaveProperty("echelle");
    }
  });

  it("les cadres du contrôle des couleurs suivent l'échelle de la passe", () => {
    const plans = [{ debutSec: 0, finSec: 10, priseDebutSec: 0, cadre: { x: 200, y: 100, largeur: 1000, hauteur: 1800 } }];
    expect(pairesCouleurs(plans, 100, [], 10, 1, 0.5)[0].cadre).toEqual({ x: 50, y: 50, largeur: 500, hauteur: 900 });
    expect(pairesCouleurs(plans, 100, [], 10, 1)[0].cadre).toEqual({ x: 100, y: 100, largeur: 1000, hauteur: 1800 });
  });

  it("le détail des temps est recopié", () => {
    const travaux = { passe: { id: "a", statut: "termine" as const, essais: 0, resultat: { calcul: { dureeSec: 30 }, tempsSec: { lecture: 1 } } } };
    expect(tempsParEtape(travaux, 60)[0].detail).toEqual({ lecture: 1 });
  });
});

describe("B-17 · raccords", () => {
  it("éteint : demande de son d'avant ; allumé : le paramètre, et la synchro n'est plus bloquante", async () => {
    const eteint = await passer(style(() => undefined));
    expect(demandes(eteint.demandes, "son")[0].parametres).not.toHaveProperty("controleRaccords");
    expect(eteint.etat.controleRaccords).toBeUndefined();
    const allume = await passer(style((s) => (s.coupes.controleRaccords = true)));
    expect(demandes(allume.demandes, "son")[0].parametres.controleRaccords).toBe(true);
    expect(allume.etat.controleRaccords).toBe(true);
    const ctrl = { version: VERSION_CONTROLES, decalageSynchroImages: 4 };
    expect(alertesControles(ctrl, undefined, undefined, 0)[0].gravite).toBe("bloquant");
    expect(alertesControles(ctrl, undefined, undefined, 0, true)[0].gravite).toBe("attention");
  });
});

describe("X-07b · un fichier par essai", () => {
  it("premier essai : noms d'avant ; second essai : un autre fichier, même clé dépôt et résultat", async () => {
    let rate = true;
    let sc!: ReturnType<typeof scenarioNu>;
    await passerCommande(() => {
      sc = scenarioNu();
      const f = sc.deps.facecam;
      const suivre = (async (route: Parameters<typeof f.suivre>[0], id: string) =>
        route === "son" && rate ? ((rate = false), { statut: "echec", erreur: { code: "panne", message: "x", reessayable: true } }) : f.suivre(route, id)) as typeof f.suivre;
      sc.deps.facecam = { ...f, suivre };
      return sc;
    });
    const d = sc.demandes;
    const sons = demandes(d, "son");
    expect(sons).toHaveLength(2);
    expect((sons[0].parametres.cles as { son: string }).son).toMatch(/son\.flac$/);
    const second = (sons[1].parametres.cles as { son: string }).son;
    expect(second).toMatch(/son-e1\.flac$/);
    expect(sons[1].depots.son).toContain(second);
  });
});

describe("X-27 · version complète", () => {
  it("absente : signature d'avant ; apparue : l'image est refaite ; disparue : non", () => {
    const sans = signatureMontage({});
    const avec = signatureMontage({ facecamVersionComplete: true });
    expect(sans).not.toHaveProperty("complete");
    expect([...partiesARefaire(sans, avec)].sort()).toEqual(["habillage", "image"]);
    expect([...partiesARefaire(avec, sans)]).toEqual(["habillage"]);
  });
});

describe("B-16 · reprise", () => {
  it("l'écoute d'une vidéo finie n'est jamais reprise comme travail ; son verdict suit tant que le son reste", async () => {
    const { etat } = await passer();
    const avecEcoute = { ...etat, travaux: { ...etat.travaux, reecoute: { id: "r", statut: "termine" as const, essais: 0 } }, reecoute: { statut: "faite" as const, tour: 0 as const, fautes: [] } };
    const reprise = repriseDeLaChaine(avecEcoute, signatureMontage({}), 10);
    expect(reprise.travaux).not.toHaveProperty("reecoute");
    expect(etatPourRetouche(reprise, { entrees: {} }, new Set(["habillage"]), []).reecoute).toEqual(avecEcoute.reecoute);
    expect(etatPourRetouche(reprise, { entrees: {} }, new Set(["habillage", "son"]), []).reecoute).toBeUndefined();
  });
});
