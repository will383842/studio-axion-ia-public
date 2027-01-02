/**
 * S-14-b : PORTE UNIQUE du chat de retouche — le seul endroit d'où le chat se pose sur la fiche d'une vidéo.
 * ÉTEINTE (défaut) : le réglage `retoucheChat.porteUnique` n'est lu QU'UNE fois, par le routeur S-14-a (`choisirPorte`), et
 * n'ouvre que sur `true` exactement ; tant qu'il est absent, `false`, `"true"`, `1` ou illisible, le rendu est EXACTEMENT
 * celui d'aujourd'hui (`RetoucheChatGenerateur`), et le réglage propre au générateur décide comme avant.
 * ALLUMÉE : la porte du format est rendue — les portes à générateur (plan de scènes, film du tutoriel, démo) passent par le
 * chat du générateur, qui garde SON réglage `retoucheChat.*` (cette porte n'en allume aucun) ; un format sans chat affiche la
 * phrase simple du routeur ; tableau animé, cas concret et monteur ne rendent RIEN (leur chat viendra par leur propre écran :
 * aucune devinette, aucun composant inventé ici). Aucun montant, aucun appel à Claude, 0 €.
 */
import { RetoucheChatGenerateur } from "@/components/retouche-chat/RetoucheChatGenerateur";
import { lireParametre } from "@/services/_commun";
import type { LireReglage } from "@/services/retouche-chat/generateurs";
import { CLE_REGLAGE_PORTE_UNIQUE, choisirPorte } from "@/services/retouche-chat/routeur";

export async function PorteUniqueChat({ videoId, formatId, versionId, cache = false }: { videoId: string; formatId: string; versionId?: string; cache?: boolean }) {
  // X-43 : la fiche garde un seul chat ; rien n'est lu ni rendu ici.
  if (cache) return null;
  // Une seule lecture de réglage, par le routeur (S-14-a) : il ne lit QUE la clé de la porte, lue ici sans détour, avec son
  // défaut éteint. Le jugement « seul `true` exact ouvre » reste dans `porteUniqueActive` (routeur.ts), jamais recopié.
  const lireLaPorte: LireReglage = () => lireParametre<unknown>(CLE_REGLAGE_PORTE_UNIQUE, false);
  const choix = await choisirPorte(formatId, lireLaPorte);
  const version = versionId ? { versionId } : {};
  // Éteinte : les portes d'aujourd'hui, à l'identique.
  if (choix.mode === "portes-actuelles") return await RetoucheChatGenerateur({ videoId, formatId, ...version });
  // Format sans chat : la phrase simple du routeur, jamais de devinette.
  if (choix.route.porte === "aucune") return <p className="text-sm text-texte-doux">{choix.route.phrase}</p>;
  // Porte à générateur : le chat du générateur, avec son propre réglage (rien n'est allumé par cette porte).
  if ("generateur" in choix.route) return await RetoucheChatGenerateur({ videoId, formatId: choix.route.generateur, ...version });
  // Tableau animé, cas concret, monteur : leur porte existe, leur chat se posera sur leur propre écran (S-14-c et suites).
  return null;
}
