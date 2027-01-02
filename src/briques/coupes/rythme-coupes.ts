/**
 * MARGES, RESPIRATION ET RYTHME DES COUPES (B-08). PURE : aucun dépôt, aucun réseau. N'importe pas `index.ts`.
 *
 * Réglage de style `coupes.rythmeCoupes` ; « actuel » (défaut) ne passe pas par ici. La mesure du son est celle de B-07.
 */
import type { CoupeFacecam } from "@/domaine/facecam";
import type { MotHorodate } from "@/domaine/types";

import { recalerCoupesAuCreux, type MesureSon } from "./au-creux";

export type RythmeCoupes = "serre" | "naturel" | "pose";

interface Intervalle {
  debutSec: number;
  finSec: number;
}

/** Au moins cela après un mot gardé et avant le suivant, dès que le blanc le permet. */
export const MARGES_MOT = { apresSec: 0.08, avantSec: 0.06 } as const;

/** Silence gardé entre deux phrases et dans une phrase. */
export const RYTHMES_COUPES: Record<RythmeCoupes, { entrePhrasesSec: number; dansLaPhraseSec: number }> = {
  serre: { entrePhrasesSec: 0.14, dansLaPhraseSec: 0.14 },
  naturel: { entrePhrasesSec: 0.18, dansLaPhraseSec: 0.14 },
  pose: { entrePhrasesSec: 0.28, dansLaPhraseSec: 0.2 },
};

export const PLAN_MIN_SEC = 0.4;
export const EUH_COLLE_SEC = 0.15;
export const RESPIRATION_MIN_SEC = 0.12;
/** Seuil d'aujourd'hui (`seuilSilenceSec`) : au-delà, un blanc se raccourcit. */
const BLANC_A_RACCOURCIR_SEC = 0.25;

const PAROLE_PROBABLE = 0.5;
const MARGE_TOTALE_SEC = MARGES_MOT.apresSec + MARGES_MOT.avantSec;
const EPS = 1e-6;
const arrondi = (x: number) => +x.toFixed(3);
const milieu = (x: Intervalle) => (x.debutSec + x.finSec) / 2;

/** Ce qui reste après le mot gardé, puis avant le suivant. Au-delà de 140 ms, même proportion. */
export function partager(blancSec: number, cibleSec: number): { apresSec: number; avantSec: number } {
  const total = Math.max(0, Math.min(blancSec, Math.max(cibleSec, MARGE_TOTALE_SEC)));
  const apresSec = arrondi((total * MARGES_MOT.apresSec) / MARGE_TOTALE_SEC);
  return { apresSec, avantSec: arrondi(total - apresSec) };
}

/**
 * La coupe, avant arrondi à l'image, dans le blanc entre deux mots gardés ; `null` : rien à couper. `retires` : les mots
 * retirés entre les deux ; la marge n'en garde jamais un morceau.
 */
export function coupeDuBlanc(e: { finAvant: number; debutApres: number; retires?: Intervalle[]; cibleSec: number; seuilSilenceSec: number; imagesParSec: number }): Intervalle | null {
  const { finAvant, debutApres, cibleSec } = e;
  const blanc = debutApres - finAvant;
  const retires = e.retires ?? [];
  const court = blanc < MARGE_TOTALE_SEC - EPS;
  if (!retires.length && (court || blanc <= e.seuilSilenceSec || blanc <= cibleSec + 1 / e.imagesParSec)) return null;
  let { apresSec, avantSec } = partager(blanc, cibleSec);
  if (retires.length) {
    if (court) apresSec = avantSec = cibleSec / 2;
    apresSec = Math.min(apresSec, Math.max(0.02, retires[0].debutSec - finAvant - 0.02));
    avantSec = Math.min(avantSec, Math.max(0.02, debutApres - retires[retires.length - 1].finSec - 0.02));
  }
  return { debutSec: arrondi(finAvant + apresSec), finSec: arrondi(debutApres - avantSec) };
}

