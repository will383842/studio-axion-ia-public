/**
 * X-43 : les demandes de l'ancien chat, en lecture, de la plus ancienne à la plus récente. Aucun bouton, aucun champ :
 * rien n'est copié, déplacé ni effacé. Rien à montrer : rien ne s'affiche.
 */
import type { PropositionModification } from "@/services/modifications";

/** `avecMonteur` : « Mon monteur » est à l'écran (la vue de la vidéo existe). */
export function AnciennesDemandes({ historique, avecMonteur = false }: { historique: PropositionModification[]; avecMonteur?: boolean }) {
  if (!historique.length) return null;
  const dans_l_ordre = [...historique].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <section aria-label="Anciennes demandes" className="rounded-carte border border-trait bg-surface-1 p-4">
      <p className="mb-3 text-sm text-texte-doux">Ces demandes datent de l&apos;ancien chat.</p>
      <ol className="space-y-3">
        {dans_l_ordre.map((p) => (
          <li key={p.id} className="space-y-2">
            <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-accent-doux px-3 py-2 text-[15px] text-texte">{p.demande}</p>
            <div className="max-w-[92%] rounded-2xl rounded-bl-md border border-trait bg-surface-2 px-3 py-2.5">
              <p className="text-[15px] text-texte">{p.resume}</p>
              {(p.statut === "proposee" || p.statut === "en-cours") && <p className="mt-1 text-sm text-texte-doux">N&apos;a pas été lancée.{avecMonteur && " Redites-la à votre monteur."}</p>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
