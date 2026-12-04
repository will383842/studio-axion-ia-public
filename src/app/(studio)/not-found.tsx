import type { CSSProperties } from "react";
import { Introuvable } from "@/components/annexes/Introuvable";

/** Le grand « 404 » suit l'accent : on le passe en terracotta ici (jetons), sans toucher au composant partagé. */
const TERRACOTTA = { "--accent": "var(--orange-vif)", "--sur-accent": "var(--sur-orange)" } as CSSProperties;

/** 404 dans la coquille du studio : la coquille fournit déjà le <main>. */
export default function IntrouvableStudio() {
  return (
    <div className="contents" style={TERRACOTTA}>
      <Introuvable dansLaCoquille />
    </div>
  );
}
