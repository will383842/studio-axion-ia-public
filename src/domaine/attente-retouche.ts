/** D-25b : combien une retouche prend d'habitude. PUR. */
const GARDEES = 5;
const MINIMUM = 3;

/** Médiane des cinq dernières retouches sans reprise après panne ; moins de trois : on ne dit rien. */
export function attenteHabituelle(retouches: readonly { debuteLe?: string; termineLe?: string; reprise?: unknown; reprisApresPanne?: boolean }[]): string | null {
  const secondes = retouches
    .flatMap((r) => {
      const fin = Date.parse(r.termineLe ?? "");
      const sec = (fin - Date.parse(r.debuteLe ?? "")) / 1000;
      return !r.reprise && !r.reprisApresPanne && sec >= 0 ? [{ fin, sec }] : [];
    })
    .sort((a, b) => b.fin - a.fin)
    .slice(0, GARDEES)
    .map((r) => r.sec)
    .sort((a, b) => a - b);
  if (secondes.length < MINIMUM) return null;
  const milieu = secondes.length >> 1;
  const mediane = secondes.length % 2 ? secondes[milieu] : (secondes[milieu - 1] + secondes[milieu]) / 2;
  if (mediane < 60) return "D'habitude : moins d'une minute.";
  const minutes = Math.round(mediane / 60);
  return `D'habitude : environ ${minutes} minute${minutes > 1 ? "s" : ""}.`;
}
