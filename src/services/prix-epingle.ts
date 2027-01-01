/**
 * Épingle Pinterest : le titre, la description et le texte alternatif ne portent jamais de prix. La description est
 * celle qui vient d'être saisie ; le titre et le texte alternatif sont relus sur le visuel de l'épingle.
 * Partagé par le chemin « programmé » (actions/deplacer.ts) et le chemin « pas encore validé » de la fiche (actions.ts).
 */
import { contientPrix } from "@/domaine/epingles/prix";
import { depots } from "@/services/_commun";

export async function prixInterditDansEpingle(creneauId: string, description: string): Promise<boolean> {
  const creneau = await depots().creneauxEditoriaux.obtenir(creneauId);
  const visuel = creneau?.visuelId ? await depots().visuels.obtenir(creneau.visuelId) : null;
  const epingle = visuel?.famille === "epingle" ? visuel.epingle : undefined;
  return [description, epingle?.titre, epingle?.texteAlternatif].some((t) => typeof t === "string" && contientPrix(t));
}
