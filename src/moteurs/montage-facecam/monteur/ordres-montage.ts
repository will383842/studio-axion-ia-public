/**
 * D-24 : les ordres de réglage et de version dits au chat. PUR : aucun appel, aucun dépôt. Une demande simple est comprise
 * ici, sans Claude ; une phrase avec autre chose dedans rend `null`. Rien n'est appliqué : les bornes et les champs ouverts
 * sont ceux de l'écran (D-20a), vérifiés par l'appelant. Aucun appelant tant que le chat n'est pas branché.
 */
import type { RatioFacecam } from "@/briques/formats-facecam/ratios";
import type { CleReglage, ReglagesEcran } from "@/domaine/reglages-facecam-ecran";
import type { EtatMonteur } from "./appliquer";
import { coupeDuMoment } from "./coupes-et-plans";
import type { OperationMontage } from "./operations";
import type { MotMonteur } from "./temps";

export type OrdreMontage =
  | { sorte: "regler"; valeurs: ReglagesEcran }
  | { sorte: "voisin"; champ: "retouche" | "rythmePlans" | "rythmeCoupes"; sens: "plus" | "moins" }
  | { sorte: "version"; numero: number }
  | { sorte: "format"; retirer: RatioFacecam[] }
  // D-24b : `remarque` n'est à dire que si l'opération est faite.
  | { sorte: "montage"; operations: OperationMontage[]; remarque?: string }
  | { sorte: "annuler" } // D-25 : la phrase ENTIÈRE seulement
  | { sorte: "avant" }
  | { sorte: "ouverture"; geste: "proposer" | "origine" | "titre" } // X-33
  | { sorte: "extraits"; geste: "proposer" | "modifier" } // X-38
  | { sorte: "retenir" } // X-34
  | { sorte: "oublier" }
  | { sorte: "demander"; phrase: string } // ambigu : on demande, on ne fait rien
  | { sorte: "renvoi"; phrase: string }; // réglable à l'écran seulement, ou pas encore

const pasEncore = (quoi: string) => `Pas encore possible : ${quoi} pas encore.`;

/** Un champ oublié ne compile pas. */
export const ORDRE_DU_CHAMP: Record<CleReglage, { exemple: string } | { renvoi: string }> = {
  niveauAnimation: { exemple: "animations posées" },
  retouche: { exemple: "visage un peu moins bronzé" },
  placeSousTitres: { exemple: "sous-titres au milieu" },
  formats: { exemple: "enlève le carré" },
  rythmeCoupes: { exemple: "coupes plus serrées" },
  profilSon: { exemple: "voix plus nette" },
  rythmePlans: { exemple: "plans plus calmes" },
  look: { exemple: "couleurs d'intérieur" },
  cadence: { exemple: "30 images par seconde" },
  lumiereStable: { exemple: "lumière stable" },
  dents: { exemple: "dents claires" },
  montrerVisage: { renvoi: pasEncore("la validation du visage avant / après ne se règle") },
  volumeBruitages: { renvoi: pasEncore("le volume des bruitages ne se règle") },
};

/** Mêmes règles de lecture que les ordres d'habillage (D-23). */
const normaliser = (t: string) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’]/g, " ").replace(/(?<=[a-z])-(?=[a-z])/g, " ").replace(/[.!?]+\s*$/g, "").replace(/\s+/g, " ").trim();

const regler = (valeurs: ReglagesEcran): OrdreMontage => ({ sorte: "regler", valeurs });
const voisin = (champ: "retouche" | "rythmePlans" | "rythmeCoupes", sens: "plus" | "moins"): OrdreMontage => ({ sorte: "voisin", champ, sens });

const VISAGE = "(?:(?:mets |je veux )?(?:le |mon )?visage )";
const PEU = "(?:un (?:petit )?peu )?";
const VOIX = "(?:(?:mets |je veux )?(?:la |ma |une )?voix )";

const FORMATS: Record<string, RatioFacecam> = { carre: "1:1", carree: "1:1", "1:1": "1:1", portrait: "4:5", "4:5": "4:5", horizontal: "16:9", horizontale: "16:9", "16:9": "16:9" };

