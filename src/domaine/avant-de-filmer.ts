/** Ce qu'on dit à la personne filmée sur son tournage : cadence conseillée et avis sur une prise. */

export const CADENCE_CONSEILLEE = { normale: 30, siScintillement: 25 } as const;

export const AVIS_LOG = "Votre iPhone a filmé en Apple Log. Réglages > Appareil photo > Formats : désactivez Apple Log, puis refilmez.";
export const AVIS_DOLBY_5 = "Cette vidéo est en Dolby Vision profil 5 : ses couleurs risquent d'être fausses. Réexportez-la en HDR ou en SDR ordinaire, puis choisissez-la à nouveau.";
export const AVIS_IMAGE_PLATE = "Votre image paraît très plate. Si vous filmez avec un profil Log, désactivez-le pour la prochaine prise.";
