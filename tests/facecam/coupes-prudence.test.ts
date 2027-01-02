/**
 * B-10 : les doutes dans les coupes, la chaîne, la livraison et le bilan. Tout simulé, aucun réseau.
 * Réglage `coupes.niveauxDeConfiance` éteint par défaut : les plans sont ceux d'avant, à l'octet.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import { lireVerites } from "../../outils/banc-coupes/mesurer";
import { calculerCoupes, type ReglesCoupes } from "@/briques/coupes";
import { lireEntreesFacecam, type CoupeFacecam } from "@/domaine/facecam";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import type { MotHorodate } from "@/domaine/types";
import { creerFacecamSimule } from "@/fournisseurs/facecam";
import { alertesControles, avancerChaine, etatChaineInitial, livraisonChaine, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { bilanDeLaChaine } from "@/moteurs/montage-facecam/controle-fin";
import { entreesAvecLivraison } from "@/moteurs/montage-facecam/raccords";
import { commandeEssai } from "./aide-chaine";

/** Les 12 prises du banc, sans et avec texte, règles par défaut puis règles de la chaîne : 48 plans. */
const CHAINE = { margeFinSec: 0.45, garderBordsMalEntendus: true, phrasesParLigne: true, diteAutrementAuxBords: true, bavardageStrict: true };
function empreinteDuBanc(plus: Partial<ReglesCoupes> = {}): string {
  const plans = lireVerites().flatMap((v) => {
    const mots = v.mots.map((m) => ({ mot: m.texte, debutSec: m.debutSec, finSec: m.finSec }));
    const texte = v.mots.filter((m) => m.role === "voulu").map((m) => m.texte).join(" ");
    return [{}, CHAINE].flatMap((regles) => [undefined, texte].map((t) => calculerCoupes({ mots, dureeSec: v.dureeSec, ...(t ? { texteValide: t } : {}), regles: { ...regles, ...plus } })));
  });
  return createHash("sha256").update(JSON.stringify(plans)).digest("hex");
}
/** Calculée avec le moteur de `master` (commit 7c95fca), avant tout branchement. */
const EMPREINTE_MASTER = "abbbfaed44c580d7b0b54de15ddd116e21b8dec414fa15b65cd7bdcc6644684b";

const dire = (texte: string, t: number, proba?: number) =>
  texte.split(" ").map((mot, i) => ({ mot, debutSec: +(t + i * 0.4).toFixed(2), finSec: +(t + i * 0.4 + 0.3).toFixed(2), ...(proba === undefined ? {} : { proba, source: "whisper" }) }));

const TEXTE = "Bonjour à tous. La formation est ouverte.";
/** Un long blanc entre les deux phrases. */
const MOTS = [...dire("Bonjour à tous.", 1), ...dire("La formation est ouverte.", 4)];
const MOTS_COMPLETS = [...dire("Bonjour à tous.", 1, 0.2), ...dire("La formation est ouverte.", 4, 0.9)];

/** Un tour de chaîne, la transcription déjà rendue. */
async function chaine(niveaux: boolean, fichier: { mots: unknown[] } | null = { mots: MOTS_COMPLETS }) {
  const commande = commandeEssai();
  commande.script.texteComplet = TEXTE;
  commande.styles = { lut: null, ...(niveaux ? { styleVerrouille: { ...STYLE_NEUTRE, coupes: { ...STYLE_NEUTRE.coupes, niveauxDeConfiance: true } } } : {}) };
  const depart = etatChaineInitial();
  depart.travaux.transcrire = { statut: "termine", essais: 1, resultat: { mots: MOTS, dureeSec: 7, transcriptionCle: "t.json.gz" } } as never;
  const lectures: string[] = [];
  const etat = await avancerChaine(depart, commande, { travailId: "t-1", versionId: "ver-1" }, { facecam: creerFacecamSimule(), maintenant: () => 0, lireJsonGz: async (cle: string) => (lectures.push(cle), fichier) });
  return { etat, lectures: lectures.filter((c) => c === "t.json.gz").length };
}

const doute: CoupeFacecam = { id: "reprise-100", type: "reprise", debutSec: 1, finSec: 3, niveau: "probable", raisons: ["sans-preuve"] };
const etatAvec = (coupes: Partial<NonNullable<EtatChaine["coupes"]>>): EtatChaine => ({
  ...etatChaineInitial(),
  coupes: { mode: "libre", texteNonRetrouve: false, liste: [], gardes: [{ debutSec: 0, finSec: 7 }], consignes: [], dureeSourceSec: 7, dureeSortieSec: 7, resume: "", phrasesManquantes: [], ...coupes },
});

describe("B-10 · réglage éteint", () => {
  it("les plans du banc sont ceux de master, à l'octet", () => {
    expect(empreinteDuBanc()).toBe(EMPREINTE_MASTER);
    expect(empreinteDuBanc({ niveauxDeConfiance: false })).toBe(EMPREINTE_MASTER);
  });

  it("chaîne : aucune lecture de plus, aucun champ nouveau", async () => {
    const { etat, lectures } = await chaine(false);
    expect(lectures).toBe(0);
    expect(etat.coupes).not.toHaveProperty("doutes");
    expect(etat.coupes).not.toHaveProperty("coupesDansUnMot");
    expect(etat.coupes!.liste.some((c) => c.type === "silence" && c.debutSec > 2)).toBe(true);
  });

  it("coupes sans `niveau` : toutes appliquées, aucune ligne de bilan", () => {
    const etat = etatAvec({ liste: [{ id: "silence-200", type: "silence", debutSec: 2, finSec: 3 }] });
    expect(bilanDeLaChaine(etat, { sousTitresDemandes: false }).lignes.some((l) => l.cle === "coupes-prudence")).toBe(false);
  });
});

