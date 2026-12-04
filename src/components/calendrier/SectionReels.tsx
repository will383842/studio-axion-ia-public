import type { IdReseau } from "@/domaine/types";
import { cn } from "@/lib/cn";

/**
 * Reels Instagram et Facebook, à part des autres posts (vue semaine). LECTURE SEULE : rien ne se crée, rien ne part.
 * Reçoit seulement les entrées déjà reconnues comme Reels (voir `estReel`) ; sans Reel dans la semaine, rien n'est rendu.
 */
export const RESEAUX_REELS: readonly { reseau: IdReseau; nom: string }[] = [
  { reseau: "instagram", nom: "Instagram" },
  { reseau: "facebook", nom: "Facebook" },
];

export interface EntreeReel {
  cle: string;
  reseau: string;
  /** Jour de Paris, AAAA-MM-JJ. */
  jour: string;
  titre?: string;
}

export interface LigneReels {
  reseau: IdReseau;
  nom: string;
  total: number;
  jours: { jour: string; nombre: number }[];
}

/** Une ligne par réseau, un nombre par jour de la semaine ; les jours sans Reel sont omis. PUR. */
export function lignesReels(entrees: readonly EntreeReel[], jours: readonly string[]): LigneReels[] {
  return RESEAUX_REELS.map(({ reseau, nom }) => {
    const duReseau = entrees.filter((e) => e.reseau === reseau && jours.includes(e.jour));
    const parJour = jours.map((jour) => ({ jour, nombre: duReseau.filter((e) => e.jour === jour).length })).filter((j) => j.nombre > 0);
    return { reseau, nom, total: duReseau.length, jours: parJour };
  });
}

const LIBELLE_JOUR = new Intl.DateTimeFormat("fr-FR", { weekday: "short", timeZone: "UTC" });
const libelleJour = (jour: string) => LIBELLE_JOUR.format(new Date(`${jour}T12:00:00Z`));

export function SectionReels({ entrees, jours, className }: { entrees: readonly EntreeReel[]; jours: readonly string[]; className?: string }) {
  const lignes = lignesReels(entrees, jours);
  if (jours.length === 0 || lignes.every((l) => l.total === 0)) return null;
  return (
    <section aria-labelledby="titre-reels" data-section-reels className={cn("mt-4 rounded-xl border border-trait bg-surface-1 px-3 py-2 text-sm text-texte", className)}>
      <h2 id="titre-reels" className="font-bold">
        Reels
      </h2>
      <p className="text-xs text-texte-doux">Vidéos verticales (9:16) d&apos;Instagram et de Facebook, comptées à part. Ici, rien ne se crée et rien ne part : c&apos;est un repère.</p>
      <ul className="mt-1 space-y-1">
        {lignes
          .filter((l) => l.total > 0)
          .map((l) => (
            <li key={l.reseau} data-reels-reseau={l.reseau} className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <span className="w-24 font-bold">{l.nom}</span>
              <span className="text-xs tabular-nums" data-reels-total>
                {l.total === 1 ? "1 Reel prévu cette semaine" : `${l.total} Reels prévus cette semaine`}
              </span>
              <ul className="flex flex-wrap gap-2 text-xs tabular-nums text-texte-doux">
                {l.jours.map((j) => (
                  <li key={j.jour} data-reels-jour={j.jour}>
                    {libelleJour(j.jour)} {j.nombre}
                  </li>
                ))}
              </ul>
            </li>
          ))}
      </ul>
    </section>
  );
}
