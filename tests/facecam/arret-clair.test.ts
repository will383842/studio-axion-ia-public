/** Fiche B-06 : une mise en texte ratée n'est plus livrée comme finie. Chaîne simulée, aucun réseau. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EtatTravailFacecam } from "@/fournisseurs/facecam/client";
import { creerFacecamSimule } from "@/fournisseurs/facecam";
import { resumeCoupes } from "@/briques/coupes";
import type { MotHorodate } from "@/domaine/types";
import { BRIQUE_SANS_SOUS_TITRES, gardesSiTropCourt, motifArret, PHRASE_SOUS_TITRES_MANQUANTS, PHRASES_ARRET } from "@/moteurs/montage-facecam/arret-clair";
import { avancerChaine, etatChaineInitial, type DependancesChaine, type EtatChaine, type SuiviTravail } from "@/moteurs/montage-facecam/chaine";
import { entreesFinales, resultatChaine } from "@/moteurs/montage-facecam/etapes-chaine";
import { etatPourRetouche, repriseDeLaChaine, signatureMontage } from "@/moteurs/montage-facecam/retouche";
import { commandeEssai, scenarioComplet, TOURS_MAX, type Montage } from "./aide-chaine";

const dire = (texte: string, pas = 0.4): MotHorodate[] => texte.split(" ").filter(Boolean).map((mot, i) => ({ mot, debutSec: +(i * pas).toFixed(3), finSec: +(i * pas + pas * 0.85).toFixed(3) }));

const echec = (message: string, code = "refuse", reessayable = false) => ({ statut: "echec", erreur: { code, message, reessayable } }) as EtatTravailFacecam;
const reussie = (resultat: Record<string, unknown>): EtatTravailFacecam => ({ statut: "termine", resultat: resultat as never });

/** Montage où seule la réponse de « transcrire » est choisie. */
function montage(reponse: EtatTravailFacecam | undefined, deps: Partial<DependancesChaine> = {}): Montage {
  const vrai = creerFacecamSimule();
  const demandes: unknown[] = [];
  const facecam = {
    ...vrai,
    soumettre: ((route, d) => (demandes.push(route), vrai.soumettre(route, d))) as typeof vrai.soumettre,
    suivre: (async (route, id) => (route === "transcrire" && reponse ? reponse : vrai.suivre(route, id))) as typeof vrai.suivre,
  };
  return { commande: commandeEssai(), ctx: { travailId: "t-1", versionId: "ver-1" }, deps: { facecam, maintenant: () => 0, arretClair: async () => true, ...deps }, demandes };
}

async function jusquAuBout(m: Montage, depart: EtatChaine = etatChaineInitial()): Promise<{ etat: EtatChaine; tours: number }> {
  let etat = depart;
  let tours = 0;
  for (; tours < TOURS_MAX && !etat.fini && !etat.echec; tours++) etat = JSON.parse(JSON.stringify(await avancerChaine(etat, m.commande, m.ctx, m.deps))) as EtatChaine;
  return { etat, tours };
}

const trente = (texte: string) => reussie({ dureeSec: 30, mots: dire(texte) });

