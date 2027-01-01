/**
 * CALAGE DE LA FACE CAMÉRA : quel modèle demander à `studio-aligneur`. Pur.
 * `actuel` (défaut) = la demande d'aujourd'hui, sans champ de plus. `libre` et `sans` ne partent que si le conteneur
 * annonce savoir les lire : un ancien conteneur ignorerait le champ et chargerait le modèle en service en silence.
 */
import type { CommandeFabrication } from "@/domaine/types";
import type { DemandeAlignement, FournisseurAlignement } from "@/fournisseurs/types";

export type ModeleCalage = NonNullable<DemandeAlignement["modele"]>;

/** Ce que les services brancheront (`ServicesFacecam.calage`). */
export interface ServicesCalage {
  /** Réglage `facecam.unifie`. */
  unifie: () => Promise<boolean>;
  /** Le conteneur annonce la capacité `aligner.modele`. */
  disponible: () => Promise<boolean>;
}

// Champ `coupes.aligneur` du style figé. Forme locale tant que `StylesResolus` ne porte pas le style verrouillé.
type StylesAvecCalage = { styleVerrouille?: { coupes?: { aligneur?: unknown } } };

/** Parcours unifié : `actuel` devient `sans` (le modèle en service n'autorise pas l'usage commercial). */
export function modeleDemande(c: Pick<CommandeFabrication, "styles">, unifie: boolean): ModeleCalage {
  const choisi = (c.styles as StylesAvecCalage | undefined)?.styleVerrouille?.coupes?.aligneur;
  if (choisi === "libre" || choisi === "sans") return choisi;
  return unifie ? "sans" : "actuel";
}

/** "actuel" : la MÊME demande. Sinon : ajoute `modele`, et refuse si le conteneur ne sait pas le lire. */
export function aligneurAvecModele(f: FournisseurAlignement, modele: () => Promise<ModeleCalage>, disponible: () => Promise<boolean>): FournisseurAlignement {
  return {
    ...f,
    async soumettre(demande) {
      const choisi = await modele();
      if (choisi === "actuel") return f.soumettre(demande);
      // La chaîne attrape cette erreur : mots de la transcription, avertissement de calage, vidéo livrée.
      if (!(await disponible())) throw new Error("Le conteneur de calage ne sait pas encore choisir son modèle.");
      await f.soumettre({ ...demande, modele: choisi });
    },
    suivre: (idAlignement) => f.suivre(idAlignement),
  };
}

/** L'aligneur à donner à la chaîne. Services absents : parcours non unifié, et aucun conteneur réputé capable. */
export function alignementFacecam(f: FournisseurAlignement, c: Pick<CommandeFabrication, "styles">, services?: ServicesCalage): FournisseurAlignement {
  return aligneurAvecModele(
    f,
    async () => modeleDemande(c, services ? await services.unifie() : false),
    async () => (services ? services.disponible() : false),
  );
}
