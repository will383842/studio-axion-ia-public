/**
 * Les 9 prises fabriquées du banc d'essai face caméra et leurs mots horodatés (secondes).
 * Tout est synthétique : la « personne filmée » est un ovale, la « voix » est un ton. Les phrases et leurs instants
 * de départ sont écrits à la main ; dans une phrase, chaque mot dure 0,3 s et le suivant part 0,34 s après lui.
 *
 * @typedef {"verticale" | "horizontale" | "tournee-90" | "hlg" | "sombre" | "trente-images" | "cadence-variable" | "longue-cadence-variable" | "hdr-vertical-tourne"} IdPrise
 * @typedef {{ id: IdPrise, dureeSec: number, cadence: number | "variable", rotation: 0 | 90, couleurs: "sdr" | "hlg" | "hdr", mots: { texte: string, debut: number, fin: number }[] }} Prise
 */

const DUREE_MOT = 0.3;
const PAS_MOT = 0.34;

const ms = (x) => Math.round(x * 1000) / 1000;

const mots = (phrases) =>
  phrases.flatMap(([depart, phrase]) => phrase.split(" ").map((texte, i) => ({ texte, debut: ms(depart + i * PAS_MOT), fin: ms(depart + i * PAS_MOT + DUREE_MOT) })));

/** Instants (s) des claquements de la prise longue : son aigu et image blanche au même instant, pendant un mot. */
export const CLAQUEMENTS_SEC = [1, 178];

const COURTE = mots([
  [0.6, "Voici une prise fabriquée pour le banc."],
  [4.2, "Elle contient deux phrases et un silence."],
  [7.4, "La mesure peut commencer."],
]);

const AUTRE = mots([
  [0.8, "Chaque atelier range ses outils le soir."],
  [4.6, "Le matin tout repart sans perdre une minute."],
]);

const LONGUE = mots([
  [0.8, "Bonjour et bienvenue dans cette longue prise d'essai."],
  [8, "Elle sert à vérifier que le son reste calé."],
  [15.5, "Le premier sujet concerne la préparation du matériel."],
  [23, "Une lampe bien placée change toute la lecture."],
  [30.5, "Ensuite vient le réglage du micro sur la table."],
  [38, "Quelques centimètres suffisent pour entendre une vraie différence."],
  [45.5, "Nous parlons maintenant du cadre et du regard."],
  [53, "Les yeux restent dans le tiers haut de limage."],
  [60.5, "Après une minute le rythme doit rester tranquille."],
  [68, "Les silences longs seront retirés au montage."],
  [75.5, "Un jardinier taille ses haies avant le printemps."],
  [83, "Un boulanger pétrit sa pâte bien avant laube."],
  [90.5, "La moitié du chemin est désormais derrière nous."],
  [98, "Chaque image compte quand la cadence varie."],
  [105.5, "Les téléphones ne filment pas toujours régulièrement."],
  [113, "Cette irrégularité décale parfois la bouche et la voix."],
  [120.5, "Après deux minutes lécart deviendrait très visible."],
  [128, "Le banc le mesure au début puis à la fin."],
  [135.5, "Un pêcheur remonte son filet dans la brume."],
  [143, "Une horlogère ajuste un ressort minuscule sans trembler."],
  [150.5, "Nous arrivons doucement vers la conclusion."],
  [158, "Il reste à remercier les outils de mesure."],
  [165.5, "Le dernier claquement approche maintenant."],
  [177.2, "Merci et à très bientôt."],
]);

/** @type {Prise[]} */
export const PRISES = [
  { id: "verticale", dureeSec: 10, cadence: 25, rotation: 0, couleurs: "sdr", mots: COURTE },
  { id: "horizontale", dureeSec: 9, cadence: 25, rotation: 0, couleurs: "sdr", mots: AUTRE },
  { id: "tournee-90", dureeSec: 10, cadence: 25, rotation: 90, couleurs: "sdr", mots: COURTE },
  { id: "hlg", dureeSec: 9, cadence: 25, rotation: 0, couleurs: "hlg", mots: AUTRE },
  { id: "sombre", dureeSec: 9, cadence: 25, rotation: 0, couleurs: "sdr", mots: AUTRE },
  { id: "trente-images", dureeSec: 10, cadence: 30, rotation: 0, couleurs: "sdr", mots: COURTE },
  { id: "cadence-variable", dureeSec: 10, cadence: "variable", rotation: 0, couleurs: "sdr", mots: COURTE },
  { id: "longue-cadence-variable", dureeSec: 180, cadence: "variable", rotation: 0, couleurs: "sdr", mots: LONGUE },
  { id: "hdr-vertical-tourne", dureeSec: 9, cadence: 25, rotation: 90, couleurs: "hdr", mots: AUTRE },
];
