/**
 * Une épingle (ou tout visuel) = UNE carte au calendrier. `programmerVisuel` pose une ligne « manuel / programmee » (`pub_envoi:…`) ;
 * l'envoi réel (`envoyerVisuel`) crée à son tour une Publication « zernio » (`pub-…`, avec compte et tableau) pour le même visuel et le
 * même réseau. Les deux se retrouvaient dans la grille. Fonction PURE, affichage seulement : rien n'est écrit, rien n'est supprimé.
 */
import type { Publication } from "./types";

type Champs = Pick<Publication, "id" | "visuelId" | "videoId" | "reseau" | "via" | "statut" | "etatEnvoi" | "idExterne" | "urlPubliee" | "retireeLe"> & { cleEnvoi?: string; rapatrieeLe?: string; date?: string };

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

/** Clé de rapprochement : visuel, réseau et jour (un même visuel à deux dates = deux cartes). */
const cleCarte = (p: Champs): string => `${p.visuelId}|${p.reseau}|${(p.date ?? "").slice(0, 10)}`;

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
  const couverts = new Set(envois.filter((e) => e.via === "zernio" && !!e.visuelId && !e.retireeLe && visibles.has(e.id)).map(cleCarte));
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
  return publications.filter((p) => {
    if (estLigneDeProgrammation(p) && couverts.has(cleCarte(p))) return false;
    if (estEnvoiVisuel(p) && meilleur.get(cleCarte(p)) !== p) return false;
    if (p.via === "zernio" && p.rapatrieeLe && !p.visuelId && !p.videoId && ((!!p.idExterne && ids.has(p.idExterne)) || (!!p.cleEnvoi && cles.has(p.cleEnvoi)))) return false;
    return true;
  });
}