/** Les souffles de la plage : hors des silences, parole peu probable, 120 ms au moins. Sans mesure de parole : aucun. */
export function respirations(m: MesureSon, deSec: number, aSec: number): Intervalle[] {
  const parole = m.parole;
  if (!parole) return [];
  const zones: Intervalle[] = [];
  for (let i = Math.max(0, Math.floor(deSec / parole.pasSec + EPS)); i < parole.probabilite.length && i * parole.pasSec < aSec - EPS; i++) {
    if (parole.probabilite[i] >= PAROLE_PROBABLE) continue;
    const debutSec = Math.max(deSec, i * parole.pasSec);
    const finSec = Math.min(aSec, (i + 1) * parole.pasSec);
    const precedente = zones[zones.length - 1];
    if (precedente && debutSec <= precedente.finSec + EPS) precedente.finSec = finSec;
    else zones.push({ debutSec, finSec });
  }
  let souffles = zones;
  for (const s of m.silences) {
    souffles = souffles.flatMap((z) =>
      [{ debutSec: z.debutSec, finSec: Math.min(z.finSec, s.debutSec) }, { debutSec: Math.max(z.debutSec, s.finSec), finSec: z.finSec }].filter((p) => p.finSec - p.debutSec > EPS),
    );
  }
  return souffles.filter((s) => s.finSec - s.debutSec >= RESPIRATION_MIN_SEC - EPS).map((s) => ({ debutSec: arrondi(s.debutSec), finSec: arrondi(s.finSec) }));
}

/**
 * Une coupe qui entame un souffle s'élargit pour le retirer en entier si `bornes` (les marges des mots voisins) le
 * permettent ; sinon elle recule pour le garder en entier. Le résultat peut être vide (fin ≤ début).
 */
export function respirationEntiere(coupe: Intervalle, souffles: Intervalle[], bornes: { min: number; max: number }): Intervalle {
  let { debutSec, finSec } = coupe;
  for (const s of souffles) {
    if (s.debutSec < debutSec - EPS && debutSec < s.finSec - EPS) debutSec = s.debutSec >= bornes.min - EPS ? s.debutSec : s.finSec;
    if (s.debutSec < finSec - EPS && finSec < s.finSec - EPS) finSec = s.finSec <= bornes.max + EPS ? s.finSec : s.debutSec;
  }
  return { debutSec, finSec };
}

/**
 * Vrai si le silence RÉEL entre le « euh » et un de ses voisins gardés fait moins de 150 ms. `avant` : fin du mot gardé
 * (0 : début de prise) ; `apres` : début du suivant (`dureeSec` : fin de prise, même si le son est plus long). Les heures
 * des mots situent la jonction, elles ne mesurent jamais le silence : un silence fini avant le milieu du mot précédent
 * (`milieux.avant`) ou commencé après celui du suivant (`milieux.apres`) n'est pas entre ce mot et le « euh ».
 */
export function euhColle(
  m: MesureSon,
  euh: Intervalle,
  avant: number,
  apres: number,
  dureeSec: number = m.energieDb.length * m.pasSec,
  milieux: { avant?: number; apres?: number } = {},
): boolean {
  const silence = (de: number, a: number, cote: -1 | 1) =>
    Math.max(
      0,
      ...m.silences
        .filter((s) => (milieu(s) - milieu(euh)) * cote > 0 && s.finSec >= de - EUH_COLLE_SEC - EPS && s.debutSec <= a + EUH_COLLE_SEC + EPS)
        .filter((s) => (cote < 0 ? s.finSec > (milieux.avant ?? -Infinity) : s.debutSec < (milieux.apres ?? Infinity)))
        .map((s) => s.finSec - s.debutSec),
    );
  if (avant > EPS && silence(avant, euh.debutSec, -1) < EUH_COLLE_SEC - EPS) return true;
  return apres < dureeSec - m.pasSec && silence(euh.finSec, apres, 1) < EUH_COLLE_SEC - EPS;
}

/** Les « euh » collés à un son qu'on garde : un mot, ou un autre « euh » déjà reconnu collé. */
function euhsColles(m: MesureSon, euhs: Intervalle[], mots: Intervalle[], dureeSec: number): Intervalle[] {
  const colles: Intervalle[] = [];
  for (let encore = true; encore; ) {
    encore = false;
    for (const h of euhs) {
      if (colles.includes(h)) continue;
      const gardes = [...mots, ...colles].sort((a, b) => a.debutSec - b.debutSec);
      const avant = gardes.filter((g) => milieu(g) < milieu(h)).at(-1);
      const apres = gardes.find((g) => milieu(g) > milieu(h));
      const milieux = { avant: avant && milieu(avant), apres: apres && milieu(apres) };
      if (!euhColle(m, h, avant?.finSec ?? 0, apres?.debutSec ?? dureeSec, dureeSec, milieux)) continue;
      colles.push(h);
      encore = true;
    }
  }
  return colles;
}

/**
 * Deux coupes qui laissent moins de 0,4 s entre elles : la plus courte est retirée si c'est un blanc ou une hésitation.
 * Des coupes qui se touchent ne laissent aucun plan.
 */
