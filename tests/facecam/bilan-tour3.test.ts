/**
 * Lot T4-c : lignes du bilan de la réécoute, des raccords, de la synchro livrée et de la retouche sautée ; bouton
 * « Voir ». Réglages éteints : aucune ligne de plus.
 */
import { describe, expect, it } from "vitest";
import { vueBilan } from "@/domaine/bilan-facecam";
import { ACCROCHES, type ContexteAccroche } from "@/moteurs/montage-facecam/accroches";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import { bilanDeLaChaine } from "@/moteurs/montage-facecam/controle-fin";
import type { EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { commandeEssai, passerCommande, scenarioComplet, scenarioNu } from "./aide-chaine";

const NEUVES = ["reecoute", "raccords", "synchro-livree", "retouche-sautee"];
const base = (plus: Partial<EtatChaine> = {}) => ({ version: "v", travaux: {}, sauts: [], ...plus }) as EtatChaine;
const lignes = (e: EtatChaine) => bilanDeLaChaine(e, { sousTitresDemandes: false }).lignes.filter((l) => NEUVES.includes(l.cle));

describe("bilan · lignes du tour 3", () => {
  it("rien d'écrit dans l'état : aucune ligne", () => {
    expect(lignes(base())).toEqual([]);
  });

  it("réécoute : le moment, jamais le mot", () => {
    const [l] = lignes(base({ reecoute: { statut: "faite", tour: 1, fautes: [{ type: "manquant", mot: "temps", instantSec: 42, sure: true }] } }));
    expect(l).toMatchObject({ etat: "averti", instantSec: 42, message: "1 passage à réécouter : vers 0 min 42." });
    expect(lignes(base({ reecoute: { statut: "non-faite", tour: 0, fautes: [] } }))[0].etat).toBe("non-fait");
  });

  it("raccords et synchro : jamais « juste » sans mesure", () => {
    const habillage = { cartes: [], base: { plans: [], segments: [], dureeSec: 10 }, sortie: { fichierCle: "f", vignetteCle: "v", alertes: [] } };
    const son = { id: "s", statut: "termine" as const, essais: 0, resultat: { raccords: [{ instantSec: 12, defauts: ["clic"] }] } };
    const l = lignes(base({ controleRaccords: true, habillage, travaux: { son } }));
    expect(l.map((x) => [x.cle, x.etat])).toEqual([["raccords", "averti"], ["synchro-livree", "non-fait"]]);
    expect(l[0].instantSec).toBe(12);
  });

  it("retouche sautée : dite sans durée", () => {
    const passe = { id: "p", statut: "termine" as const, essais: 0, resultat: { retoucheSautee: { raison: "trop-long", estimeSec: 900, budgetSec: 600 } } };
    expect(lignes(base({ travaux: { passe } }))[0].message).toBe("Visage non retouché : la prise est longue.");
  });

  it("l'écran reçoit le titre et l'instant", () => {
    const controleFin = { version: 1, sousTitres: {}, lignes: [{ cle: "reecoute", ratio: "9:16", etat: "averti", message: "1 passage à réécouter : vers 0 min 42.", instantSec: 42 }] };
    expect(vueBilan({ controleFin })!.lignes[0]).toMatchObject({ titre: "Réécoute", instantSec: 42 });
  });
});

describe("chaîne · mesures de la vidéo livrée", () => {
  async function passer(controleRaccords: boolean) {
    let m!: ReturnType<typeof scenarioNu>;
    const r = await passerCommande(() => {
      m = scenarioComplet();
      const s = structuredClone(STYLE_NEUTRE);
      s.coupes.controleRaccords = controleRaccords;
      m.commande = { ...m.commande, styles: { ...commandeEssai().styles, styleVerrouille: s } };
      return m;
    });
    expect(r.etat.fini).toBe(true);
    const mesures = (m.demandes as [string, string, { parametres: { etape?: string } }][]).filter((d) => d[1] === "image" && d[2].parametres.etape === "synchro-livree");
    return { etat: r.etat, mesures };
  }

  it("éteint : aucune mesure de plus", async () => {
    const { etat, mesures } = await passer(false);
    expect(mesures).toEqual([]);
    expect(etat.synchroLivree).toBeUndefined();
  });

  it("allumé : la synchro du fichier livré est demandée et la vidéo sort", async () => {
    const { etat, mesures } = await passer(true);
    expect(mesures.length).toBeGreaterThan(0);
    expect(etat.synchroLivree?.source).toBe(etat.habillage?.sortie?.fichierCle);
  });
});

describe("X-27 · deux personnes", () => {
  it("dite une fois, seulement quand l'aligneur l'a vue", async () => {
    const dire = ACCROCHES.apresCoupes.at(-1)!;
    const etat = base({ travaux: { visages: { id: "v", statut: "termine", essais: 0, resultat: { autrePersonnePct: 12 } } } });
    const x = { etat } as unknown as ContexteAccroche;
    await dire(x);
    await dire(x);
    expect(etat.constatsPrise).toHaveLength(1);
    const seul = base();
    await dire({ etat: seul } as unknown as ContexteAccroche);
    expect(seul.constatsPrise).toBeUndefined();
  });
});
