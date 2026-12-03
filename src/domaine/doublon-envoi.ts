/**
 * Une épingle (ou tout visuel) = UNE carte au calendrier. `programmerVisuel` pose une ligne « manuel / programmee » (`pub_envoi:…`) ;
 * l'envoi réel (`envoyerVisuel`) crée à son tour une Publication « zernio » (`pub-…`, avec compte et tableau) pour le même visuel et le
 * même réseau. Les deux se retrouvaient dans la grille. Fonction PURE, affichage seulement : rien n'est écrit, rien n'est supprimé.
 */
import { cleJour } from "@/lib/dates";
import type { Publication } from "./types";

type Champs = Pick<Publication, "id" | "visuelId" | "videoId" | "reseau" | "via" | "statut" | "etatEnvoi" | "idExterne" | "urlPubliee" | "retireeLe"> & { canalId?: string; cleEnvoi?: string; rapatrieeLe?: string; date?: string };

/** La ligne née de `programmerVisuel` : un visuel, « manuel », « programmee » (ou « publiee » : Zernio a confirmé, le suivi la passe en publiée), jamais confiée à un outil. */
export function estLigneDeProgrammation(p: Champs): boolean {
  return p.via === "manuel" && (p.statut === "programmee" || p.statut === "publiee") && !!p.visuelId && !p.videoId && !p.idExterne && !p.etatEnvoi && !p.urlPubliee;
}

/** Rang d'un envoi Zernio : 0 = envoyé (idExterne), 1 = à vérifier ou en cours, 2 = refusé, échec ou autre. */
function rangEnvoi(e: Champs): number {
  if (e.etatEnvoi === "envoye" && !!e.idExterne) return 0;
  if (e.etatEnvoi === "a-verifier" || e.etatEnvoi === "en-cours") return 1;
  return 2;
}

/** Jour de Paris (comme le calendrier) ; vide si pas de date. */
const jourDe = (p: Champs): string => (p.date ? cleJour(p.date) : "");
/** Écart en jours (jours de Paris) entre deux lignes ; infini si une date manque. */
const ecartJours = (x: Champs, y: Champs): number => {
  const a = Date.parse(`${jourDe(x)}T00:00:00Z`);
  const b = Date.parse(`${jourDe(y)}T00:00:00Z`);
  return Number.isNaN(a) || Number.isNaN(b) ? Infinity : Math.abs(a - b) / 86400000;
};
/** Visuel et réseau (rapprochement d'une ligne de programmation avec un envoi). */
const cleVisuel = (p: Champs): string => `${p.visuelId}|${p.reseau}`;
/** Clé du tri entre envois Zernio : visuel, réseau, tableau et jour de Paris. */
const cleCarte = (p: Champs): string => `${cleVisuel(p)}|${p.canalId ?? ""}|${jourDe(p)}`;

const estEnvoiVisuel = (e: Champs): boolean => e.via === "zernio" && !!e.visuelId && !e.retireeLe && !e.rapatrieeLe;

/**
 * Retire les lignes de programmation dont l'envoi Zernio non retiré existe parmi `envois` ET figure lui-même dans `publications`
 * (donc visible dans la plage affichée : une seule carte, celle de Zernio). Un envoi hors plage ou non affiché ne couvre rien :
 * sinon la carte locale disparaîtrait sans remplacement.
 * Parmi les envois visibles d'un même visuel et réseau, un seul reste (l'envoyé d'abord, puis à vérifier, puis refusé).
 * Une ligne rapatriée du même `idExterne` ou de la même `cleEnvoi` qu'une ligne visible non rapatriée est écartée aussi.
 */
export function ecarterDoublonsEnvoi<T extends Champs>(publications: readonly T[], envois: readonly Champs[]): T[] {
  const visibles = new Set(publications.map((p) => p.id));
  const bs = envois.filter((e) => e.via === "zernio" && !!e.visuelId && !e.retireeLe && visibles.has(e.id));
  // Chaque ligne A ne couvre qu'un seul B : d'abord le même jour (Paris), puis, à défaut, un B libre du même visuel et réseau à 7 jours au plus.
  const lignesA = publications.filter(estLigneDeProgrammation).sort((x, y) => Date.parse(x.date ?? "") - Date.parse(y.date ?? "") || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  const utilises = new Set<Champs>();
  const couvertes = new Set<T>();
  const apparier = (memeJour: boolean) => {
    for (const a of lignesA) {
      if (couvertes.has(a)) continue;
      const b = bs.find((e) => !utilises.has(e) && cleVisuel(e) === cleVisuel(a) && (memeJour ? jourDe(e) === jourDe(a) : ecartJours(e, a) <= 7));
      if (b) { utilises.add(b); couvertes.add(a); }
    }
  };
  apparier(true);
  apparier(false);
  const meilleur = new Map<string, T>();
  for (const p of publications) {
    if (!estEnvoiVisuel(p)) continue;
    const k = cleCarte(p);
    const m = meilleur.get(k);
    if (!m || rangEnvoi(p) < rangEnvoi(m)) meilleur.set(k, p);
  }
  const ids = new Set<string>();
  const cles = new Set<string>();
  for (const p of publications) {
    if (p.rapatrieeLe) continue;
    if (p.idExterne) ids.add(p.idExterne);
    if (p.cleEnvoi) cles.add(p.cleEnvoi);
  }
  // Un même post du diffuseur (même idExterne, réseau et compte) lu deux fois sous deux identifiants rapatriés = une seule carte (la première dans l'ordre alphabétique des identifiants). Sans compte (`canalId`) on ne peut pas affirmer que c'est le même : aucune fusion.
  const premiers = new Map<string, T>();
  for (const p of [...publications].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))) {
    if (!p.rapatrieeLe || !p.idExterne || !p.canalId) continue;
    const k = `${p.idExterne}|${p.reseau}|${p.canalId ?? ""}`;
    if (!premiers.has(k)) premiers.set(k, p);
  }
  return publications.filter((p) => {
    if (couvertes.has(p)) return false;
    if (p.rapatrieeLe && p.idExterne && p.canalId && premiers.get(`${p.idExterne}|${p.reseau}|${p.canalId ?? ""}`) !== p) return false;
    if (estEnvoiVisuel(p)) {
      const m = meilleur.get(cleCarte(p));
      if (m && m !== p && !(rangEnvoi(p) === 0 && p.idExterne !== m.idExterne)) return false;
    }
    if (p.via === "zernio" && p.rapatrieeLe && !p.visuelId && !p.videoId && ((!!p.idExterne && ids.has(p.idExterne)) || (!!p.cleEnvoi && cles.has(p.cleEnvoi)))) return false;
    return true;
  });
}

/**
 * Vrai si un envoi Zernio utile (non retiré, ni refusé ni absent) du même visuel et réseau tombe à 7 jours au plus (jours de Paris)
 * de la ligne : même fenêtre que `ecarterDoublonsEnvoi`. Sert à l'affichage « Manquée » seulement.
 */
export function envoiProcheConnu(ligne: Champs, envois: readonly Champs[]): boolean {
  return envois.some((e) => e.via === "zernio" && !!e.visuelId && !e.retireeLe && e.etatEnvoi !== "refuse" && e.etatEnvoi !== "absent" && cleVisuel(e) === cleVisuel(ligne) && ecartJours(e, ligne) <= 7);
}
