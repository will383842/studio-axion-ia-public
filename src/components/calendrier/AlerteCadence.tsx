import { Icone } from "@/components/ui/Icone";
import { alertesObjectifs, avertissementsCreneau, nomReseauCadence, type ReglagesCadence, type TypeContenuCadence } from "@/domaine/cadence/reglages";
import { cn } from "@/lib/cn";
import { heureLisible, trierEntrees, type EntreeCarte, type TypeContenu } from "./CarteEntreeCalendrier";

/**
 * C2b2 · avertissements de cadence de la semaine affichée : créneaux (quota du jour, écart entre deux créneaux, heure
 * hors des heures proposées) et objectifs de contenu non atteints. TOUJOURS des avertissements : rien n'est bloqué,
 * rien n'est retiré, rien n'est refusé. Tout est calculé par les fonctions pures de `@/domaine/cadence/reglages`.
 */
export interface AvertissementCadence {
  /** Unique dans la liste (carte ou type d'objectif, plus le message). */
  cle: string;
  message: string;
}

/** Les trois types de contenu qui portent un objectif de cadence (l'image et l'épingle n'en portent aucun). */
const estTypeObjectif = (type: TypeContenu): type is TypeContenuCadence => type === "video" || type === "carrousel" || type === "infographie";

/** Créneau « AAAA-MM-JJTHH:MM » (heure de Paris) d'une carte ; null quand l'heure manque ou est illisible. */
export function creneauDe(entree: Pick<EntreeCarte, "jour" | "heure">): string | null {
  const heure = heureLisible(entree.heure);
  return heure ? `${entree.jour}T${heure}` : null;
}

/**
 * Avertissements de créneau de la semaine, dans l'ordre du calendrier : chaque carte est comparée aux créneaux DÉJÀ
 * posés du même réseau, comme si elle arrivait après eux. Un créneau fautif donne donc un seul avertissement (le
 * deuxième de la journée dit « 2e créneau le même jour », le troisième « 3e… »), jamais deux fois le même.
 * Une carte sans heure lisible n'est pas vérifiée : sans heure, il n'y a pas de créneau à juger. PUR.
 */
export function avertissementsSemaine(entrees: readonly EntreeCarte[], reglages: ReglagesCadence): AvertissementCadence[] {
  const out: AvertissementCadence[] = [];
  const poses = new Map<string, string[]>();
  for (const e of trierEntrees(entrees)) {
    const creneau = creneauDe(e);
    if (!creneau) continue;
    const avant = poses.get(e.reseau) ?? [];
    for (const message of avertissementsCreneau(reglages, e.reseau, creneau, avant)) out.push({ cle: `${e.cle}|${message}`, message });
    poses.set(e.reseau, [...avant, creneau]);
  }
  return out;
}

/** Nombre de publications de la semaine par type de contenu à objectif ; les cartes « image » (épingles) n'en portent aucun. PUR. */
export function produitsParType(entrees: readonly EntreeCarte[]): Record<TypeContenuCadence, number> {
  const out: Record<TypeContenuCadence, number> = { video: 0, carrousel: 0, infographie: 0 };
  for (const e of entrees) if (estTypeObjectif(e.type)) out[e.type] += 1;
  return out;
}

/**
 * Alertes d'objectifs de contenu sur la période affichée, jamais bloquantes. Le calendrier montre une semaine : les
 * objectifs « par jour » sont donc comparés au total de la semaine. Comme une alerte ne sort que SOUS l'objectif, ce
 * total ne peut que taire une alerte, jamais en inventer une. PUR.
 */
export function alertesObjectifsSemaine(entrees: readonly EntreeCarte[], reglages: ReglagesCadence): AvertissementCadence[] {
  return alertesObjectifs(reglages.objectifs, produitsParType(entrees)).map((a) => ({ cle: `objectif|${a.type}`, message: a.message }));
}

/** Tous les avertissements de cadence de la semaine : les créneaux d'abord, puis les objectifs. PUR. */
export function avertissementsCadence(entrees: readonly EntreeCarte[], reglages: ReglagesCadence): AvertissementCadence[] {
  return [...avertissementsSemaine(entrees, reglages), ...alertesObjectifsSemaine(entrees, reglages)];
}

/** Écarts d'un réseau, regroupés : publications hors des heures conseillées (par heure), trop nombreuses ou trop proches. */
export interface EcartsReseau {
  reseau: EntreeCarte["reseau"];
  nom: string;
  /** Heures posées hors des heures conseillées, avec le nombre de publications à chacune. */
  horsHeures: { heure: string; nombre: number }[];
  /** Heures conseillées du réseau (vide : aucune imposée). */
  heuresConseillees: string[];
  /** Publications au-delà du quota du jour ou trop proches d'une autre. */
  autres: number;
  /** Nombre d'avertissements du réseau (la somme des lignes ci-dessus). */
  total: number;
}

