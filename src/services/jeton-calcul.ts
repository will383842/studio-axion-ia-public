/**
 * JETON DE CALCUL (X-07b) : branche le bail partagé et le réglage `rendu.jetonCommun` (éteint par défaut) sur les
 * enveloppes de `fournisseurs/jeton.ts`. Chargé pour son effet.
 */
import "server-only";
import { bailTenu, prendreBail, rendreBail } from "@/donnees/memoire";
import { brancherJeton, fileEnAttente } from "@/fournisseurs/jeton";
import { lireReglageFacecam } from "./reglages-facecam";

const CLE = "calcul-lourd";
const DUREE_MS = 15 * 60_000;

brancherJeton({
  actif: async () => (await lireReglageFacecam<boolean>("rendu.jetonCommun")) === true,
  prendre: (titulaire) => prendreBail(CLE, titulaire, DUREE_MS),
  rendre: (titulaire) => rendreBail(CLE, titulaire),
  maintenant: Date.now,
});

export async function etatJeton(): Promise<{ occupe: boolean; enAttente: { id: string; depuis: string }[] }> {
  return { occupe: await bailTenu(CLE), enAttente: fileEnAttente() };
}