describe("B-06 · les trois arrêts", () => {
  it.each([
    ["aucune-voix", echec("La prise n'a pas de son.")],
    ["illisible", echec("Fichier introuvable.", "fichier-inaccessible")],
    ["mise-en-texte", echec("Modèle en panne.", "indisponible")],
  ] as const)("échec définitif, motif %s : la vidéo n'est pas livrée et les travaux restent", async (motif, reponse) => {
    const { etat } = await jusquAuBout(montage(reponse));
    expect(etat.fini).toBeUndefined();
    expect(etat.echec).toEqual({ brique: "transcrire", message: PHRASES_ARRET[motif], motif, reessayable: true });
    expect(etat.travaux.transcrire?.statut).toBe("echec");
    expect(etat.coupes).toBeUndefined();
  });

  it("le message attendu est bien celui de l'aligneur", () => {
    expect(readFileSync("studio-aligneur/aligneur/transcrire.py", "utf8")).toContain("La prise n'a pas de son.");
  });

  it("prise de plus de 10 s, moins de 3 mots hors hésitations : « Aucune voix entendue »", async () => {
    for (const texte of ["euh euh euh", "euh bonjour tout", ""]) {
      const { etat } = await jusquAuBout(montage(trente(texte)));
      expect(etat.echec?.motif, texte).toBe("aucune-voix");
    }
  });

  it("3 mots, ou une prise de 10 s ou moins : aucun arrêt", async () => {
    for (const r of [trente("bonjour à tous"), reussie({ dureeSec: 10, mots: [] })]) {
      const { etat } = await jusquAuBout(montage(r));
      expect(etat.echec).toBeUndefined();
      expect(etat.fini).toBe(true);
    }
  });

  it("un échec encore réessayable ne déclenche rien", () => {
    const t: SuiviTravail = { id: "x", statut: "echec", essais: 1, erreur: { code: "indisponible", message: "panne", reessayable: true } };
    expect(motifArret({ transcription: t, mots: [], dureeSec: 30 })).toBeNull();
  });

  it("mots illisibles : on attend, jamais « Aucune voix », puis « mise en texte » après 6 tours", async () => {
    const m = montage(reussie({ dureeSec: 30, transcriptionCle: "t.json.gz" }), { lireJsonGz: async () => null });
    let etat = etatChaineInitial();
    for (let i = 0; i < 6; i++) {
      etat = await avancerChaine(etat, m.commande, m.ctx, m.deps);
      expect(etat.echec).toBeUndefined();
      expect(etat.coupes).toBeUndefined();
    }
    const { etat: fin } = await jusquAuBout(m, etat);
    expect(fin.echec?.motif).toBe("mise-en-texte");
  });

  it("une panne d'une autre étape ne s'arrête pas : la vidéo sort", async () => {
    const m = montage(undefined);
    m.deps.facecam = creerFacecamSimule({ routesEnPanne: ["visages"] });
    const { etat } = await jusquAuBout(m);
    expect(etat.fini).toBe(true);
    expect(etat.echec).toBeUndefined();
  });
});

describe("B-06 · refus réessayable jusqu'au dernier essai", () => {
  it("la prise brute n'est pas livrée : arrêt « mise en texte »", async () => {
    const m = montage(undefined);
    const vrai = m.deps.facecam;
    m.deps.facecam = { ...vrai, soumettre: (async (route, d) => (route === "transcrire" ? echec("Aligneur occupé.", "indisponible", true) : vrai.soumettre(route, d))) as typeof vrai.soumettre };
    const { etat } = await jusquAuBout(m);
    expect(etat.fini).toBeUndefined();
    expect(etat.echec?.motif).toBe("mise-en-texte");
  });
});

describe("B-06 · les coupes du monteur font foi", () => {
  const phrase = Array.from({ length: 74 }, (_, i) => `mot${i}`).join(" ");
  const demandees = { facecamMonteur: { coupesDemandees: [{ id: "cpd-1", debutSec: 2, finSec: 29 }] } };
  const sons = (m: Montage) => {
    const gardes: unknown[] = [];
    const vrai = m.deps.facecam;
    m.deps.facecam = { ...vrai, soumettre: ((route, d) => (route === "son" && gardes.push(d.parametres!.gardes), vrai.soumettre(route, d))) as typeof vrai.soumettre };
    return gardes;
  };

  it("monteur qui coupe presque tout : les coupes restent celles du son", async () => {
    const m = montage(trente(phrase), { monteur: async () => ({ cartes: [], entrees: demandees }) });
    const gardes = sons(m);
    const { etat } = await jusquAuBout(m);
    expect(etat.coupes!.dureeSortieSec).toBeLessThan(5);
    expect(etat.coupes!.gardes).toEqual(gardes.at(-1));
    expect(etat.sauts.map((s) => s.brique)).not.toContain("Les coupes");
  });

  it("retouche : la coupe faite à la main n'est pas annulée", async () => {
    const m = montage(trente(phrase));
    const { etat } = await jusquAuBout(m);
    const entrees = { ...entreesFinales(m.commande, etat), ...demandees };
    const reprise = repriseDeLaChaine(etat, signatureMontage(entreesFinales(m.commande, etat)), 30);
    const retouche = etatPourRetouche(reprise, { ...m.commande, entrees }, new Set(["assemblage"] as const), []);
    const gardes = sons(m);
    const { etat: fin } = await jusquAuBout({ ...m, commande: { ...m.commande, entrees } }, retouche);
    expect(fin.coupes!.dureeSortieSec).toBeLessThan(5);
    expect(fin.coupes!.gardes).toEqual(gardes.at(-1) ?? retouche.coupes!.gardes);
  });
});