export function sansPlanEclair(coupes: CoupeFacecam[], dureeSec: number): CoupeFacecam[] {
  const sortie = coupes.filter((c) => c.debutSec < dureeSec).sort((a, b) => a.debutSec - b.debutSec);
  const duree = (c: CoupeFacecam) => c.finSec - c.debutSec;
  for (let i = 0; i + 1 < sortie.length; ) {
    const plan = sortie[i + 1].debutSec - sortie[i].finSec;
    const k = duree(sortie[i]) <= duree(sortie[i + 1]) ? i : i + 1;
    if (plan > EPS && plan < PLAN_MIN_SEC - EPS && (sortie[k].type === "silence" || sortie[k].type === "hesitation")) {
      sortie.splice(k, 1);
      i = Math.max(0, i - 1);
    } else i++;
  }
  return sortie;
}

/**
 * Règle d'identifiant de B-07 : même type et au moins 50 % de la coupe d'aujourd'hui recouverts = même identifiant, pour
 * qu'une coupe rétablie le reste quand le rythme change.
 */
export function reprendreIdentifiants(coupes: CoupeFacecam[], dAujourdhui: CoupeFacecam[]): CoupeFacecam[] {
  const pris = new Set<string>();
  return coupes.map((c) => {
    const ancienne = dAujourdhui.find(
      (a) => !pris.has(a.id) && a.type === c.type && Math.min(a.finSec, c.finSec) - Math.max(a.debutSec, c.debutSec) >= 0.5 * (a.finSec - a.debutSec) - EPS,
    );
    if (!ancienne) return c;
    pris.add(ancienne.id);
    return { ...c, id: ancienne.id };
  });
}

/**
 * Les passes qui suivent les coupes du rythme, dans l'ordre : « euh » collés vers les doutes, respirations entières,
 * creux du son (B-07) sans entamer les marges, plans éclairs, arrondi à l'image hors des mots gardés, identifiants.
 * Sans mesure de parole : ni « euh » collé, ni creux, ni respiration. Ne modifie pas ses entrées.
 */
