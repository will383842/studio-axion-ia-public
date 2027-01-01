/**
 * Seule fonction qui met en mots le coût réel d'une vidéo terminée, dans son compte rendu. Pur.
 * Le montant reçu est en centimes d'euro ; `null` : rien de connu.
 */
export function phraseCout(e: { finie: boolean; coutCentimes: number | null; complet: boolean; plusieursVersions: boolean }): string | null {
  if (!e.finie) return null;
  const c = e.coutCentimes;
  if (c === null || (c === 0 && !e.complet)) return "Coût non connu.";
  if (c === 0) return "Cette vidéo n'a rien coûté.";
  const montant = c < 100 ? `${c} centime${c > 1 ? "s" : ""}` : `${(c / 100).toFixed(2).replace(".", ",")} €`;
  const debut = e.complet ? `Cette vidéo a coûté environ ${montant}` : `Coût non connu en entier : au moins ${montant}`;
  return `${debut}${e.plusieursVersions ? ", toutes versions comprises" : ""}.`;
}
