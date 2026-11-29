import type { Metadata } from "next";
import { InterrupteurRetouchePrise } from "@/components/retouche-prise/InterrupteurRetouchePrise";
import { EnTetePage } from "@/components/ui/EnTetePage";
import { exigerSession } from "@/services/auth";
import { lireRetouchePriseActive } from "@/services/reglage-retouche-prise";

export const metadata: Metadata = { title: "Retouche de la prise" };
export const dynamic = "force-dynamic";

/** Retouche de la prise (face caméra animée) : un seul interrupteur, éteint par défaut. 0 €, aucun appel à un fournisseur. */
export default async function PageRetouchePrise() {
  await exigerSession();
  const actif = await lireRetouchePriseActive();
  return (
    <div className="mx-auto w-full max-w-xl">
      <EnTetePage titre="Retouche de la prise" />
      <p className="rounded-2xl border border-trait bg-surface-1 p-4 text-sm text-texte-doux">
        Adoucit la peau et nettoie le son de votre prise face caméra. Éteinte par défaut.
      </p>
      <div className="mt-6 rounded-2xl border border-trait p-4">
        <InterrupteurRetouchePrise actif={actif} />
      </div>
    </div>
  );
}
