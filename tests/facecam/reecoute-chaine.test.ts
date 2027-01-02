/**
 * B-16 dans la chaîne : la vidéo finie est réécoutée, au plus un second montage, et la première vidéo n'est jamais
 * perdue. Tout est simulé ; les « écoutes » sont fabriquées, pas celles de la vraie machine.
 */
import { describe, expect, it } from "vitest";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import { creerFacecamSimule } from "@/fournisseurs/facecam";
import { brancherJeton, facecamAvecJeton } from "@/fournisseurs/jeton";
import { avancerChaine, etatChaineInitial, type DependancesChaine, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { repliReecoute } from "@/moteurs/montage-facecam/reecoute";
import { commandeEssai } from "./aide-chaine";

function commande(reecoute: boolean): CommandeFabrication {
  const c = commandeEssai();
  const s = structuredClone(STYLE_NEUTRE);
  s.coupes.reecoute = reecoute;
  return { ...c, script: { blocs: [], texteComplet: "" }, styles: { ...c.styles, styleVerrouille: s } };
}

/** Deux phrases séparées par un long blanc : un « silence » est coupé entre elles. */
const dire = (phrase: string, debut: number): (MotHorodate & { proba: number })[] => phrase.split(" ").map((mot, i) => ({ mot, debutSec: debut + i * 0.5, finSec: debut + 0.4 + i * 0.5, proba: 0.9 }));
const PRISE = [...dire("Beaucoup de patrons perdent vraiment leur temps", 1), ...dire("Nous proposons une formation complète cette semaine", 6.5)];

interface Passage {
  etat: EtatChaine;
  /** Demandes de réécoute : identifiant et source. */
  ecoutes: { id: string; source: string; parametres: Record<string, unknown> }[];
}

/** `entendre` : ce que rend la n-ième réécoute (mots montés). */
async function passer(c: CommandeFabrication, entendre: (montes: MotHorodate[], n: number) => MotHorodate[] | null, plus: Partial<DependancesChaine> = {}, depart: Partial<EtatChaine> = {}): Promise<Passage> {
  const simule = creerFacecamSimule();
  const ecoutes: Passage["ecoutes"] = [];
  let etat: EtatChaine = { ...etatChaineInitial(), ...depart };
  const montes = () => {
    let t = 0;
    return (etat.coupes?.gardes ?? []).flatMap((g) => {
      const dans = PRISE.filter((m) => m.debutSec >= g.debutSec && m.finSec <= g.finSec).map((m) => ({ ...m, debutSec: m.debutSec - g.debutSec + t, finSec: m.finSec - g.debutSec + t }));
      t += g.finSec - g.debutSec;
      return dans;
    });
  };
  const facecam = {
    ...simule,
    soumettre: (async (route, d) => {
      if (d.parametres?.reecoute) ecoutes.push({ id: d.idTravail, source: d.source, parametres: d.parametres });
      return simule.soumettre(route, d);
    }) as typeof simule.soumettre,
    suivre: (async (route: Parameters<typeof simule.suivre>[0], id: string) => {
      const r = await simule.suivre(route, id);
      if (route !== "transcrire" || r.statut !== "termine") return r;
      if (!id.includes("-reecoute")) return { ...r, resultat: { mots: PRISE, dureeSec: 20 } };
      const n = ecoutes.findIndex((e) => e.id === id);
      const mots = entendre(montes(), n);
      return mots ? { ...r, resultat: { mots } } : { statut: "echec", erreur: { code: "panne", message: "Panne.", reessayable: false } };
    }) as typeof simule.suivre,
  };
  const deps: DependancesChaine = { facecam: facecam as typeof simule, maintenant: () => 0, ...plus };
  for (let i = 0; i < 60 && !etat.fini && !etat.echec; i++) etat = JSON.parse(JSON.stringify(await avancerChaine(etat, c, { travailId: "t-1", versionId: "ver-1" }, deps))) as EtatChaine;
  return { etat, ecoutes };
}

const toutEntendu = (montes: MotHorodate[]) => montes;
/** Le dernier mot de la première phrase est mangé au raccord. */
const mange = (montes: MotHorodate[]) => montes.filter((m) => m.mot !== "temps");

describe("B-16 · réécoute dans la chaîne", () => {
  it("éteinte : aucune demande, aucun champ de plus", async () => {
    const { etat, ecoutes } = await passer(commande(false), toutEntendu);
    expect(etat.fini).toBe(true);
    expect(ecoutes).toEqual([]);
    expect(etat.reecoute).toBeUndefined();
    expect(etat.travaux.reecoute).toBeUndefined();
  });

  it("aucun mot mangé : une seule écoute, la vidéo sort", async () => {
    const { etat, ecoutes } = await passer(commande(true), toutEntendu);
    expect(etat.fini).toBe(true);
    expect(ecoutes).toHaveLength(1);
    expect(etat.reecoute).toMatchObject({ statut: "faite", tour: 0, fautes: [] });
  });

  it("mot mangé : un seul second montage, coupe rétablie, deux écoutes distinctes", async () => {
    const { etat, ecoutes } = await passer(commande(true), mange);
    expect(etat.fini).toBe(true);
    expect(ecoutes).toHaveLength(2);
    expect(new Set(ecoutes.map((e) => e.id)).size).toBe(2);
    expect(ecoutes[1].source).not.toBe(ecoutes[0].source);
    expect(etat.reecoute).toMatchObject({ statut: "faite", tour: 1 });
    expect(etat.reecoute!.premiere).toBeUndefined();
    expect(etat.tour).toBe(1);
    const retablies = (etat.monteur?.entrees?.facecam as { coupes: { retablies: string[] } }).coupes.retablies;
    expect(retablies).toHaveLength(1);
  });

  it("second montage : la ligne des reprises relues par Claude reste au bilan", async () => {
    const avisReprises = { statut: "fait" as const, ajoutes: 2, confirmes: 1 };
    const { etat } = await passer(commande(true), mange, {}, { avisReprises });
    expect(etat.tour).toBe(1);
    expect(etat.avisReprises).toEqual(avisReprises);
  });

  it("réécoute en panne : vidéo livrée, « non faite »", async () => {
    const { etat } = await passer(commande(true), () => null);
    expect(etat.fini).toBe(true);
    expect(etat.reecoute).toMatchObject({ statut: "non-faite" });
  });

  it("le repli rend la première vidéo : échec du second tour, ou plus de 60 min", () => {
    const premiere = { version: "v", travaux: {}, sauts: [], habillage: { cartes: [], base: { plans: [], segments: [], dureeSec: 0 }, sortie: { fichierCle: "un.mp4", vignetteCle: "v", alertes: [] } } } as unknown as EtatChaine;
    const second = { version: "v", travaux: {}, sauts: [], tour: 1, reecoute: { statut: "en-cours", tour: 1, fautes: [], premiere, debutTour1: new Date(0).toISOString() } } as unknown as EtatChaine;
    expect(repliReecoute(second, 1000)).toBe(second);
    for (const perdu of [repliReecoute(second, 61 * 60_000), repliReecoute({ ...second, echec: { brique: "son", message: "x", reessayable: true } }, 1000)]) {
      expect(perdu.habillage?.sortie?.fichierCle).toBe("un.mp4");
      expect(perdu.echec).toBeUndefined();
      expect(perdu.tour).toBe(1);
      expect(perdu.reecoute).toEqual({ statut: "faite", tour: 1, fautes: [] });
    }
  });

  it("au jeton de calcul, la réécoute passe devant une nouvelle vidéo (rang 0)", async () => {
    let titulaire: string | null = null;
    brancherJeton({ actif: async () => true, prendre: async (id) => (titulaire === null || titulaire === id ? ((titulaire = id), true) : false), rendre: async (id) => void (titulaire === id && (titulaire = null)), maintenant: () => 1000 });
    const partis: string[] = [];
    let fini = false;
    const f = facecamAvecJeton({
      id: "essai",
      mode: "reel",
      soumettre: async (_r: unknown, d: { idTravail: string }) => (partis.push(d.idTravail), { statut: "en_file" }),
      suivre: async () => (fini ? { statut: "termine", resultat: {} } : { statut: "en_cours", progression: 1 }),
    } as unknown as Parameters<typeof facecamAvecJeton>[0]);
    const demande = (id: string, parametres: Record<string, unknown> = {}) => ({ idTravail: id, source: "s", depots: {}, parametres });
    await f.soumettre("transcrire", demande("a"));
    await f.soumettre("transcrire", demande("nouvelle"));
    await f.soumettre("transcrire", demande("ecoute", { reecoute: true }));
    fini = true;
    await f.suivre("transcrire", "a");
    await f.suivre("transcrire", "nouvelle");
    await f.suivre("transcrire", "ecoute");
    expect(partis.slice(0, 2)).toEqual(["a", "ecoute"]);
  });
});
