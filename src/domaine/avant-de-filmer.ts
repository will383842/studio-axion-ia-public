/** Ce qu'on dit à la personne filmée sur son tournage : cadence conseillée et avis sur une prise. */

export const CADENCE_CONSEILLEE = { normale: 30, siScintillement: 25 } as const;

export const AVIS_LOG = "Votre iPhone a filmé en Apple Log. Réglages > Appareil photo > Formats : désactivez Apple Log, puis refilmez.";
export const AVIS_DOLBY_5 = "Cette vidéo est en Dolby Vision profil 5 : ses couleurs risquent d'être fausses. Réexportez-la en HDR ou en SDR ordinaire, puis choisissez-la à nouveau.";
export const AVIS_IMAGE_PLATE = "Votre image paraît très plate. Si vous filmez avec un profil Log, désactivez-le pour la prochaine prise.";

/* ── D-18 : le contenu de la page « Avant de filmer ». Des conseils, jamais des obligations. ──────────────── */

/** Identifiant stable : la case cochée, gardée sur l'appareil, en dépend. */
export interface PointAFaire {
  id: string;
  texte: string;
  pourquoi?: string;
}

export interface Volet {
  id: "iphone" | "cadre" | "materiel";
  titre: string;
  points: readonly PointAFaire[];
}

export function phraseCadence(c: typeof CADENCE_CONSEILLEE = CADENCE_CONSEILLEE): string {
  return `${c.normale} images par seconde ; ${c.siScintillement} si les lampes scintillent.`;
}

const point = (id: string, texte: string, pourquoi?: string): PointAFaire => ({ id, texte, ...(pourquoi ? { pourquoi } : {}) });

export const VOLETS_AVANT: readonly Volet[] = [
  {
    id: "iphone",
    titre: "Réglages de l'iPhone",
    points: [
      point("iphone.horizontal", "Téléphone tenu à l'horizontale."),
      point("iphone.4k", "Qualité 4K (très haute définition)."),
      point("iphone.camera", "Caméra arrière, zoom sur 1x."),
      point("iphone.cadence", phraseCadence()),
      point("iphone.hdr", "HDR (couleurs très vives) : coupé."),
      point("iphone.cinema", "ProRes (format de cinéma) et Log (image très plate) : coupés."),
      point("iphone.cinematique", "Mode Cinématique (fond flou) : coupé."),
      point("iphone.auto", "Cadence automatique : coupée."),
      point("iphone.verrous", "Blancs (teinte de la lumière) et objectif : verrouillés."),
      point("iphone.appui", "Appui long sur le visage.", "Bloque la netteté et la lumière."),
    ],
  },
  {
    id: "cadre",
    titre: "Le cadre",
    points: [
      point("cadre.trepied", "Trépied à 1,50 m de haut."),
      point("cadre.yeux", "Yeux au tiers haut de l'image."),
      point("cadre.milieu", "Visage au milieu."),
      point("cadre.buste", "Tête et buste visibles.", "Il faut de la marge pour le plan serré."),
      point("cadre.lieu", "Un seul lieu par vidéo."),
    ],
  },
  {
    // Le groupe de matériel est le deuxième morceau de l'identifiant.
    id: "materiel",
    titre: "Le matériel",
    points: [
      point("materiel.indispensable.trepied", "Trépied."),
      point("materiel.indispensable.micro", "Micro sans fil."),
      point("materiel.conseille.vitre", "Vitre de prompteur (le texte défile devant l'objectif)."),
      point("materiel.conseille.lampe", "Lampe douce."),
      point("materiel.conseille.bonnette", "Bonnette contre le vent, dehors."),
      point("materiel.plus-tard.micro", "Second micro de secours."),
      point("materiel.plus-tard.lampe", "Deuxième lampe."),
    ],
  },
];

/** Toujours visible, jamais replié. */
export const CONTROLE_10_SECONDES: readonly PointAFaire[] = [
  point("controle.objectif", "Objectif essuyé."),
  point("controle.lumiere", "Lumière devant vous."),
  point("controle.micro", "Micro sur la poitrine."),
  point("controle.notifications", "Notifications coupées."),
  point("controle.batterie", "Batterie et place libre suffisantes."),
  point("controle.essai", "Filmez quelques mots et réécoutez."),
  point("controle.silence", "Au début, 3 secondes sans parler."),
];

export const EN_CAS_D_ERREUR: readonly PointAFaire[] = [
  point("erreur.reprise", "2 secondes de silence, puis redites la phrase entière."),
  point("erreur.fichier", "Envoyez le fichier d'origine, jamais par messagerie."),
];