describe("B-10 · réglage allumé", () => {
  it("la probabilité du fichier complet arrive aux coupes (une lecture) ; la base ne la garde pas", async () => {
    const { etat, lectures } = await chaine(true);
    expect(lectures).toBe(1);
    expect(etat.coupes!.doutes).toEqual([expect.objectContaining({ type: "silence", niveau: "probable", raisons: ["mot-mal-entendu"] })]);
    const id = etat.coupes!.doutes![0].id;
    expect(etat.coupes!.liste.map((c) => c.id)).not.toContain(id);
    // Le passage douteux reste dans la vidéo, et il garde l'identifiant de la coupe d'aujourd'hui.
    expect(etat.coupes!.gardes.some((g) => g.debutSec < 3 && g.finSec > 3)).toBe(true);
    expect((await chaine(false)).etat.coupes!.liste.map((c) => c.id)).toContain(id);
    const ecrit = JSON.stringify(etat);
    expect(ecrit).not.toContain('"proba"');
    expect(ecrit).not.toContain('"source":"whisper"');
  });

  it("fichier illisible : mots en ligne, le blanc est coupé", async () => {
    const { etat } = await chaine(true, null);
    expect(etat.coupes).not.toHaveProperty("doutes");
  });

  it("mode texte : l'essai refait d'une phrase est « sûr », donc coupé", () => {
    // Trois mots seulement : sans la preuve de l'essai redit, la reprise serait « probable ».
    const mots = [...dire("Bonjour à tous.", 1), ...dire("La formation ouvre.", 2.6), ...dire("La formation ouvre.", 4.5)];
    const entree = { mots, dureeSec: 7, texteValide: "Bonjour à tous. La formation ouvre." };
    const plan = calculerCoupes({ ...entree, regles: { niveauxDeConfiance: true } });
    expect(plan.coupes.some((c) => c.type === "reprise")).toBe(true);
    expect(plan.doutes).toBeUndefined();
    expect(calculerCoupes({ ...entree, texteValide: undefined, regles: { niveauxDeConfiance: true } }).doutes?.some((c) => c.type === "reprise")).toBe(true);
  });

  it("les doutes suivent la livraison jusqu'à la vidéo", () => {
    const facecam = livraisonChaine(etatAvec({ doutes: [doute] })).facecam;
    expect(facecam.coupes.doutes).toEqual([doute]);
    expect(lireEntreesFacecam(entreesAvecLivraison({}, facecam)).coupes.doutes).toEqual([doute]);
    // Livraison sans doutes : ceux d'avant restent.
    const avant = entreesAvecLivraison({}, facecam);
    expect(lireEntreesFacecam(entreesAvecLivraison(avant, { coupes: { auto: [], retablies: [] } })).coupes.doutes).toEqual([doute]);
  });

  it("le bilan compte les passages laissés, sans baisser la note", () => {
    const ligne = bilanDeLaChaine(etatAvec({ doutes: [doute] }), { sousTitresDemandes: false }).lignes.find((l) => l.cle === "coupes-prudence");
    expect(ligne).toEqual({ cle: "coupes-prudence", ratio: "9:16", etat: "reussi", fichierLu: "piste-montee", mesure: 1, message: "1 passage non coupé par prudence." });
  });

  it("un passage entendu deux fois parce qu'il a été laissé : « attention », pas « bloquant »", () => {
    const phrasesEnDouble = [{ texte: "la formation est ouverte", debutSec: 1.04 }];
    expect(alertesControles(undefined, undefined, etatAvec({ phrasesEnDouble, doutes: [doute] }).coupes, 0)).toEqual([expect.objectContaining({ gravite: "attention" })]);
    expect(alertesControles(undefined, undefined, etatAvec({ phrasesEnDouble }).coupes, 0)).toEqual([expect.objectContaining({ gravite: "bloquant" })]);
  });
});

describe("B-10 · mot coupé (sans réglage)", () => {
  it("une coupe au milieu d'un mot : alerte à la livraison", () => {
    expect(livraisonChaine(etatAvec({ coupesDansUnMot: ["silence-200"] })).alertes).toContainEqual({ code: "export", gravite: "attention", message: "Un mot a peut-être été coupé." });
    expect(livraisonChaine(etatAvec({ coupesDansUnMot: ["a", "b"] })).alertes).toContainEqual({ code: "export", gravite: "attention", message: "2 mots ont peut-être été coupés." });
  });
});

describe("Mots mal prononcés : fenêtre de comparaison", () => {
  it("un dernier mot qui dépasse de plus de 0,3 s la fin alignée est encore comparé", () => {
    const mots: MotHorodate[] = [...dire("Bonjour à tous.", 1), ...dire("La formation est ouverte.", 4)];
    const libres = mots.map((m) => (m.mot === "tous." ? { mot: "toutes", debutSec: 1.9, finSec: 2.8 } : m));
    const plan = calculerCoupes({ mots, dureeSec: 7, texteValide: TEXTE, motsLibres: libres, regles: { motsMalPrononces: true } });
    expect(plan.motsSuspects).toEqual([{ phrase: 0, mots: [expect.objectContaining({ attendu: "tous.", entendu: "toutes" })] }]);
  });
});
