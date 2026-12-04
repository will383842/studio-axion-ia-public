"use server";

/**
 * Actions du calendrier. Chaque action commence par exigerSession() : sans session, rien n'est lu ni écrit.
 * Rien ne part d'ici : ces actions n'appellent jamais l'outil de publication et ne valident rien.
 * Ce fichier ne garde que les deux actions de la fiche ; chaque autre geste du calendrier a son fichier dans actions/.
 * Les règles (clé, verrou, saisie) sont celles de la fiche (FicheEntree.tsx) ; le stockage est dans services/calendrier-fiche.ts.
 */
import { revalidatePath } from "next/cache";
import { PHRASES_VERROU, lireCleFiche, verifierSaisie, verrouFiche, type EntreeFiche, type FicheEnregistree, type SaisieFiche } from "@/components/calendrier/FicheEntree";
import { premierCommentairePermis } from "@/domaine/calendrier/import-manuel";
import type { ReseauDeclinaison } from "@/domaine/types";
import { cleJour } from "@/lib/dates";
import { exigerSession } from "@/services/auth";
import { controlerProgrammation } from "@/services/controle-programmation";
import { prixInterditDansEpingle } from "@/services/prix-epingle";
import { chargerFiche, ecrireStockageFiche } from "@/services/calendrier-fiche";
import { creerVerrou, depots, ErreurStudio, essayer, sousVerrou, type Resultat } from "@/services/_commun";
import { niveauDiffuseurDuCreneau, refusModificationCreneau } from "@/services/garde-creneau-diffuseur";
import { modifierTexteProgrammeAction } from "./actions/deplacer";

/** Une fiche à la fois : entre la relecture de l'entrée et l'écriture, rien d'autre ne passe par ici. Toujours pris AVANT `sousVerrou`, jamais l'inverse. */
const unALaFois = creerVerrou();

/** Lit la fiche d'une entrée (clé d'une carte : « creneau:<id>|<réseau> » ou « publication:<id>|<réseau> »). */
export async function lireFicheEntreeAction(cle: string): Promise<Resultat<EntreeFiche>> {
  await exigerSession();
  return essayer(async () => (await chargerFiche(cle)).entree);
}

/** Empreinte courte de l'état de départ ET du contenu visé : la clé de rejeu de l'action déléguée. Un retour à un texte déjà écrit autrefois (A, B, A, B) est une nouvelle demande, pas un rejeu. */
function cleDeRejeu(depart: string, texte: string, premierCommentaire: string | undefined): string {
  let h = 5381;
  for (const c of `${depart}>${texte}|${premierCommentaire ?? ""}`) h = ((h * 33) ^ c.codePointAt(0)!) >>> 0;
  return `f${h.toString(36)}`;
}

/**
 * TC1 · Entrée de CRÉNEAU : le texte et le premier commentaire s'écrivent dans `c.textes[réseau]`, la seule chose que l'envoi lit.
 * Rien n'est plus rangé dans le réglage `calendrier.fiche.<clé>` (l'envoi ne le lit pas : un texte corrigé là ne serait jamais parti).
 * - créneau « validé » : le service du texte programmé (`modifierTexteProgrammeAction`) écrit `c.textes`, retire le brouillon chez le
 *   diffuseur s'il existe et repasse l'entrée « à valider » (plus de trace de validation) ;
 * - créneau pas encore validé : ce service ne le prend pas (il ne connaît que « validé » et « programmé ») ; le texte s'écrit donc
 *   directement dans `c.textes[réseau]`, sans changer le statut (rien n'est validé, il n'y a rien à dévalider).
 */
