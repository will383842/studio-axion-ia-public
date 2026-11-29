"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { definirRetouchePriseActiveAction } from "@/app/(studio)/retouche-prise/actions";
import { Interrupteur } from "@/components/ui/Interrupteur";
import { notifier } from "@/components/ui/Toast";

export const DETAIL_RETOUCHE_PRISE = "Adoucit la peau et nettoie le son de votre prise face caméra.";

export function InterrupteurRetouchePrise({ actif }: { actif: boolean }) {
  const router = useRouter();
  const [valeur, setValeur] = useState(actif);
  const [enCours, demarrer] = useTransition();

  function changer(v: boolean) {
    const avant = valeur;
    setValeur(v);
    demarrer(async () => {
      let r;
      try {
        r = await definirRetouchePriseActiveAction(v);
      } catch {
        setValeur(avant);
        notifier.erreur("Le choix n'a pas été enregistré. Réessayez.");
        return;
      }
      if (!r.ok) {
        setValeur(avant);
        notifier.erreur(r.message);
        return;
      }
      notifier.succes(v ? "Allumée" : "Éteinte");
      router.refresh();
    });
  }

  return <Interrupteur libelle="Retouche de la prise (face caméra animée)" detail={DETAIL_RETOUCHE_PRISE} coche={valeur} desactive={enCours} onChange={changer} />;
}