/**
 * Mêmes écarts que `avertissementsSemaine`, mais regroupés PAR RÉSEAU pour l'affichage compact. Ne change pas le calcul :
 * chaque avertissement vient de `avertissementsCreneau`, seul son classement (hors heures, quota, écart) est fait ici. PUR.
 */
export function ecartsParReseau(entrees: readonly EntreeCarte[], reglages: ReglagesCadence): EcartsReseau[] {
  const groupes = new Map<string, EcartsReseau>();
  const poses = new Map<string, string[]>();
  for (const e of trierEntrees(entrees)) {
    const creneau = creneauDe(e);
    if (!creneau) continue;
    const avant = poses.get(e.reseau) ?? [];
    const messages = avertissementsCreneau(reglages, e.reseau, creneau, avant);
    poses.set(e.reseau, [...avant, creneau]);
    if (messages.length === 0) continue;
    const g = groupes.get(e.reseau) ?? { reseau: e.reseau, nom: nomReseauCadence(e.reseau), horsHeures: [], heuresConseillees: [...reglages.reseaux[e.reseau].heures], autres: 0, total: 0 };
    for (const m of messages) {
      g.total += 1;
      if (m.includes("n'est pas une des heures proposées")) {
        const heure = creneau.slice(11, 16);
        const ligne = g.horsHeures.find((h) => h.heure === heure);
        if (ligne) ligne.nombre += 1;
        else g.horsHeures.push({ heure, nombre: 1 });
      } else g.autres += 1;
    }
    groupes.set(e.reseau, g);
  }
  return [...groupes.values()];
}

const pluriel = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;
const listeFrancaise = (l: readonly string[]) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} et ${l[l.length - 1]}` : (l[0] ?? ""));

/** « 3 publications à 12:30, heures conseillées 09:00 et 18:00 » (+ les écarts de quota ou de proximité, s'il y en a). */
export function phraseEcartsReseau(g: EcartsReseau): string {
  const parties: string[] = [];
  if (g.horsHeures.length > 0) {
    const nb = g.horsHeures.reduce((t, h) => t + h.nombre, 0);
    const conseil = g.heuresConseillees.length > 0 ? `, heures conseillées ${listeFrancaise(g.heuresConseillees)}` : "";
    parties.push(`${pluriel(nb, "publication", "publications")} à ${listeFrancaise(g.horsHeures.map((h) => h.heure))}${conseil}`);
  }
  if (g.autres > 0) parties.push(`${pluriel(g.autres, "publication", "publications")} trop nombreuses ou trop rapprochées`);
  return parties.join(" ; ");
}

export interface ProprietesAlerteCadence {
  entrees: readonly EntreeCarte[];
  reglages: ReglagesCadence;
  className?: string;
}

/**
 * Pastille discrète « N horaires hors cadence » ; un clic (details/summary natif, sans JavaScript client) déplie la liste
 * groupée par réseau, puis les objectifs non atteints. Rien n'est rendu sans écart ; rien n'est jamais bloqué.
 */
export function AlerteCadence({ entrees, reglages, className }: ProprietesAlerteCadence) {
  const tous = avertissementsCadence(entrees, reglages);
  if (tous.length === 0) return null;
  const groupes = ecartsParReseau(entrees, reglages);
  const objectifs = alertesObjectifsSemaine(entrees, reglages);
  const seulementHoraires = objectifs.length === 0 && groupes.every((g) => g.autres === 0);
  const libelle = seulementHoraires ? pluriel(tous.length, "horaire hors cadence", "horaires hors cadence") : pluriel(tous.length, "écart de cadence", "écarts de cadence");
  return (
    <details data-alerte-cadence className={cn("group min-w-0 max-w-full open:basis-full", className)}>
      <summary className="inline-flex max-w-full cursor-pointer list-none items-center gap-1.5 rounded-full border border-ambre/20 bg-ambre-doux/50 px-2.5 py-1 text-xs font-semibold text-ambre hover:bg-ambre-doux [&::-webkit-details-marker]:hidden">
        <Icone nom="horloge" size={13} />
        <span className="min-w-0 truncate">{libelle}</span>
      </summary>
      <div role="status" className="mt-1.5 min-w-0 rounded-xl border border-trait bg-surface-1 px-3 py-2 text-xs text-texte">
        <p className="text-texte-doux">Rien n&apos;est bloqué : vous restez libre de publier ainsi.</p>
        <ul className="mt-1 space-y-0.5">
          {groupes.map((g) => (
            <li key={g.reseau} className="min-w-0 break-words">
              <span className="font-bold">{g.nom}</span> · {phraseEcartsReseau(g)}
            </li>
          ))}
          {objectifs.map((a) => (
            <li key={a.cle} className="min-w-0 break-words">{a.message}</li>
          ))}
        </ul>
      </div>
    </details>
  );
}
