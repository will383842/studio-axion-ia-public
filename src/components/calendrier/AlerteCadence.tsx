import { Icone } from "@/components/ui/Icone";
import { alertesObjectifs, avertissementsCreneau, type ReglagesCadence, type TypeContenuCadence } from "@/domaine/cadence/reglages";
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

export interface ProprietesAlerteCadence {
  entrees: readonly EntreeCarte[];
  reglages: ReglagesCadence;
  /** Nombre d'avertissements listés avant « et N autres » (défaut 4). */
  maximum?: number;
  className?: string;
}

/** Avertissements de cadence, discrets. Rien n'est rendu s'il n'y a rien à signaler ; rien n'est jamais bloqué. */
export function AlerteCadence({ entrees, reglages, maximum = 4, className }: ProprietesAlerteCadence) {
  const tous = avertissementsCadence(entrees, reglages);
  if (tous.length === 0) return null;
  const montres = tous.slice(0, Math.max(1, maximum));
  const reste = tous.length - montres.length;
  return (
    <div role="status" data-alerte-cadence className={cn("rounded-xl border border-ambre/30 bg-ambre-doux px-3 py-2 text-sm text-texte", className)}>
      <p className="flex items-center gap-1.5 font-bold text-ambre">
        <Icone nom="attention" size={15} />
        Cadence
      </p>
      <p className="text-xs text-texte-doux">Ces publications s&apos;écartent de la cadence conseillée. Rien n&apos;est bloqué : vous restez libre de publier ainsi.</p>
      <ul className="mt-1 space-y-0.5 text-xs">
        {montres.map((a) => (
          <li key={a.cle}>{a.message}</li>
        ))}
        {reste > 0 && <li>{reste === 1 ? "et 1 autre avertissement" : `et ${reste} autres avertissements`}</li>}
      </ul>
    </div>
  );
}
