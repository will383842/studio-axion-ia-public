import type { Metadata } from "next";
import type { PriseEssai } from "@/components/retouche-prise/EssaiRetouche";
import { EssaiRetouche } from "@/components/retouche-prise/EssaiRetouche";
import { EnTetePage } from "@/components/ui/EnTetePage";
import { depots } from "@/services/_commun";
import { exigerSession } from "@/services/auth";
import { estPriseVideoFA } from "@/services/facecam-animee";

export const metadata: Metadata = { title: "Tester la retouche" };
export const dynamic = "force-dynamic";

/** Nombre de prises proposées à l'essai (les plus récentes). */
const PRISES_MAX_ESSAI = 20;

/** Les 20 prises vidéo les plus récentes, de la plus récente à la plus ancienne. */
async function prisesEssai(): Promise<PriseEssai[]> {
  return (await depots().fichiers.lister((f) => estPriseVideoFA(f)))
    .sort((a, b) => (b.creeLe ?? "").localeCompare(a.creeLe ?? ""))
    .slice(0, PRISES_MAX_ESSAI)
    .map((f) => ({ id: f.id, nom: f.nom }));
}

/**
 * P-12B pièce B : « Tester la retouche ». Session exigée. Rien ne part sans un clic sur « Tester ».
 * La page ne fait qu'afficher les prises : la retouche d'essai reste ÉTEINTE dans la chaîne existante.
 */
export default async function PageEssaiRetouche() {
  await exigerSession();
  const prises = await prisesEssai();
  return (
    <div className="mx-auto w-full max-w-2xl">
      <EnTetePage titre="Tester la retouche" />
      <p className="rounded-2xl border border-trait bg-surface-1 p-4 text-sm text-texte-doux">
        Essayez la retouche d&apos;image sur une de vos prises : la prise d&apos;origine n&apos;est jamais modifiée, la retouche est déposée à côté.
      </p>
      {prises.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-trait p-4 text-sm text-texte-doux">Aucune prise vidéo pour le moment.</p>
      ) : (
        <div className="mt-6">
          <EssaiRetouche prises={prises} />
        </div>
      )}
    </div>
  );
}