/** Chaque règle lit la partie ENTIÈRE : un mot de trop la laisse à Claude. */
const REGLES: readonly [RegExp, (m: RegExpExecArray) => OrdreMontage | null][] = [
  [/^commence par une phrase (?:plus )?forte$/, () => ({ sorte: "ouverture", geste: "proposer" })],
  [/^(?:remets|reprends|garde) mon debut$/, () => ({ sorte: "ouverture", geste: "origine" })],
  [/^change le titre du debut$/, () => ({ sorte: "ouverture", geste: "titre" })],
  [/^(?:propose(?: moi)?|fais(?: moi)?|tire(?: moi)?) (?:des|trois) (?:extraits|videos courtes)(?: de (?:la|ma|cette) video)?$/, () => ({ sorte: "extraits", geste: "proposer" })],
  [/^(?:enleve|retire|supprime) cet extrait$/, () => ({ sorte: "extraits", geste: "modifier" })],
  [/^(?:commence|finis|termine) l extrait (?:un peu )?plus (?:tot|tard)$/, () => ({ sorte: "extraits", geste: "modifier" })],
  [/^retiens (?:ca|cela) pour la suite$/, () => ({ sorte: "retenir" })],
  [/^oublie cette regle$/, () => ({ sorte: "oublier" })],
  [/^change la regle des sous titres$/, () => ({ sorte: "renvoi", phrase: "Pas encore possible par message : changez-la dans Mon style." })],
  [new RegExp(`^${VISAGE}?${PEU}(moins|plus) (?:bronze|maquille|retouche)$`), (m) => voisin("retouche", m[1] as "plus" | "moins")],
  // « plus naturel » sans « visage » peut parler de la voix : Claude décide.
  [new RegExp(`^${VISAGE}${PEU}plus naturel$`), () => voisin("retouche", "moins")],
  [new RegExp(`^${VISAGE}(aucun|sans retouche|naturel|soigne)$`), (m) => regler({ retouche: m[1] === "soigne" ? "soigne" : m[1] === "naturel" ? "naturel" : "aucun" })],
  [/^garde ce teint$/, () => ({ sorte: "renvoi", phrase: "Le teint se garde dans l'écran « Mon style »." })],
  [/^(?:plus|moins) de rythme$/, () => ({ sorte: "demander", phrase: "Les animations, les plans ou les coupes ?" })],
  [/^(?:les |des )?(?:plans )?(?:plus )?(?:lents?|calmes?|poses?)$/, (m) => (/plus|plans/.test(m[0]) ? voisin("rythmePlans", "moins") : null)],
  [/^(?:les |des )?(?:plans )?plus (?:rapides?|dynamiques?)$/, () => voisin("rythmePlans", "plus")],
  [/^(?:les |des )?coupes (plus|moins) serrees$/, (m) => voisin("rythmeCoupes", m[1] as "plus" | "moins")],
  [/^(?:les |des )?coupes (naturelles|posees|comme d habitude)$/, (m) => regler({ rythmeCoupes: m[1] === "naturelles" ? "naturel" : m[1] === "posees" ? "pose" : "actuel" })],
  [new RegExp(`^${VOIX}plus (?:nette|claire)$`), () => regler({ profilSon: "clair" })],
  [new RegExp(`^${VOIX}plus naturelle$`), () => regler({ profilSon: "naturel" })],
  [/^laisse ma voix(?: telle quelle| comme elle est)?$/, () => regler({ profilSon: "aucun" })],
  [/^(?:mets )?(?:les )?sous titres (au milieu|sous la bouche|en bas)$/, (m) => regler({ placeSousTitres: m[1] === "au milieu" ? "milieu" : "bas" })],
  [/^(?:mets |je veux )?(?:les |des )?animations (posees|rythmees|intenses)$/, (m) => regler({ niveauAnimation: m[1] === "posees" ? "sobre" : m[1] === "rythmees" ? "equilibre" : "dynamique" })],
  [/^(?:enleve|retire|supprime) (?:le |la |l )?(?:(?:version|format) )?(carree?|portrait|horizontale?|1:1|4:5|16:9)$/, (m) => ({ sorte: "format", retirer: [FORMATS[m[1]]] })],
  [/^(?:(?:reviens|retourne) a|remets|reprends|je prefere|je veux) la version (\d+)$/, (m) => ({ sorte: "version", numero: Number(m[1]) })],
  [/^(?:(?:mets |je veux )?(?:les |des )?couleurs (?:d |de l |a l )?|(?:mets )?(?:l |une )?ambiance )?(interieur|exterieur)$/, (m) => regler({ look: m[1] as "interieur" | "exterieur" })],
  [/^(?:(?:enleve|retire|supprime) (?:les couleurs|l ambiance)(?: d ambiance)?|(?:sans|aucune) ambiance)$/, () => regler({ look: "aucune" })],
  [/^(?:en |mets )?(\d+) images (?:par|a la) seconde$/, (m) => (m[1] === "25" || m[1] === "30" ? regler({ cadence: m[1] === "25" ? 25 : 30 }) : { sorte: "renvoi", phrase: "Le studio fait 25 ou 30 images par seconde." })],
  [/^(?:mets |garde )?(?:les |la )?(?:images par seconde|cadence) comme le film$/, () => regler({ cadence: "comme-le-film" })],
  [/^(?:mets |je veux )?(?:la |une )?lumiere stable$/, () => regler({ lumiereStable: true })],
  [/^(?:(?:enleve|retire|supprime) (?:la )?|sans )lumiere stable$/, () => regler({ lumiereStable: false })],
  [/^(?:mets |je veux )?(?:les |des )?dents (claires|naturelles)$/, (m) => regler({ dents: m[1] === "claires" ? "claire" : "naturelle" })],
  [/^(?:mets |je veux )?(?:les |des )?dents sans retouche$/, () => regler({ dents: "aucune" })],
];

