import { alertesReel, type DescriptionReel } from "@/domaine/calendrier/reels";

/** Avertissement de format d'un Reel (pas 9:16, durée hors limites). Informatif : rien n'est bloqué. Rien à dire : rien n'est rendu. */
export function AlerteReel({ description }: { description: DescriptionReel }) {
  const phrases = alertesReel(description);
  if (phrases.length === 0) return null;
  return (
    <ul aria-label="Format d'un Reel" data-alerte-reel className="space-y-1 text-xs">
      {phrases.map((p) => (
        <li key={p} className="text-ambre">
          {p}
        </li>
      ))}
    </ul>
  );
}
