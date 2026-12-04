"use client";

/**
 * Cloche de l'en-tête (ARCHITECTURE §1 : propriété du développeur C).
 * Le panneau vit dans components/notifications ; ce fichier garde l'import de la coquille inchangé.
 * La pastille du nombre suit l'accent : on le passe en terracotta ici (jetons), sans bleu.
 */
import type { CSSProperties } from "react";
import { ClocheNotifications } from "@/components/notifications/ClocheNotifications";

const TERRACOTTA = { "--accent": "var(--orange-vif)", "--sur-accent": "var(--sur-orange)" } as CSSProperties;

export function Cloche({ nonLuesInitial }: { nonLuesInitial: number }) {
  return (
    <span className="contents" style={TERRACOTTA}>
      <ClocheNotifications nonLuesInitial={nonLuesInitial} />
    </span>
  );
}
