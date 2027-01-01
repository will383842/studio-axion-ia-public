/**
 * AIDE DES ESSAIS DE LA CHAÎNE FACE CAMÉRA (X-02), tout simulé, aucun réseau. À importer par les essais qui touchent
 * `chaine.ts` : commandes complètes, sortie comparable et « commande lancée avant, relue après ».
 * Ce n'est pas un fichier d'essai : aucun `it` ni `describe` ici.
 */
import { passageEffetRealiste } from "@/moteurs/montage-facecam/monteur";
import type { EffetRealistePrepare, ResultatEffetRealiste } from "@/briques/effet-realiste";
import type { OutilsMontage } from "@/briques/composition/montage";
import { lireEntreesFacecam } from "@/domaine/facecam";
import type { CommandeFabrication } from "@/domaine/types";
import { creerFacecamSimule } from "@/fournisseurs/facecam";
import { creerServiceRenduSimule } from "@/fournisseurs/simulation/rendu";
import type { DemandeRendu } from "@/fournisseurs/types";
import { avancerChaine, etatChaineInitial, type ContexteChaine, type DependancesChaine, type EtatChaine } from "@/moteurs/montage-facecam/chaine";
import { entreesFinales } from "@/moteurs/montage-facecam/etapes-chaine";
import { RECETTE_COMPOSITION_FACECAM } from "@/moteurs/montage-facecam/habillage";

const TEXTE = "Bonjour à tous. Aujourd'hui je vous parle de la formation. Beaucoup de dirigeants pensent que l'intelligence artificielle est réservée aux grands groupes. C'est faux. La formation peut être prise en charge.";

export function commandeEssai(entrees: Record<string, unknown> = {}): CommandeFabrication {
  return {
    videoId: "v-aide",
    formatId: "facecam",
    moteurId: "montage-facecam",
    ratios: ["9:16"],
    dureeCibleSec: 60,
    script: { blocs: [], texteComplet: TEXTE },
    distribution: [{ role: "Face caméra", source: "rush" }],
    prises: [{ id: "p1", partie: "version", cle: "studio/prod/rush/v-aide/prise-1.mov", mime: "video/quicktime", dureeSec: 60, segmentIds: [] }],
    briques: { etalonnage: true, "sous-titres": true, "mention-ia": false },
    styles: { lut: null },
    entrees,
    reglages: {},
    plans: [],
    prononciations: [],
    sousTitres: { base: "simple", intensite: "equilibre" },
  } as unknown as CommandeFabrication;
}

export interface Montage {
  commande: CommandeFabrication;
  ctx: ContexteChaine;
  deps: DependancesChaine;
  /** Tout ce que la chaîne a demandé à l'extérieur, dans l'ordre. */
  demandes: unknown[];
}

export type Scenario = () => Montage;

/** Chaîne seule : aucune dépendance facultative. */
export const scenarioNu: Scenario = () => {
  const demandes: unknown[] = [];
  return { commande: commandeEssai(), ctx: { travailId: "t-1", versionId: "ver-1" }, deps: { facecam: facecamNotee(demandes), maintenant: () => 0 }, demandes };
};

const EFFET: EffetRealistePrepare = {
  id: "pas-effet",
  consigne: "un téléphone dans ma main",
  description: "Un téléphone apparaît dans la main.",
  consigneVideo: "A smartphone appears in the open hand.",
  ancre: "bon-endroit",
  debutMot: 10,
  debutPriseSec: 4,
  finPriseSec: 8,
  debutSec: 4,
  finSec: 8,
  dureeSec: 4,
  modele: "flux_3_video_edit",
  objet: "telephone",
  finitSurEcran: false,
  impactSec: null,
  phrase: "la formation",
  raisonMoment: "moment choisi",
} as unknown as EffetRealistePrepare;

const CARTE = { id: "pas-carte", debutSec: 9, finSec: 11, disposition: "plein-ecran" as const, modele: "chiffre" as const, textes: ["30 %"], description: "un chiffre" };

/** Chaîne complète : monteur, décor, effet réaliste, habillage, un format de plus, relecture. */
export const scenarioComplet: Scenario = () => {
  const demandes: unknown[] = [];
  let horloge = 0;
  const rendu = creerServiceRenduSimule(() => (horloge += 6_000));
  const habillage: OutilsMontage = {
    rendu: () => ({ soumettre: async (d: DemandeRendu) => (demandes.push(["rendu", d]), rendu.soumettre(d)), etat: (id) => rendu.etat(id) }),
    recette: RECETTE_COMPOSITION_FACECAM,
    signer: async (lectures, depots) => ({ lectures: Object.fromEntries(Object.entries(lectures).map(([n, c]) => [n, `https://r2.exemple/lire/${c}`])), depots: Object.fromEntries(depots.map((d) => [d.cle, `https://r2.exemple/deposer/${d.cle}`])) }),
    cle: (c, nom) => `facecam/${c.videoId}/${nom}`,
  };
  const deps: DependancesChaine = {
    facecam: facecamNotee(demandes),
    maintenant: () => 0,
    habillage,
    monteur: async (e) => (demandes.push(["monteur", e]), { cartes: [CARTE], passages: lireEntreesFacecam(e.entrees).passages }),
    decor: async (e) => (demandes.push(["decor", e]), { applique: true, message: "Décor posé.", plan: { morceaux: [] } }),
    effetsRealistes: async (e) => (
      demandes.push(["effets", e]),
      e.effets.map((x): ResultatEffetRealiste => ({ id: x.id, statut: "reussi", creditsDebites: 0, message: "ok", morceau: { id: x.id, source: "effet", debutSec: x.debutPriseSec, finSec: x.finPriseSec, fichierCle: "simulation/effet.mp4", fonduSec: 0.2 } }))
    ),
    relire: async (e) => (demandes.push(["relire", e]), { defauts: [] }),
  };
  const commande = commandeEssai({
    facecam: { coupes: { auto: [], retablies: [] }, passages: [passageEffetRealiste(EFFET)], consignes: [], image: {} },
    facecamFormats: { version: 1, ratios: ["1:1"] },
  });
  return { commande, ctx: { travailId: "t-1", versionId: "ver-1", relecture: true }, deps, demandes };
};

function facecamNotee(demandes: unknown[]) {
  const facecam = creerFacecamSimule();
  return { ...facecam, soumettre: ((route, d) => (demandes.push(["facecam", route, d]), facecam.soumettre(route, d))) as typeof facecam.soumettre };
}

export const TOURS_MAX = 80;

/** Fait passer la commande jusqu'au bout. L'état est relu depuis son texte à chaque tour, comme après un arrêt. */
export async function passerCommande(
  scenario: Scenario,
  /** Les `tours` premiers tours sont faits par `avancer` (une ancienne chaîne, par exemple). */
  avant?: { tours: number; avancer: typeof avancerChaine },
): Promise<{ etat: EtatChaine; tours: number; sortie: string }> {
  const m = scenario();
  let etat = etatChaineInitial();
  let tours = 0;
  for (; tours < TOURS_MAX && !etat.fini && !etat.echec; tours++) {
    const avancer = avant && tours < avant.tours ? avant.avancer : avancerChaine;
    etat = JSON.parse(JSON.stringify(await avancer(etat, m.commande, m.ctx, m.deps))) as EtatChaine;
  }
  return { etat, tours, sortie: JSON.stringify({ demandes: m.demandes, etat, entrees: entreesFinales(m.commande, etat) }) };
}
