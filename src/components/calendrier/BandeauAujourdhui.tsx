import Link from "next/link";
import { cn } from "@/lib/cn";
import { libelleJour } from "./BarreVue";
import { jourLisible, type EntreeCarte } from "./CarteEntreeCalendrier";
import { publicationsComptees } from "./compteurs-publications";

/** Adresse de la vue Jour d'aujourd'hui (jour de Paris AAAA-MM-JJ). */
export function lienJournee(aujourdhui: string): string {
  return `/calendrier?vue=jour&date=${aujourdhui}`;
}

/** Publications du jour de Paris donné, comptées comme partout dans le calendrier (`nombreDePublications`) et, parmi elles, celles à valider. */
export function compterAujourdhui(entrees: readonly Pick<EntreeCarte, "jour" | "etat">[], aujourdhui: string): { total: number; aValider: number } {
  const duJour = publicationsComptees(entrees, { jour: aujourdhui });
  return { total: duJour.length, aValider: duJour.filter((e) => e.etat === "a_valider").length };
}

/**
 * Phrase de la maquette : « Aujourd'hui, <date> : N publications, dont M à valider. Voir la journée ».
 * Le lien ouvre la vue Jour d'aujourd'hui. Jour illisible : rien n'est affiché.
 */
export function BandeauAujourdhui({ entrees, aujourdhui, className }: { entrees: readonly Pick<EntreeCarte, "jour" | "etat">[]; aujourdhui: string; className?: string }) {
  if (!jourLisible(aujourdhui)) return null;
  const { total, aValider } = compterAujourdhui(entrees, aujourdhui);
  return (
    <p className={cn("min-w-0 text-sm text-texte-doux", className)}>
      Aujourd&apos;hui, {libelleJour(aujourdhui)} : {total} publication{total === 1 ? "" : "s"}, dont {aValider} à valider.{" "}
      <Link href={lienJournee(aujourdhui)} className="underline underline-offset-[3px]">Voir la journée</Link>
    </p>
  );
}
