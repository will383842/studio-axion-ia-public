/** Lecture du réglage `formats.masques` (fiche A-14a). Une panne ou une valeur abîmée ne masque rien. */
import "server-only";
import { lireFormatsMasques } from "@/domaine/formats-masques";
import { lireReglageFacecam } from "./reglages-facecam";

export async function formatsMasquesParReglage(): Promise<string[]> {
  try {
    const brut = await lireReglageFacecam("formats.masques");
    const masques = lireFormatsMasques(brut);
    if (!Array.isArray(brut) || brut.length !== masques.length) console.warn("Réglage formats.masques : valeur ignorée en tout ou partie.");
    return masques;
  } catch {
    console.warn("Réglage formats.masques illisible : aucun format masqué.");
    return [];
  }
}
