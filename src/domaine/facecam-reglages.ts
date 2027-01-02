/**
 * Registre unique des réglages du face caméra. Module PUR (aucun import). La lecture passe par
 * `src/services/reglages-facecam.ts`.
 * Réglage NEUF : un interrupteur est éteint par défaut et seul `true` exact l'allume.
 * Réglage `existant` : son lecteur et son défaut restent ceux du code qui le lit déjà ; le défaut est recopié ici, et sa
 * valeur n'est jamais jugée (certains s'allument par tout sauf `false`).
 * `motif` : la clé finit par `.*` et vaut pour toute clé du même début.
 */
export type GenreReglage = "interrupteur" | "donnee";

export interface ReglageFacecam {
  cle: string;
  motif?: true;
  genre: GenreReglage;
  defaut: unknown;
  fiche: string;
  phrase: string;
  existant?: true;
}

/** Interrupteur neuf : éteint. */
const neuf = (cle: string, fiche: string, phrase: string): ReglageFacecam => ({ cle, genre: "interrupteur", defaut: false, fiche, phrase });

/** Donnée neuve. */
const donnee = (cle: string, defaut: unknown, fiche: string, phrase: string): ReglageFacecam => ({
  cle,
  ...(cle.endsWith(".*") ? { motif: true as const } : {}),
  genre: "donnee",
  defaut,
  fiche,
  phrase,
});

/** Réglage déjà lu par le studio avant le registre. */
const existant = (cle: string, genre: GenreReglage, defaut: unknown, phrase: string): ReglageFacecam => ({
  cle,
  ...(cle.endsWith(".*") ? { motif: true as const } : {}),
  genre,
  defaut,
  fiche: "A-01",
  phrase,
  existant: true,
});