export function finirAuRythme(e: {
  coupes: CoupeFacecam[];
  motsGardes: MotHorodate[];
  /** Les « euh » retirés (pas les autres hésitations). */
  euhs?: Intervalle[];
  mesureSon?: MesureSon;
  /** Pauses gardées avant une phrase forte : intouchées. */
  chutes?: Intervalle[];
  dureeSec: number;
  imagesParSec: number;
  coupesDAujourdhui?: CoupeFacecam[];
}): { coupes: CoupeFacecam[]; doutes: CoupeFacecam[] } {
  const { motsGardes, dureeSec, imagesParSec } = e;
  const mesure = e.mesureSon?.parole ? e.mesureSon : undefined;
  const image = 1 / imagesParSec;
  const versLeHaut = (x: number) => arrondi(Math.ceil(x / image - 1e-4) * image);
  const versLeBas = (x: number) => (x >= dureeSec - EPS ? arrondi(dureeSec) : arrondi(Math.floor(x / image + 1e-4) * image));
  /** Les mots à ne jamais entamer : les mots gardés, et les « euh » collés qu'on laisse. */
  let intacts: Intervalle[] = motsGardes;
  const avantDe = (t: number) => intacts.filter((m) => milieu(m) < t).at(-1);
  const apresDe = (t: number) => intacts.find((m) => milieu(m) > t);
  const doutes: CoupeFacecam[] = [];
  let coupes = e.coupes;

  if (mesure) {
    const laisses: Intervalle[] = [];
    coupes = coupes.flatMap((c) => {
      if (c.type !== "hesitation") return [c];
      const dedans = (e.euhs ?? []).filter((h) => milieu(h) > c.debutSec && milieu(h) < c.finSec).sort((a, b) => a.debutSec - b.debutSec);
      const colles = euhsColles(mesure, dedans, motsGardes, dureeSec);
      if (!colles.length) return [c];
      laisses.push(...colles);
      doutes.push({ ...c, niveau: "doute", raisons: ["euh-colle"] });
      // Les « euh » collés restent entiers. Entre deux sons gardés : un « euh » isolé part, un long blanc est raccourci.
      const gardes = [...motsGardes, ...colles].sort((a, b) => a.debutSec - b.debutSec);
      return [undefined, ...gardes].flatMap((avant, i) => {
        const apres = gardes[i];
        const retires = dedans.filter((h) => !colles.includes(h) && (!avant || milieu(h) > milieu(avant)) && (!apres || milieu(h) < milieu(apres)));
        if (!retires.length && (!avant || !apres || apres.debutSec - avant.finSec <= BLANC_A_RACCOURCIR_SEC)) return [];
        const blanc =
          avant && apres
            ? coupeDuBlanc({ finAvant: avant.finSec, debutApres: apres.debutSec, retires, cibleSec: MARGE_TOTALE_SEC, seuilSilenceSec: BLANC_A_RACCOURCIR_SEC, imagesParSec })
            : { debutSec: avant ? avant.finSec + MARGES_MOT.apresSec : c.debutSec, finSec: apres ? apres.debutSec - MARGES_MOT.avantSec : c.finSec };
        if (!blanc) return [];
        const debutSec = arrondi(Math.max(c.debutSec, blanc.debutSec));
        const finSec = arrondi(Math.min(c.finSec, blanc.finSec));
        if (finSec - debutSec < image) return [];
        const type = retires.length ? ("hesitation" as const) : ("silence" as const);
        return [{ id: `${type}-${Math.round(debutSec * 100)}`, type, debutSec, finSec }];
      });
    });
    intacts = [...motsGardes, ...laisses].sort((a, b) => a.debutSec - b.debutSec);

    /** Chaque blanc entre deux mots : aucune respiration coupée en deux. */
    const entieres = (liste: CoupeFacecam[]) =>
      liste
        .map((c) => {
          const avant = avantDe(milieu(c));
          const apres = apresDe(milieu(c));
          // Marges de début et de fin de prise inchangées ; la pause d'une chute aussi.
          const motSuivant = motsGardes.find((m) => milieu(m) > milieu(c));
          if (!avant || !apres || (motSuivant && (e.chutes ?? []).some((h) => Math.abs(h.finSec - motSuivant.debutSec) < image))) return c;
          const souffles = respirations(mesure, avant.finSec, apres.debutSec).map((s) => ({ debutSec: versLeBas(s.debutSec), finSec: versLeHaut(s.finSec) }));
          const r = respirationEntiere(c, souffles, {
            min: Math.min(c.debutSec, versLeHaut(avant.finSec + MARGES_MOT.apresSec)),
            max: Math.max(c.finSec, versLeBas(apres.debutSec - MARGES_MOT.avantSec)),
          });
          if (r.debutSec === c.debutSec && r.finSec === c.finSec) return c;
          const libelle = c.libelle?.replace(/^(Blanc de )\d+,\d s$/, `$1${(r.finSec - r.debutSec).toFixed(1).replace(".", ",")} s`);
          return { ...c, ...r, ...(libelle ? { libelle } : {}) };
        })
        .filter((c) => c.finSec - c.debutSec >= image - EPS);

    // Les mots élargis de leurs marges (jusqu'à la coupe voisine au plus) bornent la passe au creux.
    const auCreux = (liste: CoupeFacecam[]) => {
      const elargis = intacts.map((m, i) => ({
        mot: String(i),
        debutSec: Math.max(m.debutSec - MARGES_MOT.avantSec, ...liste.filter((c) => c.finSec <= m.debutSec + EPS).map((c) => c.finSec), 0),
        finSec: Math.min(m.finSec + MARGES_MOT.apresSec, ...liste.filter((c) => c.debutSec >= m.finSec - EPS).map((c) => c.debutSec), dureeSec),
      }));
      const r = recalerCoupesAuCreux({ coupes: liste, mesureSon: mesure, motsGardes: elargis, dureeSec, imagesParSec });
      doutes.push(...r.doutes);
      return r.coupes;
    };
    // Respirations avant le creux (une borne au milieu d'un souffle y deviendrait un doute), puis après (son arrondi à
    // l'image peut rentrer dans un souffle).
    coupes = entieres(auCreux(entieres(coupes)));
  }

  coupes = sansPlanEclair(coupes.filter((c) => c.finSec - c.debutSec >= image - EPS), dureeSec)
    .map((c) => {
      let debutSec = versLeHaut(c.debutSec);
      let finSec = versLeBas(c.finSec);
      for (const m of intacts) {
        if (debutSec > m.debutSec + EPS && debutSec < m.finSec - EPS) debutSec = versLeHaut(m.finSec);
        if (finSec > m.debutSec + EPS && finSec < m.finSec - EPS) finSec = versLeBas(m.debutSec);
      }
      return { ...c, debutSec, finSec };
    })
    .filter((c) => c.finSec - c.debutSec >= image - EPS);

  const anciennes = e.coupesDAujourdhui ?? [];
  return { coupes: reprendreIdentifiants(coupes, anciennes), doutes: reprendreIdentifiants(doutes, anciennes) };
}
