"use server";

/**
 * CAL-23 (écrite EN AVANCE, attend RC-08a) : déplacer ou modifier le texte d'une publication DÉJÀ PROGRAMMÉE.
 * Chaque action commence par exigerSession(). Rien ne part d'ici : aucun fournisseur n'est importé ; le service fait « annuler puis recréer »
 * (retrait confirmé, nouvelle clé d'envoi) ou, tant que le retrait n'est pas branché, un déplacement local marqué « à vérifier ».
 * Un changement de texte exige un nouveau clic Valider : l'entrée repasse « À valider ».
 */
import { revalidatePath } from "next/cache";
import { lireCleFiche } from "@/components/calendrier/FicheEntree";
import { contientPrix } from "@/domaine/epingles/prix";
import { depots, essayer, ErreurStudio, sousVerrou, type Resultat } from "@/services/_commun";
import { exigerSession } from "@/services/auth";
import { CODES_RETRAIT } from "@/services/retirer-programmation";
import { CODES_DEPLACEMENT, modifierTexteProgrammeServeur, type ResultatDeplacement } from "@/services/deplacer-programmation";
import { creneauDeLaCarteServeur, deplacerCarteServeur, messageAvecAvertissement, retirerCarteServeur } from "@/services/carte-calendrier-creneau";

const NON_DEPLACABLE = "Seule une publication programmée d'un créneau se déplace d'ici.";
const CLE_FORMULAIRE = /^[A-Za-z0-9_-]{1,64}$/;
const PRIX_INTERDIT = "prix interdit";

/**
 * Épingle Pinterest : le titre, la description et le texte alternatif ne portent jamais de prix. La description est
 * celle qui vient d'être saisie ; le titre et le texte alternatif sont relus sur le visuel de l'épingle.
 */
async function prixInterditDansEpingle(creneauId: string, description: string): Promise<boolean> {
  const creneau = await depots().creneauxEditoriaux.obtenir(creneauId);
  const visuel = creneau?.visuelId ? await depots().visuels.obtenir(creneau.visuelId) : null;
  const epingle = visuel?.famille === "epingle" ? visuel.epingle : undefined;
  return [description, epingle?.titre, epingle?.texteAlternatif].some((t) => typeof t === "string" && contientPrix(t));
}

/**
 * Le créneau d'une carte : celui de la clé « creneau: », ou celui relié à une carte « publication: » (épingle, carrousel programmé :
 * ligne `pub_<clé>` ou Publication confiée à Zernio). Sans créneau relié : null.
 */
async function creneauDeLaCle(cle: string): Promise<string | null> {
  const k = lireCleFiche(cle);
  if (k?.origine === "creneau") return k.id;
  if (k?.origine === "publication") return creneauDeLaCarteServeur(k.id, k.reseau);
  return null;
}

/** Ce que l'écran reçoit : la phrase à afficher et si la page doit se rafraîchir. */
export interface DonneesDeplacement {
  creneauId: string;
  message: string;
}

function conclure(r: ResultatDeplacement & { avertissement?: string }): DonneesDeplacement {
  if (!r.ok) {
    if (r.ecritures) revalidatePath("/calendrier"); // retrait partiel ou retour dans « À placer » : l'écran doit refléter ce qui a bougé
    throw new ErreurStudio(CODES_DEPLACEMENT[r.etat], r.message);
  }
  revalidatePath("/calendrier");
  return { creneauId: r.creneauId, message: messageAvecAvertissement(r) };
}

/** Déplace une publication programmée au jour choisi (l'heure de Paris de chaque réseau est gardée). */
export async function deplacerProgrammationAction(cle: string, nouveauJour: string, cleFormulaire: string): Promise<Resultat<DonneesDeplacement>> {
  await exigerSession();
  return essayer(() =>
    sousVerrou(async () => {
      if (typeof cleFormulaire !== "string" || !CLE_FORMULAIRE.test(cleFormulaire)) throw new ErreurStudio("DEPLACEMENT_REFUSE", "Rechargez la page, puis réessayez.");
      const creneauId = await creneauDeLaCle(cle);
      if (!creneauId) throw new ErreurStudio("DEPLACEMENT_REFUSE", NON_DEPLACABLE);
      // Retrait chez Zernio puis nouvelle date ; les cartes du calendrier suivent (aucune carte fantôme à l'ancienne date).
      return conclure(await deplacerCarteServeur({ creneauId, nouveauJour, cle: cleFormulaire }));
    }),
  );
}