async function enregistrerCreneau(cle: string, saisie: SaisieFiche): Promise<FicheEnregistree> {
  const lecture = await sousVerrou(async () => {
    const fiche = await chargerFiche(cle);
    if (fiche.source.origine !== "creneau") throw new ErreurStudio("FICHE_INTROUVABLE", "Cette publication est introuvable dans le calendrier. Rechargez la page.");
    const verrou = verrouFiche(fiche.entree, cleJour(new Date()));
    if (verrou) throw new ErreurStudio("FICHE_VERROUILLEE", PHRASES_VERROU[verrou]);
    const verifiee = verifierSaisie(saisie, fiche.cle.reseau);
    if (!verifiee.ok) throw new ErreurStudio("FICHE_FORMAT", verifiee.message);
    const { reseau } = fiche.cle;
    if (verifiee.saisie.premierCommentaire && !premierCommentairePermis(reseau, fiche.source.creneau.story === true ? "story" : "fil")) {
      throw new ErreurStudio("FICHE_FORMAT", "Ce réseau ne transmet pas de premier commentaire : retirez-le, puis enregistrez.");
    }
    // L5-02d : un créneau déjà confié au diffuseur ne change pas de texte en silence (le post partirait avec l'ancien).
    const refusGarde = refusModificationCreneau(await niveauDiffuseurDuCreneau(fiche.source.creneau.id), "texte");
    if (refusGarde) throw new ErreurStudio("FICHE_VERROUILLEE", refusGarde);
    return { creneau: fiche.source.creneau, reseau, saisie: verifiee.saisie };
  });
  const { creneau, reseau } = lecture;
  const avant = creneau.textes?.[reseau] ?? { texte: "", premierCommentaire: "" };
  const apres = { texte: lecture.saisie.texte, premierCommentaire: lecture.saisie.premierCommentaire ?? avant.premierCommentaire };
  const rendu = { cle, texte: apres.texte, premierCommentaire: apres.premierCommentaire || null };
  if (apres.texte === avant.texte && apres.premierCommentaire === avant.premierCommentaire) return { ...rendu, modifie: false, aRevalider: false };

  if (creneau.statut === "valide") {
    const r = await modifierTexteProgrammeAction(cle, { texte: apres.texte, premierCommentaire: apres.premierCommentaire, cleFormulaire: cleDeRejeu(`${creneau.decalages}|${avant.texte}|${avant.premierCommentaire}`, apres.texte, apres.premierCommentaire) });
    if (!r.ok) throw new ErreurStudio("FICHE_VERROUILLEE", r.message);
    // Jamais « Enregistré » sans l'avoir vérifié : le texte du créneau doit être celui demandé (un rejeu ne doit pas masquer une perte).
    const relu = await depots().creneauxEditoriaux.obtenir(creneau.id);
    const lu = relu?.textes?.[reseau];
    if (!lu || lu.texte !== apres.texte || (lu.premierCommentaire ?? "") !== apres.premierCommentaire) {
      throw new ErreurStudio("FICHE_VERROUILLEE", "Le texte n'a pas été enregistré : l'entrée a changé entre-temps. Rechargez la page, puis réessayez.");
    }
    return { ...rendu, modifie: true, aRevalider: true };
  }

  await sousVerrou(async () => {
    // Relu sous le verrou d'écriture : un créneau devenu « validé » entre-temps n'est pas écrit par ce chemin.
    const c = await depots().creneauxEditoriaux.obtenir(creneau.id);
    if (!c || c.statut === "valide" || c.statut === "programme" || c.statut === "publie") throw new ErreurStudio("FICHE_VERROUILLEE", PHRASES_VERROU.etat);
    const refusGarde = refusModificationCreneau(await niveauDiffuseurDuCreneau(c.id), "texte");
    if (refusGarde) throw new ErreurStudio("FICHE_VERROUILLEE", refusGarde);
    // Mêmes contrôles par réseau que le chemin « validé » : un texte que le réseau refuserait ne s'écrit pas.
    const controle = controlerProgrammation({ reseau: reseau as ReseauDeclinaison, texte: apres.texte, commentaire: apres.premierCommentaire, auteur: "will" });
    if (controle.bloque) throw new ErreurStudio("FICHE_FORMAT", controle.avertissements[0] ?? "Ce texte ne respecte pas les règles du réseau.");
    if (reseau === "pinterest" && (await prixInterditDansEpingle(c.id, apres.texte))) throw new ErreurStudio("FICHE_FORMAT", "Un prix ne peut pas figurer dans une épingle : retirez-le, puis enregistrez.");
    await depots().creneauxEditoriaux.enregistrer({ ...c, textes: { ...(c.textes ?? {}), [reseau]: { ...(c.textes?.[reseau] ?? {}), ...apres } } });
  });
  return { ...rendu, modifie: true, aRevalider: false };
}

/**
 * Enregistre le texte et le premier commentaire d'une entrée, tant que rien n'est envoyé. Refusé pour une entrée
 * publiée, passée (jour de Paris), programmée ou déjà confiée. Le statut ne change pas, sauf pour une entrée déjà
 * validée dont le contenu change : elle repasse « à valider » (une validation ne vaut que pour ce qui a été lu).
 */
export async function enregistrerFicheEntreeAction(cle: string, saisie: SaisieFiche): Promise<Resultat<FicheEnregistree>> {
  await exigerSession();
  return essayer(() =>
    unALaFois(async () => {
      if (lireCleFiche(cle)?.origine === "creneau") {
        const rendu = await enregistrerCreneau(cle, saisie);
        if (rendu.modifie) revalidatePath("/calendrier");
        return rendu;
      }
      // Le verrou global couvre la relecture, la garde et l'écriture ; le rafraîchissement de la page reste HORS du verrou.
      const rendu = await sousVerrou(async () => {
        const fiche = await chargerFiche(cle);
        const verrou = verrouFiche(fiche.entree, cleJour(new Date()));
        if (verrou) throw new ErreurStudio("FICHE_VERROUILLEE", PHRASES_VERROU[verrou]);
        const verifiee = verifierSaisie(saisie, fiche.cle.reseau);
        if (!verifiee.ok) throw new ErreurStudio("FICHE_FORMAT", verifiee.message);

        const avant = { texte: fiche.entree.texte, premierCommentaire: fiche.entree.premierCommentaire ?? "" };
        const apres = { texte: verifiee.saisie.texte, premierCommentaire: verifiee.saisie.premierCommentaire ?? avant.premierCommentaire };
        const rendu = { cle: fiche.cle.cle, texte: apres.texte, premierCommentaire: apres.premierCommentaire || null };
        if (apres.texte === avant.texte && apres.premierCommentaire === avant.premierCommentaire) return { ...rendu, modifie: false, aRevalider: false };

        // Ici : une publication seulement (un créneau est pris en charge plus haut, par enregistrerCreneau).
        if (fiche.source.origine !== "publication") throw new ErreurStudio("FICHE_VERROUILLEE", PHRASES_VERROU.etat);
        if (apres.texte !== avant.texte) await depots().publications.modifier(fiche.source.publication.id, { texte: apres.texte });
        await ecrireStockageFiche(fiche.cle, { premierCommentaire: apres.premierCommentaire });
        const aRevalider = false;
        return { ...rendu, modifie: true, aRevalider };
      });
      if (rendu.modifie) revalidatePath("/calendrier");
      return rendu;
    }),
  );
}
