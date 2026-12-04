import type { CSSProperties } from "react";
import { Introuvable } from "@/components/annexes/Introuvable";

/** Le grand « 404 » suit l'accent : on le passe en terracotta ici (jetons), sans toucher au composant partagé. */
const TERRACOTTA = { "--accent": "var(--orange-vif)", "--sur-accent": "var(--sur-orange)" } as CSSProperties;

/** 404 soignée (B.8 #19), hors de la coquille du studio. */
export default function PageIntrouvable() {
  return (
    <div className="contents" style={TERRACOTTA}>
      <Introuvable />
    </div>
  );
}