export const REGLAGES_FACECAM: readonly ReglageFacecam[] = [
  // Interrupteurs neufs
  neuf("facecam.renduSurPiste", "A-09a", "Faire le rendu à partir de la piste de montage."),
  neuf("facecam.recalculCoupes", "A-11c", "Recalculer les coupes."),
  neuf("facecam.controleCommun", "A-13", "Passer par le contrôle commun."),
  neuf("facecam.unifie", "A-15b", "Utiliser le parcours face caméra unifié."),
  neuf("facecam.chat.confirmation", "A-15b", "Demander une confirmation dans le chat."),
  neuf("facecam.coutNonBloquant", "X-03", "Ne jamais bloquer une vidéo pour son coût."),
  neuf("facecam.relanceAuto", "X-06", "Relancer seul une fabrication."),
  neuf("facecam.executionSeparee", "X-07a", "Exécuter la fabrication à part."),
  neuf("facecam.suppressionComplete", "X-18a", "Effacer tout ce qui tient à une vidéo supprimée."),
  neuf("facecam.casLimites", "X-27", "Traiter les cas limites."),
  neuf("facecam.controlePlace", "X-27b", "Contrôler la place disponible."),
  neuf("facecam.relevesExploitation", "X-40", "Tenir les relevés d'exploitation."),
  neuf("facecam.arretClair", "B-06", "Dire clairement pourquoi une fabrication s'arrête."),
  neuf("facecam.gardesVisage", "C-05", "Protéger le visage à l'image."),
  neuf("facecam.hauteurUtile", "C-08a", "Tenir compte de la hauteur utile de l'image."),
  neuf("facecam.passeParMorceaux", "C-08b", "Traiter l'image par morceaux."),
  neuf("facecam.avisLog", "C-10", "Donner un avis sur une prise filmée en profil plat."),
  neuf("facecam.avisPrise", "C-13", "Donner un avis sur la prise."),
  neuf("facecam.zoneSureUnique", "C-14", "Utiliser une seule zone sûre."),
  neuf("facecam.bilanImage", "C-17", "Rendre un bilan de l'image."),
  neuf("facecam.mouvementUni", "D-02", "Unifier les mouvements."),
  neuf("facecam.texteDerriere", "X-24b", "Permettre le texte derrière la personne filmée."),
  neuf("facecam.imagesInternet", "X-25a", "Permettre des images prises sur internet."),
  neuf("facecam.sousTitresMaison", "D-03", "Utiliser les sous-titres maison."),
  neuf("facecam.animation.incrustation", "D-08", "Incruster les animations dans l'image."),
  neuf("facecam.bruitages", "D-11", "Poser des bruitages."),
  neuf("facecam.captures", "D-13", "Utiliser des captures d'écran."),
  neuf("facecam.animation.exemples", "D-14", "Proposer des exemples d'animation."),
  neuf("facecam.relectureDeuxPasses", "D-15", "Relire le montage en deux passes."),
  neuf("facecam.animation.sceneOriginale", "D-16", "Permettre une scène animée originale."),
  neuf("facecam.expliquer.ecranEnGrand", "X-23a", "Expliquer en montrant l'écran en grand."),
  neuf("facecam.expliquer.captureTelephone", "X-23b", "Expliquer avec une capture de téléphone."),
  neuf("facecam.expliquer.jaugeChiffre", "X-23c", "Expliquer un chiffre avec une jauge."),
  neuf("facecam.ecranUnique", "D-17", "Réunir le face caméra sur un seul écran."),
  neuf("facecam.chat.ordresHabillage", "D-23", "Changer l'habillage depuis le chat."),
  neuf("facecam.chat.ordresMontage", "D-24", "Changer le montage depuis le chat."),
  neuf("facecam.retours", "X-19a", "Recueillir les retours sur une vidéo."),
  neuf("facecam.compteRendu", "X-20", "Montrer le compte rendu d'une vidéo."),
  neuf("facecam.listeVersions", "X-21", "Montrer la liste des versions."),
  neuf("facecam.apercuRapide", "X-22c", "Proposer un aperçu rapide."),
  neuf("facecam.ouvertureForte", "X-33", "Soigner l'ouverture de la vidéo."),
  neuf("facecam.styleApprend", "X-34", "Laisser le style apprendre des choix faits."),
  neuf("facecam.rythmeControle", "X-35", "Contrôler le rythme du montage."),
  neuf("facecam.vosMots", "X-36", "Utiliser votre vocabulaire."),
  neuf("facecam.animation.temoin", "X-37", "Montrer une animation témoin."),
  neuf("facecam.extraitsCourts", "X-38", "Proposer des extraits courts."),
  neuf("facecam.animation.etape", "A-10a", "Faire des animations une étape à part."),
  neuf("facecam.cartesIvoire", "D-08b", "Mettre les cartes au-dessus de la personne en ivoire."),
  neuf("rendu.jetonCommun", "X-07b", "Partager un jeton de rendu commun."),
  neuf("logosOutils.actif", "D-12", "Montrer les logos des outils cités."),
  neuf("habillage.finDeMarque", "X-17", "Terminer par la fin de marque."),

  // Données neuves
  donnee("facecam.styleVerrouille", null, "A-02", "Style verrouillé ; vide : style neutre."),
  donnee("facecam.attentesMontage", {}, "X-06", "Vidéos qui attendent leur montage : raison et prochain essai."),
  donnee("facecam.seuilAlerteCentimes", 10, "A-05", "Seuil d'alerte sur le coût d'une vidéo, en centimes ; jamais un refus."),
  donnee("facecam.imagesClaude", "aucune", "X-01a", "Images jointes aux demandes à Claude : « aucune » ou « masquees » (aussi X-01b)."),
  donnee("facecam.bruitagesVolume", 0, "D-11", "Volume des bruitages, en décibels, de -6 à +6."),
  donnee("facecam.monMateriel", [], "D-18", "Matériel de tournage déclaré."),
  donnee("logosOutils.decisions", [], "D-12", "Accord ou refus donné pour chaque logo d'outil, daté."),
  donnee("facecam.vosMots.liste", [], "X-36", "Votre liste de mots, privée."),
  donnee("formats.masques", [], "A-14a", "Formats masqués."),
  donnee("facecam.modele.*", null, "A-05", "Modèle choisi pour un rôle."),
  donnee("facecam.effort.*", null, "A-05", "Niveau d'effort choisi pour un rôle."),
  donnee("facecam.gardeJours.*", null, "X-18b", "Nombre de jours de conservation ; vide : rien n'est effacé."),
  donnee("facecam.remarques.*", null, "X-19b", "Remarques gardées."),

  // Réglages existants, allumés par défaut
  existant("facecam.aligneur.reel", "interrupteur", true, "Monter réellement la vidéo face caméra."),
  existant("facecamAnimee.calageAuMot", "interrupteur", true, "Caler les animations sur le début du mot dit."),
  existant("facecamAnimee.finDouce", "interrupteur", true, "Terminer le montage en douceur."),
  existant("facecamAnimee.garderMaster", "interrupteur", true, "Garder la vidéo maîtresse."),
  existant("planScenes.facecam", "interrupteur", true, "Suivre un plan de scènes (face caméra)."),
  existant("planScenes.facecamAnimee", "interrupteur", true, "Suivre un plan de scènes (face caméra animée)."),
  existant("planScenes.facecamDessin", "interrupteur", true, "Adapter le dessin du plan de scènes au face caméra."),
  existant("rythmeVideo.facecam", "interrupteur", true, "Rythme du montage (face caméra)."),
  existant("rythmeVideo.facecam-animee", "interrupteur", true, "Rythme du montage (face caméra animée)."),
  existant("dosageMotion.actif", "interrupteur", true, "Permettre de doser l'animation."),
  existant("retoucheChat.facecamAnimee", "interrupteur", true, "Retoucher la face caméra animée depuis le chat."),
  existant("retoucheChat.facecamAnimeeLecteur", "interrupteur", true, "Lire les demandes du chat sur la face caméra animée."),

  // Réglages existants, éteints par défaut (les trois premiers sont des objets : le lecteur juge leur champ)
  existant("facecam.multicamera", "donnee", null, "Multicaméra du face caméra."),
  existant("facecam.decorIa", "donnee", null, "Décor fabriqué par IA."),
  existant("facecam.effetRealiste", "donnee", {}, "Effets réalistes."),
  existant("facecamAnimee.ameliorerPrise", "interrupteur", false, "Retoucher l'image de la prise."),
  existant("facecamAnimee.accordEssaiReel", "interrupteur", false, "Accord pour un essai réel."),
  existant("facecamAnimee.extraitsMaison", "interrupteur", false, "Utiliser les extraits maison."),
  existant("facecamAnimee.telephoneVideo", "interrupteur", false, "Montrer une vidéo dans un téléphone."),
  existant("facecamAnimee.zoomGratuit", "interrupteur", false, "Zoomer par simple recadrage."),

  // Données existantes
  existant("facecam.habitudes", "donnee", [], "Habitudes retenues par le monteur."),
  existant("facecam.look", "donnee", null, "Réglages d'image gardés d'une vidéo à l'autre."),
  existant("facecam.plafondVersionUsd", "donnee", 1.5, "Plafond du monteur pour une version."),
  existant("facecamAnimee.plafondVideosUsd", "donnee", 0.6, "Plafond du contrôle des vidéos d'illustration."),
  existant("facecamAnimee.plafondClaudeUsd", "donnee", 4, "Plafond Claude d'une vidéo face caméra animée."),
  existant("dosageMotion.defauts", "donnee", {}, "Dosage de l'animation proposé par générateur."),
  existant("facecam.fil.*", "donnee", [], "Fil des échanges avec le monteur, par vidéo."),
  existant("facecam.effetsRealistes.*", "donnee", [], "Effets réalistes déjà fabriqués, par vidéo."),
];

/** Un interrupteur neuf n'est allumé que par le booléen `true`. */
export function reglageAllume(valeur: unknown): boolean {
  return valeur === true;
}

/** La clé exacte d'abord, puis le motif. */
export function trouverReglageFacecam(cle: string): ReglageFacecam | undefined {
  const exact = REGLAGES_FACECAM.find((r) => r.cle === cle);
  if (exact) return exact;
  return REGLAGES_FACECAM.find((r) => {
    const debut = r.cle.slice(0, -1);
    return r.motif && cle.startsWith(debut) && cle.length > debut.length;
  });
}