export interface SaisieTexteProgramme {
  texte: string;
  premierCommentaire?: string;
  cleFormulaire: string;
}

/**
 * Change le texte (ou le premier commentaire) d'une publication programmée. La session est celle du fondateur : l'auteur est « will », donc
 * l'entrée repasse « À valider » et attend son clic Valider (qui réécrit la date de validation).
 */
export async function modifierTexteProgrammeAction(cle: string, saisie: SaisieTexteProgramme): Promise<Resultat<DonneesDeplacement>> {
  await exigerSession();
  return essayer(() =>
    sousVerrou(async () => {
      const k = lireCleFiche(cle);
      if (k?.origine !== "creneau") throw new ErreurStudio("DEPLACEMENT_REFUSE", NON_DEPLACABLE);
      if (typeof saisie?.cleFormulaire !== "string" || !CLE_FORMULAIRE.test(saisie.cleFormulaire)) throw new ErreurStudio("DEPLACEMENT_REFUSE", "Rechargez la page, puis réessayez.");
      if (k.reseau === "pinterest" && (await prixInterditDansEpingle(k.id, typeof saisie.texte === "string" ? saisie.texte : ""))) throw new ErreurStudio("DEPLACEMENT_REFUSE", PRIX_INTERDIT);
      return conclure(await modifierTexteProgrammeServeur({ creneauId: k.id, reseau: k.reseau, texte: saisie.texte, premierCommentaire: saisie.premierCommentaire, auteur: "will", cle: saisie.cleFormulaire }));
    }),
  );
}

/**
 * Adaptateur pour le formulaire de la fiche (`texteProgrammeModifiable`) : lit `cle`, `texte`, `premierCommentaire`. La clé de rejeu vient du
 * contenu envoyé : le même envoi rejoué ne refait rien, un autre contenu est une nouvelle demande. L'hôte affiche le refus (`erreur`).
 * Aucun hôte ne passe encore `texteProgrammeModifiable` : l'écran est livré ÉTEINT, il sera branché par une fiche dédiée après CAL-22.
 */
export async function modifierTexteProgrammeDepuisFormulaire(formulaire: FormData): Promise<Resultat<DonneesDeplacement>> {
  await exigerSession();
  const lire = (nom: string): string | undefined => {
    const v = formulaire.get(nom);
    return typeof v === "string" ? v : undefined;
  };
  const cle = lire("cle") ?? "";
  const texte = lire("texte") ?? "";
  const premierCommentaire = lire("premierCommentaire");
  let h = 5381;
  for (const c of `${cle}|${texte}|${premierCommentaire ?? ""}`) h = ((h * 33) ^ c.codePointAt(0)!) >>> 0;
  return modifierTexteProgrammeAction(cle, { texte, ...(premierCommentaire !== undefined ? { premierCommentaire } : {}), cleFormulaire: `f${h.toString(36)}` });
}

/**
 * « Retirer » une publication programmée depuis l'aperçu (CAL-23). Même service et mêmes codes que `retirerProgrammationAction` (CAL-22) ;
 * seule différence : au SUCCÈS elle ne rafraîchit pas la page. Sinon le créneau archivé sortirait du calendrier, l'aperçu se fermerait et
 * emporterait le message et le bouton « Annuler » (10 secondes) : l'écran rafraîchit lui-même, à la fin du délai ou à la fermeture.
 * Un retrait partiel (écritures déjà faites) rafraîchit tout de suite, comme CAL-22.
 */
export async function retirerProgrammationDepuisApercuAction(cle: string, confirmation: string): Promise<Resultat<{ creneauId: string; annulableJusquA: string; message: string }>> {
  await exigerSession();
  return essayer(() =>
    sousVerrou(async () => {
      if (confirmation !== "retirer") throw new ErreurStudio("RETRAIT_A_CONFIRMER", "Confirmez d'abord le retrait.");
      const creneauId = await creneauDeLaCle(cle);
      if (!creneauId) throw new ErreurStudio("RETRAIT_REFUSE", "Seule une publication programmée d'un créneau se retire d'ici.");
      // Retrait chez Zernio puis du calendrier ; les cartes de ce créneau disparaissent avec lui.
      const r = await retirerCarteServeur(creneauId);
      if (!r.ok) {
        if (r.ecritures) revalidatePath("/calendrier");
        throw new ErreurStudio(CODES_RETRAIT[r.etat], r.message);
      }
      return { creneauId: r.creneauId, annulableJusquA: r.annulableJusquA, message: messageAvecAvertissement(r) };
    }),
  );
}
