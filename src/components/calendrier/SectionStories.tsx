import { CIBLES_OBJECTIF_SEMAINE, objectifSemainePour, REGLAGES_CADENCE_DEFAUT, type ReglagesCadence } from "@/domaine/cadence/reglages";
import { compterSemaineParCompte, type EntreeSemaine } from "@/domaine/cadence/semaine";
import type { IdReseau } from "@/domaine/types";
import { cn } from "@/lib/cn";

/**
 * Stories Instagram et Facebook, à part des posts (décision E6). LECTURE SEULE : rien n'est créé, rien n'est envoyé.
 * Tout vient de `compterSemaineParCompte` (cadence) : « stories prévues / objectif par jour ». Une story ne compte
 * jamais dans le total des posts de la semaine, et cette section ne change rien à l'affichage des posts.
 */
export const RESEAUX_STORIES: readonly { reseau: IdReseau; nom: string; cible: string }[] = [
  { reseau: "instagram", nom: "Instagram", cible: CIBLES_OBJECTIF_SEMAINE.instagram },
  { reseau: "facebook", nom: "Facebook", cible: CIBLES_OBJECTIF_SEMAINE.facebookPage },
];

export interface JourStories {
  jour: string;
  prevues: number;
  /** Objectif de stories pour ce jour (0 : aucune story attendue). */
  objectif: number;
}

export interface LigneStories {
  reseau: IdReseau;
  nom: string;
  jours: JourStories[];
  prevues: number;
  objectif: number;
}

/** Une ligne par réseau, un compteur par jour. PUR : se contente d'appeler le comptage de la cadence. */
export function lignesStories(entrees: readonly EntreeSemaine[], jours: readonly string[], reglages: Pick<ReglagesCadence, "objectifsSemaine" | "reseaux"> = REGLAGES_CADENCE_DEFAUT): LigneStories[] {
  return RESEAUX_STORIES.map(({ reseau, nom, cible }) => {
    // Toutes les entrées du réseau sont rapportées à la cible du modèle : une ligne par réseau, pas par compte.
    const duReseau = entrees.filter((e) => e.reseau === reseau).map((e) => ({ ...e, cible }));
    const parJour = jours.map((jour): JourStories => {
      const c = compterSemaineParCompte(duReseau, { du: jour, au: jour, reglages }).find((x) => x.cible === cible);
      // Sans story ce jour-là, le compte n'apparaît pas dans le comptage : l'objectif se lit alors dans le registre.
      const objectif = (c?.objectif ?? objectifSemainePour(reglages, cible, reseau)).storiesParJour;
      return { jour, prevues: c?.stories ?? 0, objectif };
    });
    return { reseau, nom, jours: parJour, prevues: parJour.reduce((s, j) => s + j.prevues, 0), objectif: parJour.reduce((s, j) => s + j.objectif, 0) };
  });
}

const LIBELLE_JOUR = new Intl.DateTimeFormat("fr-FR", { weekday: "short", timeZone: "UTC" });
const libelleJour = (jour: string) => LIBELLE_JOUR.format(new Date(`${jour}T12:00:00Z`));

export interface ProprietesSectionStories {
  entrees: readonly EntreeSemaine[];
  /** Les 7 jours de Paris de la semaine montrée (AAAA-MM-JJ). */
  jours: readonly string[];
  reglages?: Pick<ReglagesCadence, "objectifsSemaine" | "reseaux">;
  className?: string;
}

/** Section « Stories » de la vue semaine : séparée des posts, avec « prévues sur objectif » par jour. */
export function SectionStories({ entrees, jours, reglages, className }: ProprietesSectionStories) {
  if (jours.length === 0) return null;
  const lignes = lignesStories(entrees, jours, reglages);
  return (
    <section aria-labelledby="titre-stories" data-section-stories className={cn("mt-4 rounded-xl border border-trait bg-surface-1 px-3 py-2 text-sm text-texte", className)}>
      <h2 id="titre-stories" className="font-bold">
        Stories
      </h2>
      <p className="text-xs text-texte-doux">Comptées à part. Simple repère : rien ne part.</p>
      <ul className="mt-1 space-y-1">
        {lignes.map((l) => (
          <li key={l.reseau} data-stories-reseau={l.reseau} className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <span className="w-24 font-bold">{l.nom}</span>
            {l.objectif > 0 && (
              <ul className="flex gap-1" aria-label={`Par jour, ${l.nom}`}>
                {l.jours.map((j) => {
                  const fait = j.objectif > 0 && j.prevues >= j.objectif;
                  return (
                    <li
                      key={j.jour}
                      data-stories-jour={j.jour}
                      data-fait={fait ? "oui" : "non"}
                      className={cn("flex size-6 items-center justify-center rounded-md border text-[11px] font-bold tabular-nums", fait ? "border-accent bg-accent text-sur-accent" : j.objectif === 0 ? "border-dashed border-trait text-texte-faible" : "border-trait-fort text-texte-doux")}
                    >
                      <span className="sr-only">{`${libelleJour(j.jour)} ${j.prevues} sur ${j.objectif}`}</span>
                      <span aria-hidden="true">{fait ? "✓" : libelleJour(j.jour).charAt(0).toUpperCase()}</span>
                    </li>
                  );
                })}
              </ul>
            )}
            <span className="ml-auto text-xs font-bold tabular-nums" data-stories-total>
              {l.objectif === 0 ? `${l.prevues} ${l.prevues > 1 ? "stories prévues" : "story prévue"}, aucun objectif` : `${l.prevues}/${l.objectif}`}
              {l.objectif > 0 && <span className="sr-only">{` ${l.objectif > 1 ? "stories prévues" : "story prévue"} cette semaine`}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
