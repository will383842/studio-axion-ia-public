/**
 * D-14, partie B : de bons et de mauvais choix montrés à Claude. PUR. Textes INVENTÉS : aucune marque, aucun client,
 * aucune phrase d'une vraie vidéo ni du jeu d'essai. La partie est fixe, elle reste donc en cache d'une vidéo à l'autre.
 */
import type { DosageMotion } from "@/briques/dosage-motion/types";
import type { MotMonte } from "@/domaine/facecam-animation";
import type { ChoixAnimation } from "./choix-animations";

export interface ExempleChoix {
  mots: string;
  niveau: DosageMotion;
  choix: ChoixAnimation[];
  pourquoi: string;
}

/** Des mots au débit d'essai : les numéros désignés par les choix sont ceux de cette liste. */
export const motsDeLExemple = (texte: string): MotMonte[] => texte.split(" ").map((mot, i) => ({ mot, debutSec: i * 0.5, finSec: i * 0.5 + 0.45 }));

export const BONS_EXEMPLES: readonly ExempleChoix[] = [
  {
    mots: "Préparer ce dossier prenait avant une longue matinée entière, avec des allers et retours. Aujourd'hui il faut 20 minutes, relecture comprise.",
    niveau: "equilibre",
    choix: [{ modele: "EclatChiffre", mot: 18, motFin: 19, mots: ["MINUTES"], nombre: 20, idee: "chiffre", raison: "Le seul chiffre dit, au cœur du propos." }],
    pourquoi: "un chiffre dit",
  },
  {
    mots: "Avant d'envoyer une offre à quelqu'un, je regarde toujours trois points, besoin, délai, budget. Le reste vient après, sans urgence.",
    niveau: "equilibre",
    choix: [{ modele: "CarteChecklist", mot: 11, motFin: 13, mots: ["points"], lignes: [{ texte: "besoin", mot: 11 }, { texte: "délai", mot: 12 }, { texte: "budget", mot: 13 }], idee: "liste", raison: "Trois points énumérés, faciles à retenir." }],
    pourquoi: "une liste de trois",
  },
  {
    mots: "Dans notre façon de faire, une chose a changé pour de bon, et elle compte beaucoup : la ressaisie disparaît, tout arrive rempli.",
    niveau: "equilibre",
    choix: [{ modele: "element-barre", mot: 17, motFin: 19, mots: ["ressaisie"], idee: "comparaison", raison: "Ce qu'on faisait avant est barré." }],
    pourquoi: "une comparaison",
  },
  {
    mots: "Pour ne rien oublier, un simple calendrier partagé suffit : lundi on prépare, jeudi on relit, vendredi on envoie.",
    niveau: "equilibre",
    choix: [{ modele: "CarteCalendrier", mot: 6, motFin: 15, mots: ["calendrier partagé"], idee: "outil", raison: "L'outil est nommé et son usage est décrit." }],
    pourquoi: "un outil",
  },
  {
    mots: "Après trois essais, le message arrive : la demande est validée. Vous le voyez sur votre téléphone, sans rien relancer.",
    niveau: "equilibre",
    choix: [{ modele: "PileNotifications", mot: 7, motFin: 11, lignes: [{ texte: "demande est validée", mot: 8 }], idee: "preuve", raison: "La preuve dite se voit d'un coup d'œil." }],
    pourquoi: "une preuve",
  },
  {
    mots: "Je ne savais pas par où commencer. On m'a écouté, on m'a expliqué calmement, et je me suis senti en confiance.",
    niveau: "equilibre",
    choix: [],
    pourquoi: "un témoignage : zéro animation, le visage suffit",
  },
];

export const MAUVAIS_EXEMPLES: readonly (ExempleChoix & { faute: string; code: string })[] = [
  {
    mots: "Il faut le dire franchement : avec cette méthode, toute l'équipe avance mieux et gagne beaucoup de temps, surtout quand tout presse.",
    niveau: "equilibre",
    choix: [{ modele: "EclatChiffre", mot: 17, motFin: 19, mots: ["temps"], nombre: 12, idee: "chiffre", raison: "Un chiffre frappe." }],
    pourquoi: "aucun chiffre n'est dit, on n'en invente pas",
    faute: "un chiffre jamais prononcé",
    code: "D15d",
  },
  {
    // Un mot à montrer toutes les quatre paroles : les passages ne se chevauchent pas, seul leur NOMBRE est fautif.
    mots: "Bien. nous allons voir. Alors. nous allons voir. Voilà. nous allons voir. Donc. nous allons voir. Ensuite. nous allons voir. Enfin. nous allons voir. Merci. pour votre attention.",
    niveau: "sobre",
    choix: [0, 1, 2, 3, 4, 5, 6].map((k) => ({ modele: "Interjection", mot: k * 4, motFin: k * 4, mots: [["Bien.", "Alors.", "Voilà.", "Donc.", "Ensuite.", "Enfin.", "Merci."][k]!], idee: "preuve" as const, raison: "Un mot de plus." })),
    pourquoi: "une animation remplit au lieu d'aider",
    faute: "sept animations au niveau « sobre »",
    code: "C1",
  },
  {
    mots: "Le dossier a été relu par notre responsable, puis envoyé au client le soir même, sans aucun retard.",
    niveau: "equilibre",
    choix: [{ modele: "EtiquetteTete", mot: 6, motFin: 8, mots: ["Camille"], idee: "preuve", raison: "Dire qui a relu." }],
    pourquoi: "aucun nom de personne à l'écran",
    faute: "un nom de personne affiché",
    code: "D15e",
  },
];

const choixEcrits = (e: ExempleChoix) => JSON.stringify({ choix: e.choix });

export function blocExemples(): string {
  return [
    "Exemples (textes inventés ; les numéros sont ceux des mots de chaque exemple, à partir de 0).",
    ...BONS_EXEMPLES.flatMap((e) => [`Bon, ${e.pourquoi}. Texte : « ${e.mots} »`, choixEcrits(e)]),
    "À ne jamais faire :",
    ...MAUVAIS_EXEMPLES.map((e) => `- ${e.faute} (« ${e.mots.slice(0, 60)}… ») : ${e.pourquoi}.`),
  ].join("\n");
}
