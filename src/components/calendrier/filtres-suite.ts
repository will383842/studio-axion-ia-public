/**
 * Suite d'adresse des filtres du calendrier, SANS "use client" : la page serveur (`app/(studio)/calendrier/page.tsx`)
 * l'appelle au rendu. Une fonction exportée d'un module "use client" n'est, côté serveur, qu'une référence client :
 * l'appeler casse tout l'écran (« Attempted to call suiteFiltres() from the server »). Garde : tests/calendrier/page-sans-fonction-client.test.ts.
 */
import type { CriteresFiltre } from "@/domaine/calendrier/regroupement";

/** Les filtres (hors réseaux) sous forme de suite d'adresse « &types=…&etats=…&q=… » ; chaîne vide s'il n'y en a aucun. */
export function suiteFiltres(criteres: Pick<CriteresFiltre, "types" | "etats" | "motCle" | "comptes">): string {
  const mot = (criteres.motCle ?? "").trim();
  return `${criteres.types.length ? `&types=${criteres.types.join(",")}` : ""}${criteres.etats.length ? `&etats=${criteres.etats.join(",")}` : ""}${mot ? `&q=${encodeURIComponent(mot)}` : ""}${criteres.comptes?.length ? `&comptes=${criteres.comptes.join(",")}` : ""}`;
}
