/**
 * COMPTAGE D'UNE SEMAINE PAR COMPTE (PUR : aucune écriture, aucun réseau, aucune horloge système).
 * Le comptage se fait sur une fenêtre de jours donnée par l'appelant (« du » … « au », jours de Paris inclus), et
 * chaque compte (cible du calendrier) est rapporté à SON objectif du registre (`objectifsSemaine`).
 *
 * Deux décisions de Will :
 *  - E6 : les stories sont comptées À PART des posts. Une story ne remplit JAMAIS le total hebdomadaire des posts
 *    (`posts`), même le jour où elle part : elle a son propre compteur (`stories`), rapporté à `storiesParJour` de
 *    l'objectif du compte. Elle ne consomme donc ni le minimum ni le maximum de posts de la semaine.
 *  - E7 : un post rapatrié de Buffer compte comme un post NORMAL dans les objectifs de la semaine. Le comptage ne
 *    regarde donc jamais la source d'une entrée : ni `sourceDe` ni `sourceSure` ne sont appelés, ils refuseraient
 *    justement une publication rapatriée (née chez le diffuseur, sans vidéo ni visuel du Studio). Le nombre de
 *    posts rapatriés est rendu à part (`rapatries`), sans jamais être retiré de `posts`.
 *
 * Rien n'est bloquant ici : on rend des comptes et ce qui manque, jamais un refus.
 */
import { estRapatriee, type DateIso, type IdReseau, type ViaPublication } from "@/domaine/types";
import type { TypeContenuUsine } from "@/domaine/usine";
import { REGLAGES_CADENCE_DEFAUT, objectifSemainePour, type ObjectifSemaine, type ReglagesCadence } from "./reglages";

/** Genre d'une entrée pour le comptage : une story ne compte jamais comme un post (décision E6). */
export type GenreSemaine = "post" | "story";

/** Une entrée de la semaine à compter : ce que le calendrier sait d'une publication, rien de plus. */
export interface EntreeSemaine {
  id: string;
  /** Cible du calendrier (le compte) : c'est elle qui porte l'objectif. */
  cible: string;
  reseau: IdReseau;
  /** Jour de Paris, « AAAA-MM-JJ ». */
  jour: string;
  /** « story » : comptée à part. Absent : le genre se lit sur `origineUsine` (voir `genreSemaine`). */
  genre?: GenreSemaine;
  /** Marque « story » d'une `Publication` : vrai fait une story (même effet que `genre: "story"`). */
  story?: boolean;
  /** Type de contenu déclaré par l'usine : « story » fait une story, tout le reste un post. */
  origineUsine?: { typeContenu?: TypeContenuUsine };
  /** « idee » et « archive » ne comptent pas (même définition que les manques du calendrier) ; tout le reste compte. */
  statut?: string;
  /* --- RAP : mêmes champs que `Publication`, pour un post repris du diffuseur (décision E7) --- */
  via?: ViaPublication;
  rapatrieeLe?: DateIso;
  videoId?: string;
  visuelId?: string;
  /** RAP · `metadata.origine` lu chez le diffuseur : « import-buffer » = post venu de l'ancien outil. */
  origineDiffuseur?: "import-buffer" | "studio" | "externe";
}

/** Entrée de la semaine tirée d'une publication du calendrier : la marque `story` y passe, sinon la section Stories reste à 0. */
export function entreeSemaineDepuisPublication(p: { id: string; canalId?: string; reseau: IdReseau; date: string; statut: string; story?: boolean }, cleJour: (date: string) => string): EntreeSemaine {
  return { id: p.id, cible: p.canalId ?? p.reseau, reseau: p.reseau, jour: cleJour(p.date), statut: p.statut, ...(p.story === true ? { genre: "story" as const } : {}) };
}

/** Fenêtre comptée : premier et dernier jour INCLUS, « AAAA-MM-JJ » (jour de Paris). */
export interface OptionsSemaine {
  du: string;
  au: string;
  /** Registre des objectifs par compte ; absent : les valeurs de départ. */
  reglages?: Pick<ReglagesCadence, "objectifsSemaine" | "reseaux">;
}

