/**
 * Fiche X-36 : enveloppe du fournisseur face caméra. Seule la demande `transcrire` change, et seulement quand la liste
 * rendue n'est pas vide (réglage éteint : vide). Une lecture en panne laisse partir la demande d'aujourd'hui.
 */
import { glossaireAvecVosMots } from "@/domaine/vos-mots";
import type { DemandeFacecam, FournisseurFacecam, RouteFacecam } from "@/fournisseurs/facecam";

/** `lire` rend vos mots, le plus récent d'abord. */
export function facecamAvecVosMots(facecam: FournisseurFacecam, lire: () => Promise<string[]>): FournisseurFacecam {
  async function completer(demande: DemandeFacecam): Promise<DemandeFacecam> {
    try {
      const mots = await lire();
      if (!mots.length) return demande;
      const parametres = demande.parametres as { glossaire?: string[] } | undefined;
      const glossaire = glossaireAvecVosMots(parametres?.glossaire ?? [], mots.map((mot) => ({ mot, ajouteLe: "" })));
      return { ...demande, parametres: { ...demande.parametres, glossaire } };
    } catch {
      console.warn("[facecam] votre liste de mots est illisible : transcription avec le glossaire maison seul.");
      return demande;
    }
  }
  return {
    ...facecam,
    soumettre: async <R extends RouteFacecam>(route: R, demande: DemandeFacecam) =>
      facecam.soumettre(route, route === "transcrire" ? await completer(demande) : demande),
  };
}
