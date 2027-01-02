/**
 * SON DU FICHIER LIVRÉ (fiche A-13) : trop fort, il est baissé UNE fois ; l'image est recopiée telle quelle. Un son
 * trop faible n'est jamais monté. Une panne de ce passage laisse le fichier d'avant. Les outils sont injectés.
 */
export interface CibleSonLivre {
  lufs: number;
  toleranceLufs: number;
  creteMaxDbtp: number;
}

export interface ReglagesSonLivre {
  audioKbps: number;
  audioHz: number;
  sonLivre?: CibleSonLivre;
}

/** Gain à appliquer en dB, jamais positif ; 0 : rien à faire (dans les bornes, ou mesure inexploitable). PUR. */
export function gainLivre(mesures: Record<string, number>, cible: CibleSonLivre): number {
  const { lufs, creteVraieDbtp } = mesures;
  if (!Number.isFinite(lufs) || !Number.isFinite(creteVraieDbtp)) return 0;
  if (lufs <= cible.lufs + cible.toleranceLufs && creteVraieDbtp <= cible.creteMaxDbtp) return 0;
  return Math.min(0, cible.lufs - lufs, cible.creteMaxDbtp - creteVraieDbtp);
}

export function argumentsNiveau(video: string, sortie: string, gainDb: number, reglages: ReglagesSonLivre): string[] {
  return ["-y", "-v", "error", "-i", video, "-map", "0:v:0", "-map", "0:a:0", "-c:v", "copy", "-af", `volume=${gainDb.toFixed(2)}dB`, "-c:a", "aac", "-b:a", `${reglages.audioKbps}k`, "-ar", String(reglages.audioHz), "-movflags", "+faststart", sortie];
}

export async function livrerSon(
  video: string,
  mesures: Record<string, number>,
  reglages: ReglagesSonLivre,
  sortie: string,
  outils: { executer: (args: string[]) => Promise<unknown>; mesurer: (video: string) => Promise<Record<string, number>>; signal?: AbortSignal },
): Promise<{ video: string; mesures: Record<string, number> }> {
  const gain = reglages.sonLivre ? gainLivre(mesures, reglages.sonLivre) : 0;
  if (!gain) return { video, mesures };
  try {
    await outils.executer(argumentsNiveau(video, sortie, gain, reglages));
    // Les notes d'image (VMAF, couleurs) restent : seules les mesures refaites les remplacent.
    return { video: sortie, mesures: { ...mesures, ...(await outils.mesurer(sortie)), sonReencode: 1 } };
  } catch (e) {
    if (outils.signal?.aborted) throw e;
    console.warn(`Niveau du son livré non corrigé : ${(e as Error).name}`);
    return { video, mesures };
  }
}
