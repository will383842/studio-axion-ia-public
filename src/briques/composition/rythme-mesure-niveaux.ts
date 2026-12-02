/**
 * MESURER LE RYTHME PAR NIVEAU — fiche 06 du plan des effets V4 (réserves seulement).
 *
 * `mesurerRythmeNiveau(coupesMs, dureeMs, niveau)` mesure le rythme d'un montage déjà coupé et le compare aux
 * tolérances du niveau demandé : coupes par minute, durée de plan médiane, plan le plus court, plan le plus long et
 * coupes par tranche de 30 s. RIEN N'EST BLOQUANT : hors tolérance, la mesure ajoute une réserve « À vérifier : … »
 * et le montage continue. Aucune fonction ne lève jamais.
 *
 * Définitions (pures : aucune horloge, aucun réseau, aucun hasard, aucun import de service) :
 *  - une « coupe » est un instant de coupe en millisecondes depuis le début du montage ; un instant illisible (NaN,
 *    ±Infinity, non numérique) ou hors de `[0, dureeMs]` est ignoré et signalé par une réserve ;
 *  - deux coupes au même instant comptent pour une seule ;
 *  - un « plan » est l'intervalle entre deux bornes consécutives de `[0, …coupes, dureeMs]` : le premier plan va du
 *    début à la première coupe, le dernier va de la dernière coupe à la fin ;
 *  - `parTranche30s` compte les coupes de chaque tranche de 30 s (`TRANCHE_MS`) ; sa longueur vaut
 *    `ceil(dureeMs / TRANCHE_MS)`, la dernière tranche pouvant être incomplète ;
 *  - `coupesParMinute`, `planMedianS`, `planMinS` et `planMaxS` sont arrondis au dixième, et c'est la valeur arrondie
 *    qui est comparée aux tolérances : ce qui est affiché est ce qui est jugé. La médiane d'un nombre pair de plans
 *    est la moyenne des deux plans du milieu.
 *
 * Entrée vide ou durée nulle : mesure à 0 (tous les nombres à 0, `parTranche30s` vide) et réserve, jamais d'exception.
 *
 * Les nombres sont écrits à la française (virgule), comme partout dans la composition.
 */

/** Durée d'une tranche de comptage des coupes. */
export const TRANCHE_MS = 30000;

/** Les trois niveaux de rythme mesurables, du plus calme au plus dense. */
export const NIVEAUX_MESURE = ["sobre", "standard", "dynamique"] as const;

export type NiveauMesure = (typeof NIVEAUX_MESURE)[number];

/** Niveau retenu quand le niveau demandé est inconnu ou absent. */
export const NIVEAU_MESURE_PAR_DEFAUT: NiveauMesure = "standard";

/** Bornes d'un niveau, incluses. */
export interface ToleranceNiveau {
  /** Coupes par minute attendues au minimum. */
  coupesParMinuteMin: number;
  /** Coupes par minute attendues au maximum. */
  coupesParMinuteMax: number;
  /** Durée de plan médiane attendue au minimum, en secondes. */
  planMedianSMin: number;
  /** Durée de plan médiane attendue au maximum, en secondes. */
  planMedianSMax: number;
}

/**
 * Tolérances de la fiche 06, bornes incluses : dynamique 24-36 coupes/min et 1,6-2,4 s de plan médian ;
 * standard 14-22 et 2,5-3,5 s ; sobre 8-12 et 4-6 s.
 */
export const TOLERANCES_NIVEAU: Readonly<Record<NiveauMesure, ToleranceNiveau>> = Object.freeze({
  dynamique: { coupesParMinuteMin: 24, coupesParMinuteMax: 36, planMedianSMin: 1.6, planMedianSMax: 2.4 },
  standard: { coupesParMinuteMin: 14, coupesParMinuteMax: 22, planMedianSMin: 2.5, planMedianSMax: 3.5 },
  sobre: { coupesParMinuteMin: 8, coupesParMinuteMax: 12, planMedianSMin: 4, planMedianSMax: 6 },
});

/** Mesure d'un montage pour un niveau : des nombres, jamais un verdict. */
export interface MesureRythmeNiveau {
  /** Coupes par minute, arrondies au dixième. */
  coupesParMinute: number;
  /** Durée de plan médiane en secondes, arrondie au dixième. */
  planMedianS: number;
  /** Durée du plan le plus court en secondes, arrondie au dixième. */
  planMinS: number;
  /** Durée du plan le plus long en secondes, arrondie au dixième. */
  planMaxS: number;
  /** Coupes par tranche de 30 s, dans l'ordre du montage. */
  parTranche30s: number[];
  /** Réserves « À vérifier : … », jamais bloquantes. */
  reserves: string[];
}

