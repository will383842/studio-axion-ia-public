/**
 * FRISE DU PARCOURS « FACE CAMÉRA » (D-17) : les six étapes, celle en cours marquée. Une étape n'est un lien que si la
 * page en donne l'adresse. Les étapes passent à la ligne au téléphone (aucun défilement horizontal).
 * Couleurs du contrat d'écran seulement (`docs/facecam/CONTRAT-ECRAN.md`) : ivoire, encre, mocha.
 */
import Link from "next/link";
import { ETAPES_PARCOURS, type EtapeParcours } from "@/domaine/facecam-parcours";
import { cn } from "@/lib/cn";

const FOCUS = "focus-visible:outline-[3px] focus-visible:outline-[#2A2520]";

export function FriseParcours({ nom, courante, liens = {} }: { nom: string; courante: EtapeParcours; liens?: Partial<Record<EtapeParcours, string>> }) {
  return (
    <nav aria-label="Étapes du parcours" className="mx-auto mb-6 max-w-3xl rounded-2xl border border-[#2A2520]/20 bg-[#FAF8F3] p-3 text-[#14100E]">
      <p className="mb-2 break-words text-sm font-semibold">{nom}</p>
      <ol className="flex flex-wrap gap-2">
        {ETAPES_PARCOURS.map((e, i) => {
          const ici = e.id === courante;
          const href = liens[e.id];
          const classe = cn(
            "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm",
            ici ? "border-[#2A2520] bg-[#2A2520] font-semibold text-[#FAF8F3]" : "border-[#2A2520]/30",
          );
          const contenu = (
            <>
              <span aria-hidden>{i + 1}.</span>
              {e.libelle}
            </>
          );
          return (
            <li key={e.id}>
              {href && !ici ? (
                <Link href={href} className={cn(classe, FOCUS, "underline underline-offset-4")}>
                  {contenu}
                </Link>
              ) : (
                <span className={classe} aria-current={ici ? "step" : undefined}>
                  {contenu}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
