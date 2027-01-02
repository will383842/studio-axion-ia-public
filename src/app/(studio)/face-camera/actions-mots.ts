"use server";

/** X-36 : « Mes mots ». La session est vérifiée par le service. */
import { essayer, type Resultat } from "@/services/_commun";
import { ajouterMot, retirerMot } from "@/services/vos-mots";
import { rafraichirFaceCamera } from "./rafraichir";

async function changer(f: () => Promise<{ mot: string }[]>): Promise<Resultat<string[]>> {
  const r = await essayer(async () => (await f()).map((x) => x.mot));
  if (r.ok) rafraichirFaceCamera();
  return r;
}

export async function ajouterMotAction(mot: string): Promise<Resultat<string[]>> {
  return changer(() => ajouterMot(mot));
}

export async function retirerMotAction(mot: string): Promise<Resultat<string[]>> {
  return changer(() => retirerMot(mot));
}