const fini = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const auDixieme = (n: number) => Math.round(n * 10) / 10;
/** Écriture à la française : 30,7 et non 30.7. */
const decimal = (n: number) => String(auDixieme(n)).replace(".", ",");
const niveauConnu = (niveau: string): niveau is NiveauMesure => (NIVEAUX_MESURE as readonly string[]).includes(niveau);
const reserveCoupesIgnorees = (nombre: number) =>
  `À vérifier : ${nombre} coupe(s) illisible(s) ou hors durée ignorée(s)`;

/**
 * Mesure pure du rythme d'un montage pour un niveau donné. Ne lève jamais : une entrée vide, une durée nulle ou des
 * coupes illisibles rendent une mesure à 0 et une réserve « À vérifier », jamais une erreur.
 */
export function mesurerRythmeNiveau(coupesMs: number[], dureeMs: number, niveau: string): MesureRythmeNiveau {
  const duree = fini(dureeMs) && dureeMs > 0 ? dureeMs : 0;
  const brut: unknown[] = Array.isArray(coupesMs) ? coupesMs : [];
  const coupes: number[] = [];
  let ignorees = 0;
  for (const coupe of brut) {
    if (fini(coupe) && coupe >= 0 && coupe <= duree) coupes.push(coupe);
    else ignorees += 1;
  }
  if (duree === 0 || coupes.length === 0) {
    return {
      coupesParMinute: 0,
      planMedianS: 0,
      planMinS: 0,
      planMaxS: 0,
      parTranche30s: [],
      reserves: [
        duree === 0
          ? "À vérifier : durée nulle ou illisible, rythme non mesurable"
          : "À vérifier : aucune coupe mesurable, rythme non mesurable",
        ...(ignorees > 0 ? [reserveCoupesIgnorees(ignorees)] : []),
      ],
    };
  }
  const demande = typeof niveau === "string" ? niveau : "";
  const retenu = niveauConnu(demande) ? demande : NIVEAU_MESURE_PAR_DEFAUT;
  const tolerance = TOLERANCES_NIVEAU[retenu];
  const instants = [...new Set(coupes)].sort((a, b) => a - b);
  const bornes = [0, ...instants, duree];
  const plansS = bornes.slice(1).map((borne, i) => (borne - bornes[i]) / 1000);
  const tries = [...plansS].sort((a, b) => a - b);
  const milieu = Math.floor(tries.length / 2);
  const mediane = tries.length % 2 === 1 ? tries[milieu] : (tries[milieu - 1] + tries[milieu]) / 2;
  const coupesParMinute = auDixieme(instants.length / (duree / 60000));
  const planMedianS = auDixieme(mediane);
  const planMinS = auDixieme(tries[0]);
  const planMaxS = auDixieme(tries[tries.length - 1]);
  const nbTranches = Math.ceil(duree / TRANCHE_MS);
  const parTranche30s = Array.from({ length: nbTranches }, () => 0);
  for (const instant of instants) {
    parTranche30s[Math.min(Math.floor(instant / TRANCHE_MS), nbTranches - 1)] += 1;
  }
  const reserves: string[] = [];
  if (!niveauConnu(demande)) reserves.push(`À vérifier : niveau « ${demande} » inconnu, mesure faite en ${retenu}`);
  if (ignorees > 0) reserves.push(reserveCoupesIgnorees(ignorees));
  if (coupesParMinute < tolerance.coupesParMinuteMin || coupesParMinute > tolerance.coupesParMinuteMax) {
    reserves.push(
      `À vérifier : rythme de ${decimal(coupesParMinute)} coupes/min hors tolérance ${retenu} ` +
        `(${decimal(tolerance.coupesParMinuteMin)} à ${decimal(tolerance.coupesParMinuteMax)} coupes/min)`,
    );
  }
  if (planMedianS < tolerance.planMedianSMin || planMedianS > tolerance.planMedianSMax) {
    reserves.push(
      `À vérifier : plan médian de ${decimal(planMedianS)} s hors tolérance ${retenu} ` +
        `(${decimal(tolerance.planMedianSMin)} à ${decimal(tolerance.planMedianSMax)} s)`,
    );
  }
  return { coupesParMinute, planMedianS, planMinS, planMaxS, parTranche30s, reserves };
}