/* D-24b : coupes et plans. Le moment est « à M:SS » en fin de partie, sinon l'instant du lecteur. */
export interface ContexteOrdres {
  mots: readonly MotMonteur[];
  /** Absent : les ordres sur les coupes restent à Claude. */
  etat?: EtatMonteur;
  /** Instant du lecteur, dans la vidéo montée. */
  instantSec?: number;
}

const MOMENT = /(?: a (\d{1,2}):([0-5]\d)| ici)$/;
const PAS_MAX_SEC = 0.5;
const UN_PEU_SEC = 0.2;

const unMontage = (operation: OperationMontage, remarque?: string): OrdreMontage => ({ sorte: "montage", operations: [operation], ...(remarque ? { remarque } : {}) });

function surUneCoupe(x: ContexteOrdres, instantSec: number, faire: (coupeId: string) => OrdreMontage): OrdreMontage | null {
  if (!x.etat) return null;
  const coupeId = coupeDuMoment(x.etat, { instantSec, mots: x.mots });
  return coupeId ? faire(coupeId) : { sorte: "renvoi", phrase: "Je ne vois pas de coupe à cet endroit." };
}

function surUnMot(x: ContexteOrdres, instantSec: number, faire: (debutMot: number) => OrdreMontage): OrdreMontage {
  const montes = x.mots.filter((m) => m.monteeSec !== null);
  const fin = (m: MotMonteur) => m.monteeSec! + m.finPriseSec - m.debutPriseSec;
  const dernier = montes.at(-1);
  if (!dernier || instantSec > fin(dernier) + 2) return { sorte: "renvoi", phrase: "Ce moment n'existe pas dans la vidéo." };
  return faire((montes.find((m) => fin(m) > instantSec) ?? dernier).index);
}

type Lecture = (x: ContexteOrdres, instantSec: number) => OrdreMontage | null;

