"use server";

/** B-11a : adresse d'écoute du son léger. Rappelée sans limite (adresse neuve à chaque fois) ; ne rafraîchit rien. */
import { essayer, type Resultat } from "@/services/_commun";
import { adresseSonLeger, type SonLeger } from "@/services/son-leger-facecam";

export async function adresseSonLegerAction(videoId: string): Promise<Resultat<SonLeger | null>> {
  return essayer(() => adresseSonLeger(videoId));
}
