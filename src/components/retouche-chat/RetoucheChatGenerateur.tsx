import type { PlanValide } from "@/briques/plan-scenes/schema";
import { ChatRetouche } from "@/components/retouche-chat/ChatRetouche";
import { estGenerateurRetouche } from "@/services/retouche-chat/generateurs";
import { portsGenerateurStudio, retoucheChatActifServeur } from "@/services/retouche-chat/generateurs-studio";
import { lireParametre } from "@/services/_commun";

/**
 * CHAT DE RETOUCHE D'UN GÉNÉRATEUR (lot R3) — posé sur l'écran résultat d'Avocat, d'Image → vidéo et de Facecam animée.
 * Réglage `retoucheChat.*` : la face caméra animée et la démo sont allumées par défaut, les autres restent éteints.
 */
export async function RetoucheChatGenerateur({ videoId, formatId, versionId }: { videoId: string; formatId: string; versionId?: string }) {
  if (!estGenerateurRetouche(formatId) || !(await retoucheChatActifServeur(formatId))) return null;
  // ALLUMER-PAYANTS-b-v1 (R1-09) : « coller des opérations » ALLUMÉ par défaut ; `false` écrit l'éteint, une lecture en échec = éteint.
  let coller: { plan: PlanValide } | undefined;
  if ((await lireParametre<unknown>("retoucheChat.coller", true).catch(() => false)) === true) {
    const version = await portsGenerateurStudio(formatId).lireVersionChoisie(videoId).catch(() => null);
    if (version?.plan) coller = { plan: version.plan };
  }
  return (
    <section aria-labelledby={`retoucher-${videoId}`} className="space-y-3">
      <h2 id={`retoucher-${videoId}`} className="text-xs font-bold uppercase tracking-wider text-texte-faible">
        Retoucher par message
      </h2>
      <ChatRetouche videoId={videoId} generateur={formatId} {...(versionId ? { versionInitialeId: versionId } : {})} {...(coller ? { coller } : {})} />
    </section>
  );
}