describe("B-06 · livrer sans montage", () => {
  it("la vidéo entière sort, la mise en texte n'est pas relancée", async () => {
    const m = montage(echec("Modèle en panne."));
    const arret = (await jusquAuBout(m)).etat;
    const avant = m.demandes.filter((r) => r === "transcrire").length;
    const { etat } = await jusquAuBout(m, { ...arret, echec: undefined, sansMontage: true });
    expect(etat.fini).toBe(true);
    expect(etat.coupes?.gardes).toEqual([{ debutSec: 0, finSec: 60 }]);
    expect(etat.coupes?.liste).toEqual([]);
    expect(etat.sauts.map((s) => s.brique)).toContain("Les coupes");
    expect(m.demandes.filter((r) => r === "transcrire").length).toBe(avant);
  });

  it("aucune voix : prise entière, et le saut le dit", async () => {
    const m = montage(trente("euh"));
    const arret = (await jusquAuBout(m)).etat;
    const { etat } = await jusquAuBout(m, { ...arret, echec: undefined, sansMontage: true });
    expect(etat.fini).toBe(true);
    expect(etat.coupes?.gardes).toEqual([{ debutSec: 0, finSec: 30 }]);
    expect(etat.sauts).toContainEqual({ brique: "Les coupes", message: "Vidéo livrée sans montage, à votre demande." });
  });
});

describe("B-06 · moins de 5 secondes restantes", () => {
  const coupes = (liste: { debutSec: number; finSec: number; type: "silence" | "consigne" }[], source = 20) =>
    ({ liste: liste.map((c, i) => ({ id: `c${i}`, ...c })), gardes: [], dureeSourceSec: source, dureeSortieSec: 4 }) as unknown as NonNullable<EtatChaine["coupes"]>;

  it("on ne garde que les consignes si elles laissent 5 s ou plus", () => {
    const r = gardesSiTropCourt(coupes([{ debutSec: 0, finSec: 12, type: "silence" }, { debutSec: 15, finSec: 19, type: "consigne" }]));
    expect(r?.liste.map((c) => c.type)).toEqual(["consigne"]);
    expect(r?.dureeSortieSec).toBe(16);
    expect(r?.gardes).toEqual([{ debutSec: 0, finSec: 15 }, { debutSec: 19, finSec: 20 }]);
  });

  it("sinon aucune coupe ; une prise de moins de 5 s ou un reste de 5 s ne change rien", () => {
    expect(gardesSiTropCourt(coupes([{ debutSec: 0, finSec: 18, type: "consigne" }]))).toEqual({ liste: [], gardes: [{ debutSec: 0, finSec: 20 }], dureeSortieSec: 20 });
    expect(gardesSiTropCourt(coupes([], 4.5))).toBeNull();
    expect(gardesSiTropCourt({ ...coupes([]), dureeSortieSec: 5 })).toBeNull();
  });

  it("dans la chaîne : la prise est gardée entière, une ligne le dit, et la coupe abandonnée ne revient pas", async () => {
    // Trois mots au début d'une prise de 30 s : le reste est du silence, coupé.
    const m = montage(reussie({ dureeSec: 30, mots: dire("bonjour à tous") }));
    const { etat } = await jusquAuBout(m);
    expect(etat.coupes?.dureeSortieSec).toBeGreaterThanOrEqual(5);
    expect(etat.coupes?.liste.filter((c) => c.type !== "consigne")).toEqual([]);
    // Le résumé n'annonce plus les coupes abandonnées.
    expect(etat.coupes?.resume).toBe(resumeCoupes({ coupes: etat.coupes!.liste, dureeSourceSec: 30 }));
    expect(etat.sauts).toContainEqual({ brique: "Les coupes", message: "Il restait moins de 5 secondes après les coupes : votre prise est gardée entière." });
  });
});

describe("B-06 · la coupe abandonnée ne revient pas à la retouche", () => {
  it("les entrées livrées ne portent plus de coupe : la retouche garde la même durée", async () => {
    const m = montage(reussie({ dureeSec: 30, mots: dire("bonjour à tous") }));
    const { etat } = await jusquAuBout(m);
    const entrees = entreesFinales(m.commande, etat);
    const commande = { ...m.commande, entrees };
    const reprise = repriseDeLaChaine(etat, signatureMontage(entrees), 30);
    const apres = etatPourRetouche(reprise, commande, new Set(["assemblage"] as const), []);
    expect(apres.coupes?.dureeSortieSec).toBe(etat.coupes?.dureeSortieSec);
  });
});

