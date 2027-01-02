/**
 * Étiquettes de couleur d'une vidéo MOV ou MP4, lues par morceaux (navigateur comme serveur). PUR : l'appelant fournit
 * la lecture. Un fichier est une suite de blocs (taille sur 4 octets, nom sur 4 ; taille 1 = vraie taille sur 8 octets
 * ensuite ; taille 0 = jusqu'à la fin). Seuls les en-têtes puis `moov` sont lus, jamais les images.
 */
export type LireMorceau = (debut: number, longueur: number) => Promise<Uint8Array>;

/** 0 = absent. */
export interface EtiquettesVideo {
  primaires: number;
  transfert: number;
  matrice: number;
  dolbyVision: number;
  codec: string;
  dixBits: boolean;
}

export type AvisPriseImage = "log" | "dolby-5" | "image-plate" | null;

const MOOV_MAX = 32 * 1024 * 1024;
const BLOCS_MAX = 200;
/** Champs fixes d'une entrée d'image de `stsd`, avant ses blocs. */
const ENTETE_IMAGE = 78;
const PRORES = new Set(["apch", "apcn", "apcs", "apco", "ap4h", "ap4x"]);
/** Image très plate : écart type de la luminance et saturation moyenne (0 à 1). Seuils PROVISOIRES, jamais mesurés sur une vraie prise. */
export const SEUIL_CONTRASTE_PLAT = 0.12;
export const SEUIL_SATURATION_PLATE = 0.15;

interface Bloc {
  nom: string;
  corps: Uint8Array;
}

const u16 = (o: Uint8Array, i: number) => o[i]! * 256 + o[i + 1]!;
const u32 = (o: Uint8Array, i: number) => u16(o, i) * 65536 + u16(o, i + 2);
const nomDe = (o: Uint8Array, i: number) => String.fromCharCode(...o.subarray(i, i + 4));

/** En-tête d'un bloc : taille totale et longueur de l'en-tête ; null si incohérent. */
function entete(o: Uint8Array, restant: number): { nom: string; taille: number; debut: number } | null {
  if (o.length < 8) return null;
  let taille = u32(o, 0);
  let debut = 8;
  if (taille === 1) {
    if (o.length < 16) return null;
    taille = u32(o, 8) * 2 ** 32 + u32(o, 12);
    debut = 16;
  } else if (taille === 0) taille = restant;
  return taille >= debut && taille <= restant ? { nom: nomDe(o, 4), taille, debut } : null;
}

/** Les blocs contenus dans `o` ; null si l'un d'eux ment sur sa taille ou s'il y en a trop. */
function blocs(o: Uint8Array): Bloc[] | null {
  const liste: Bloc[] = [];
  // Moins de 8 octets en fin de bloc : bourrage.
  for (let i = 0; i + 8 <= o.length; ) {
    const e = entete(o.subarray(i, i + 16), o.length - i);
    if (!e || liste.length >= BLOCS_MAX) return null;
    liste.push({ nom: e.nom, corps: o.subarray(i + e.debut, i + e.taille) });
    i += e.taille;
  }
  return liste;
}

const enfant = (o: Uint8Array | undefined, nom: string): Uint8Array | undefined => (o ? blocs(o)?.find((b) => b.nom === nom)?.corps : undefined);

/** Le corps de `moov`, trouvé en sautant de bloc en bloc. */
async function lireMoov(lire: LireMorceau, taille: number): Promise<Uint8Array | null> {
  let position = 0;
  for (let n = 0; n < BLOCS_MAX && position + 8 <= taille; n++) {
    const e = entete(await lire(position, Math.min(16, taille - position)), taille - position);
    if (!e) return null;
    if (e.nom === "moov") {
      if (e.taille > MOOV_MAX) return null;
      const corps = await lire(position + e.debut, e.taille - e.debut);
      return corps.length === e.taille - e.debut ? corps : null;
    }
    position += e.taille;
  }
  return null;
}

function etiquettesDeLaPiste(trak: Uint8Array): EtiquettesVideo | null {
  const mdia = enfant(trak, "mdia");
  const hdlr = enfant(mdia, "hdlr");
  if (!hdlr || hdlr.length < 12 || nomDe(hdlr, 8) !== "vide") return null;
  const stsd = enfant(enfant(enfant(mdia, "minf"), "stbl"), "stsd");
  if (!stsd || stsd.length < 16) return null;
  const entree = blocs(stsd.subarray(8))?.[0];
  if (!entree || entree.corps.length < ENTETE_IMAGE) return null;
  const dedans = blocs(entree.corps.subarray(ENTETE_IMAGE));
  if (!dedans) return null;
  const corps = (nom: string) => dedans.find((b) => b.nom === nom)?.corps;
  const colr = corps("colr");
  const couleurs = colr && colr.length >= 10 && (nomDe(colr, 0) === "nclc" || nomDe(colr, 0) === "nclx") ? colr : undefined;
  const dolby = corps("dvcC") ?? corps("dvvC");
  const hvcc = corps("hvcC");
  return {
    primaires: couleurs ? u16(couleurs, 4) : 0,
    transfert: couleurs ? u16(couleurs, 6) : 0,
    matrice: couleurs ? u16(couleurs, 8) : 0,
    dolbyVision: dolby && dolby.length >= 3 ? dolby[2]! >> 1 : 0,
    codec: entree.nom,
    dixBits: PRORES.has(entree.nom) || (!!hvcc && hvcc.length > 17 && (hvcc[17]! & 7) >= 2),
  };
}

/** Les étiquettes de la piste d'image ; null si le fichier est illisible. Ne lève jamais. */
export async function lireEtiquettes(lire: LireMorceau, taille: number): Promise<EtiquettesVideo | null> {
  try {
    const moov = await lireMoov(lire, taille);
    for (const b of (moov && blocs(moov)) || []) {
      const e = b.nom === "trak" ? etiquettesDeLaPiste(b.corps) : null;
      if (e) return e;
    }
  } catch {
    return null;
  }
  return null;
}

/** 0 et 2 : « non précisé ». */
const absent = (code: number) => code === 0 || code === 2;

/** L'avis à donner. `image` (mesurée par le navigateur) ne sert qu'aux prises sans aucune étiquette. */
export function avisDesEtiquettes(e: EtiquettesVideo | null, image?: { contraste: number; saturation: number }): AvisPriseImage {
  if (!e) return null;
  if (e.dolbyVision === 5) return "dolby-5";
  // Apple Log : primaires BT.2020 et une courbe qui n'a pas de numéro.
  if (e.primaires === 9 && absent(e.transfert)) return "log";
  const sansEtiquette = absent(e.primaires) && absent(e.transfert) && absent(e.matrice);
  const plate = !!image && image.contraste < SEUIL_CONTRASTE_PLAT && image.saturation < SEUIL_SATURATION_PLATE;
  return sansEtiquette && e.dixBits && plate ? "image-plate" : null;
}