const REGLES_MOMENT: readonly [RegExp, (m: RegExpExecArray) => Lecture][] = [
  [/^prends l autre prise$/, () => (x, t) => surUneCoupe(x, t, (coupeId) => unMontage({ type: "autrePrise", coupeId }))],
  [/^laisse respirer$/, () => (x, t) => surUneCoupe(x, t, (coupeId) => unMontage({ type: "laisserRespirer", coupeId }))],
  [
    /^decale la coupe (?:un (?:petit )?peu|de (\d+(?:[.,]\d+)?) ?(?:s|secondes?)) plus (tard|tot)$/,
    (m) => (x, t) => {
      const dit = m[1] ? Number(m[1].replace(",", ".")) : UN_PEU_SEC;
      const secondes = (m[2] === "tard" ? 1 : -1) * Math.min(dit, PAS_MAX_SEC);
      const remarque = dit > PAS_MAX_SEC ? "J'ai décalé d'une demi-seconde, redites-le pour aller plus loin." : undefined;
      return surUneCoupe(x, t, (coupeId) => unMontage({ type: "decalerCoupe", coupeId, bord: "debut", secondes }, remarque));
    },
  ],
  [/^(?:(?:reste en|mets un|un) )?plan (large|serre)$/, (m) => (x, t) => surUnMot(x, t, (debutMot) => unMontage({ type: "imposerPlan", debutMot, plan: m[1] as "large" | "serre" }))],
  [/^(?:retire|enleve|supprime) ce changement de plan$/, () => (x, t) => surUnMot(x, t, (debutMot) => unMontage({ type: "retirerChangement", debutMot }))],
];

/** `undefined` : pas un ordre de coupe ou de plan. */
function lireMontage(partie: string, x: ContexteOrdres): OrdreMontage | null | undefined {
  const moment = MOMENT.exec(partie);
  const ordre = moment ? partie.slice(0, moment.index) : partie;
  for (const [motif, regle] of REGLES_MOMENT) {
    const m = motif.exec(ordre);
    if (!m) continue;
    const instantSec = moment?.[1] ? Number(moment[1]) * 60 + Number(moment[2]) : x.instantSec;
    if (instantSec === undefined) return { sorte: "demander", phrase: "À quel moment ? Dites par exemple « à 0:20 »." };
    return regle(m)(x, instantSec);
  }
  return undefined;
}

function lirePartie(partie: string, x: ContexteOrdres): OrdreMontage | null {
  const montage = lireMontage(partie, x);
  if (montage !== undefined) return montage;
  for (const [motif, lire] of REGLES) {
    const m = motif.exec(partie);
    if (m) return lire(m);
  }
  return null;
}

/* D-25 : ces phrases ne partent plus chez Claude. Lues sur le message ENTIER : « annule le zoom à 0:20 » n'en est pas une. */
const ANNULER = /^(?:annule(?: ca)?|arrete)$/;
const AVANT = /^(?:reviens a (?:avant|la version d avant)|remets comme avant)$/;

/* X-37 : les trois ordres de l'animation témoin, la phrase ENTIÈRE seulement, sans Claude. */
const TEMOIN: readonly [RegExp, "voir" | "annuler" | "autre-style"][] = [
  [/^montre moi une animation d abord$/, "voir"],
  [/^annule l animation temoin$/, "annuler"],
  [/^essaie un autre style$/, "autre-style"],
];

export function ordreTemoin(demande: string): "voir" | "annuler" | "autre-style" | null {
  if (/\?[\s!.]*$/.test(demande)) return null;
  const entiere = normaliser(demande);
  return TEMOIN.find(([motif]) => motif.test(entiere))?.[1] ?? null;
}

/** `null` : Claude décide. Une seule partie non comprise suffit. */
export function ordresMontage(demande: string, x: ContexteOrdres): OrdreMontage[] | null {
  // Une question n'est jamais un ordre : elle referait la vidéo.
  if (/\?[\s!.]*$/.test(demande)) return null;
  const entiere = normaliser(demande);
  if (ANNULER.test(entiere)) return [{ sorte: "annuler" }];
  if (AVANT.test(entiere)) return [{ sorte: "avant" }];
  const ordres = entiere
    .split(" et ")
    .map((partie) => lirePartie(partie, x));
  return ordres.every((o): o is OrdreMontage => o !== null) ? ordres : null;
}