describe("B-06 · habillage en panne", () => {
  /** La composition finale échoue ; `pannes` : combien de fois de suite. */
  function enPanne(pannes: number, allume: boolean | "absent" = true) {
    const m = scenarioComplet();
    const rendu = m.deps.habillage!.rendu();
    const compositions: string[] = [];
    m.deps.arretClair = allume === "absent" ? undefined : async () => allume;
    m.deps.habillage = {
      ...m.deps.habillage!,
      rendu: () => ({
        soumettre: async (d) => {
          if (d.idRendu.includes("-facecam") && !d.idRendu.includes("carte")) compositions.push(d.idRendu);
          return rendu.soumettre(d);
        },
        etat: (async (id: string) => (id.includes("-facecam") && new Set(compositions.map((c) => c.includes("-relance"))).size <= pannes && compositions.includes(id) ? { statut: "echec" as const, erreur: { code: "x", message: "panne", reessayable: false } } : rendu.etat(id))) as typeof rendu.etat,
      }),
    };
    return { m, compositions };
  }

  it("une panne : un second essai sous un identifiant neuf, et la vidéo sort avec ses sous-titres", async () => {
    const { m, compositions } = enPanne(1);
    const { etat } = await jusquAuBout(m);
    expect(etat.relanceHabillage).toBe(true);
    expect(etat.fini).toBe(true);
    expect(etat.habillage?.sortie).toBeDefined();
    expect(compositions.some((c) => c.includes("-relance"))).toBe(true);
  });

  it("deux pannes : deux essais en tout, puis livraison signalée", async () => {
    const { m } = enPanne(2);
    const { etat } = await jusquAuBout(m);
    expect(etat.fini).toBe(true);
    expect(etat.sauts).toContainEqual({ brique: BRIQUE_SANS_SOUS_TITRES, message: PHRASE_SOUS_TITRES_MANQUANTS });
    expect((resultatChaine(m.commande, etat, false) as unknown as { projetMontage: { sauts: unknown } }).projetMontage.sauts).toEqual(etat.sauts);
  });

  it("réglage éteint : un seul essai, le saut d'avant", async () => {
    const { m } = enPanne(2, false);
    const { etat } = await jusquAuBout(m);
    expect(etat.relanceHabillage).toBeUndefined();
    expect(etat.sauts).toContainEqual({ brique: BRIQUE_SANS_SOUS_TITRES, message: "L'habillage n'a pas abouti : la vidéo est livrée sans sous-titres ni cartes." });
    expect(etat).toEqual((await jusquAuBout(enPanne(2, "absent").m)).etat);
  });
});

describe("B-06 · réglage éteint : tout comme avant", () => {
  it.each([
    ["transcription en échec", echec("Modèle en panne.")],
    ["prise muette", trente("euh euh")],
    ["moins de 5 s restantes", reussie({ dureeSec: 30, mots: dire("bonjour à tous") })],
  ] as const)("%s : état identique, absent, faux ou en erreur", async (_nom, reponse) => {
    const sans = (await jusquAuBout(montage(reponse, { arretClair: undefined }))).etat;
    expect(sans.fini).toBe(true);
    const faux = (await jusquAuBout(montage(reponse, { arretClair: async () => false }))).etat;
    const panne = (await jusquAuBout(montage(reponse, { arretClair: async () => Promise.reject(new Error("panne")) }))).etat;
    expect(faux).toEqual(sans);
    expect(panne).toEqual(sans);
  });

  it("une commande lancée avant et relue après, réglage allumé, ne s'arrête pas si les coupes sont posées", async () => {
    const m = montage(undefined, { arretClair: undefined });
    let etat = etatChaineInitial();
    while (!etat.coupes) etat = await avancerChaine(etat, m.commande, m.ctx, m.deps);
    m.deps.arretClair = async () => true;
    const { etat: fin } = await jusquAuBout(m, etat);
    expect(fin.fini).toBe(true);
    expect(fin.echec).toBeUndefined();
  });
});