/** Ce qu'un compte a publié sur la fenêtre, et ce qui lui manque pour son objectif. */
export interface CompteSemaine {
  cible: string;
  /** Posts de la semaine. Un post rapatrié de Buffer y compte comme un post normal (décision E7). */
  posts: number;
  /** Dont posts rapatriés de Buffer : comptés dans `posts`, jamais retirés du total (décision E7). */
  rapatries: number;
  /** Stories de la semaine, comptées à part : jamais dans `posts` (décision E6). */
  stories: number;
  objectif: ObjectifSemaine;
  /** Posts qui manquent pour atteindre `minParSemaine` (0 : le minimum est atteint). */
  manquants: number;
  /** Stories qui manquent sur la fenêtre (`storiesParJour` × nombre de jours ; 0 : l'objectif est atteint). */
  storiesManquantes: number;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MS_JOUR = 86_400_000;
/** Une idée n'est pas encore planifiée, une archive est retirée : ni l'une ni l'autre ne remplit un objectif. */
const IGNOREES = new Set(["idee", "archive"]);

/** Genre d'une entrée : « story » seulement si elle est déclarée telle (`genre`, sinon `origineUsine.typeContenu`). */
export function genreSemaine(e: Pick<EntreeSemaine, "genre" | "origineUsine" | "story">): GenreSemaine {
  if (e.genre) return e.genre;
  if (e.story === true) return "story";
  return e.origineUsine?.typeContenu === "story" ? "story" : "post";
}

/**
 * Vrai pour un post rapatrié de Buffer : repris du diffuseur (`estRapatriee`), ou marqué « import-buffer » à la
 * relecture chez le diffuseur. Dans les deux cas il compte comme un post normal (décision E7).
 * `via` absent est présenté « manuel » à `estRapatriee` (qui l'exige) : sans `via`, un post n'est jamais rapatrié.
 */
export function estRapatrieeDeBuffer(e: EntreeSemaine): boolean {
  return estRapatriee({ via: e.via ?? "manuel", rapatrieeLe: e.rapatrieeLe, videoId: e.videoId, visuelId: e.visuelId }) || e.origineDiffuseur === "import-buffer";
}

/** Nombre de jours d'une fenêtre [du, au] incluse ; 0 si un jour est illisible ou si la fenêtre est à l'envers. */
function joursDeLaFenetre(du: unknown, au: unknown): number {
  if (typeof du !== "string" || typeof au !== "string" || !DATE.test(du) || !DATE.test(au) || au < du) return 0;
  return Math.round((Date.parse(`${au}T00:00:00Z`) - Date.parse(`${du}T00:00:00Z`)) / MS_JOUR) + 1;
}

/**
 * Comptes de la semaine, un par compte (cible) ayant au moins un post ou une story comptés, triés par cible.
 * Les entrées hors fenêtre, sans cible, ou au statut « idee » / « archive » sont ignorées. Fenêtre illisible ou à
 * l'envers : aucun compte (comme les manques du calendrier, qui ne rendent alors aucune alerte).
 */
export function compterSemaineParCompte(entrees: readonly EntreeSemaine[], options: OptionsSemaine): CompteSemaine[] {
  const jours = joursDeLaFenetre(options?.du, options?.au);
  if (jours === 0) return [];
  const { du, au } = options;
  const parCible = new Map<string, { reseau: IdReseau; posts: number; rapatries: number; stories: number }>();
  for (const e of Array.isArray(entrees) ? entrees : []) {
    if (!e || typeof e !== "object") continue;
    if (IGNOREES.has(e.statut ?? "")) continue;
    const cible = typeof e.cible === "string" ? e.cible.trim() : "";
    if (!cible || typeof e.jour !== "string" || !DATE.test(e.jour) || e.jour < du || e.jour > au) continue;
    const c = parCible.get(cible) ?? { reseau: e.reseau, posts: 0, rapatries: 0, stories: 0 };
    if (genreSemaine(e) === "story") {
      c.stories++; // décision E6 : la story a son propre compteur, elle ne touche pas à `posts`
    } else {
      c.posts++; // décision E7 : un post rapatrié compte ici comme n'importe quel autre post
      if (estRapatrieeDeBuffer(e)) c.rapatries++;
    }
    parCible.set(cible, c);
  }
  const reglages = options.reglages ?? REGLAGES_CADENCE_DEFAUT;
  const out: CompteSemaine[] = [];
  for (const [cible, c] of parCible) {
    const objectif = objectifSemainePour(reglages, cible, c.reseau);
    out.push({
      cible,
      posts: c.posts,
      rapatries: c.rapatries,
      stories: c.stories,
      objectif,
      manquants: Math.max(0, objectif.minParSemaine - c.posts),
      storiesManquantes: Math.max(0, objectif.storiesParJour * jours - c.stories),
    });
  }
  return out.sort((a, b) => a.cible.localeCompare(b.cible));
}
