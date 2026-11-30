/**
 * Une épingle (ou tout visuel) = UNE carte au calendrier. `programmerVisuel` pose une ligne « manuel / programmee » (`pub_envoi:…`) ;
 * l'envoi réel (`envoyerVisuel`) crée à son tour une Publication « zernio » (`pub-…`, avec compte et tableau) pour le même visuel et le
 * même réseau. Les deux se retrouvaient dans la grille. Fonction PURE, affichage seulement : rien n'est écrit, rien n'est supprimé.
 */
import { occupeBuffer } from "./buffer";
import type { Publication } from "./types";

type Champs = Pick<Publication, "id" | "visuelId" | "videoId" | "reseau" | "via" | "statut" | "etatEnvoi" | "idExterne" | "urlPubliee" | "retireeLe">;

/** La ligne née de `programmerVisuel` : un visuel, « manuel », « programmee », jamais confiée à un outil. */
export function estLigneDeProgrammation(p: Champs): boolean {
  return p.via === "manuel" && p.statut === "programmee" && !!p.visuelId && !p.videoId && !p.idExterne && !p.etatEnvoi && !p.urlPubliee;
}

/** Retire des publications les lignes de programmation dont l'envoi (même visuel, même réseau) existe parmi `envois`. */
export function ecarterDoublonsEnvoi<T extends Champs>(publications: readonly T[], envois: readonly Champs[]): T[] {
  const couverts = new Set(envois.filter((e) => e.via === "zernio" && !!e.visuelId && !e.retireeLe && occupeBuffer(e)).map((e) => `${e.visuelId}|${e.reseau}`));
  return publications.filter((p) => !(estLigneDeProgrammation(p) && couverts.has(`${p.visuelId}|${p.reseau}`)));
}
