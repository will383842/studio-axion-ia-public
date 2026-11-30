/**
 * Propriétés PAR DÉFAUT des compositions du tableau animé (TB-05) : de petites pages d'exemple, aux positions qu'en
 * donne la mise en page (`mise-en-page-tableau/2`, zone sûre de tous les réseaux 9:16). Les vraies propriétés arrivent
 * par la demande de rendu (`proprietesScenes`).
 * GÉNÉRÉ par tests/tableau/compositions/generer-exemples.mts : ne pas modifier à la main (un test le vérifie).
 */
import { VERSION_TABLEAU_SCENE, type PagePlacee, type ProprietesTableauScene, type Rect } from "./types";

const CADRE: Rect = {"px":{"x":79,"y":283,"largeur":793,"hauteur":792},"fraction":{"x":0.073148,"y":0.147396,"largeur":0.734259,"hauteur":0.4125}};
const ZONE_SURE: Rect = {"px":{"x":65,"y":269,"largeur":821,"hauteur":1075},"fraction":{"x":0.060185,"y":0.140104,"largeur":0.760185,"hauteur":0.559896}};
const BANDE: Rect = {"px":{"x":65,"y":1075,"largeur":821,"hauteur":269},"fraction":{"x":0.060185,"y":0.559896,"largeur":0.760185,"hauteur":0.140104}};

/** Page 1 de l'exemple « L'erreur corrigée » : accroche entourée + dessin, puis la douleur. */
export const PAGE_ACCROCHE: PagePlacee = {"page":1,"echelle":0.7,"occupation":0.674938,"elements":[{"elementId":"e01","sceneId":"s01","type":"ligne","niveau":"titre","taillePx":78,"couleurTexte":"#141413","couleurFond":"#FAF9F5","role":"titre","marque":"entoure","ordre":0,"px":{"x":119,"y":413,"largeur":707,"hauteur":83},"fraction":{"x":0.110185,"y":0.215104,"largeur":0.65463,"hauteur":0.043229},"lignes":[{"texte":"Réponses vagues ?","px":{"x":119,"y":413,"largeur":707,"hauteur":83},"fraction":{"x":0.110185,"y":0.215104,"largeur":0.65463,"hauteur":0.043229}}],"encombrement":{"px":{"x":79,"y":378,"largeur":787,"hauteur":153},"fraction":{"x":0.073148,"y":0.196875,"largeur":0.728704,"hauteur":0.079688}}},{"elementId":"e02","sceneId":"s01","type":"dessin","dessinId":"point-interrogation","cote":"droite","ordre":1,"px":{"x":669,"y":550,"largeur":203,"hauteur":203},"fraction":{"x":0.619444,"y":0.286458,"largeur":0.187963,"hauteur":0.105729},"lignes":[],"encombrement":{"px":{"x":669,"y":550,"largeur":203,"hauteur":203},"fraction":{"x":0.619444,"y":0.286458,"largeur":0.187963,"hauteur":0.105729}}},{"elementId":"e03","sceneId":"s02","type":"ligne","niveau":"corps","taillePx":58,"couleurTexte":"#141413","couleurFond":"#FAF9F5","role":"alerte","ordre":2,"px":{"x":202,"y":818,"largeur":586,"hauteur":69},"fraction":{"x":0.187037,"y":0.426042,"largeur":0.542593,"hauteur":0.035938},"lignes":[{"texte":"Question trop courte","px":{"x":202,"y":818,"largeur":586,"hauteur":69},"fraction":{"x":0.187037,"y":0.426042,"largeur":0.542593,"hauteur":0.035938}}],"encombrement":{"px":{"x":202,"y":818,"largeur":586,"hauteur":69},"fraction":{"x":0.187037,"y":0.426042,"largeur":0.542593,"hauteur":0.035938}}},{"elementId":"e04","sceneId":"s02","type":"dessin","dessinId":"bulle","cote":"gauche","ordre":3,"px":{"x":79,"y":818,"largeur":104,"hauteur":104},"fraction":{"x":0.073148,"y":0.426042,"largeur":0.096296,"hauteur":0.054167},"lignes":[],"encombrement":{"px":{"x":79,"y":818,"largeur":104,"hauteur":104},"fraction":{"x":0.073148,"y":0.426042,"largeur":0.096296,"hauteur":0.054167}}}],"gestes":[]};

/** Page 2 de l'exemple « L'erreur corrigée », réduite à sa ligne soulignée (un mot important). */
export const PAGE_LIGNE: PagePlacee = {"page":2,"echelle":1,"occupation":0.905707,"elements":[{"elementId":"e06","sceneId":"s04","type":"ligne","niveau":"corps","taillePx":77,"couleurTexte":"#141413","couleurFond":"#FAF9F5","role":"regle","marque":"souligne","ordre":1,"px":{"x":84,"y":508,"largeur":575,"hauteur":182},"fraction":{"x":0.077778,"y":0.264583,"largeur":0.532407,"hauteur":0.094792},"lignes":[{"texte":"Trois questions","px":{"x":84,"y":508,"largeur":575,"hauteur":91},"fraction":{"x":0.077778,"y":0.264583,"largeur":0.532407,"hauteur":0.047396}},{"texte":"d'abord","px":{"x":84,"y":599,"largeur":283,"hauteur":91},"fraction":{"x":0.077778,"y":0.311979,"largeur":0.262037,"hauteur":0.047396}}],"encombrement":{"px":{"x":79,"y":508,"largeur":585,"hauteur":191},"fraction":{"x":0.073148,"y":0.264583,"largeur":0.541667,"hauteur":0.099479}}}],"gestes":[]};

/** Page 3 de l'exemple « Votre question », réduite à sa bulle de preuve (phrase testée réservée). */
export const PAGE_BULLE: PagePlacee = {"page":3,"echelle":0.8,"occupation":0.901985,"elements":[{"elementId":"e10","sceneId":"s05","type":"preuve","niveau":"corps","taillePx":61,"couleurTexte":"#141413","couleurFond":"#FAF9F5","deuxColonnes":false,"ordre":0,"px":{"x":79,"y":286,"largeur":793,"hauteur":418},"fraction":{"x":0.073148,"y":0.148958,"largeur":0.734259,"hauteur":0.217708},"lignes":[{"texte":"Fermée : réponse claire","px":{"x":125,"y":496,"largeur":682,"hauteur":72},"fraction":{"x":0.115741,"y":0.258333,"largeur":0.631481,"hauteur":0.0375}}],"bulle":{"phrase":[{"texte":"« Posez une question","px":{"x":101,"y":308,"largeur":610,"hauteur":73},"fraction":{"x":0.093519,"y":0.160417,"largeur":0.564815,"hauteur":0.038021}},{"texte":"fermée »","px":{"x":101,"y":381,"largeur":253,"hauteur":73},"fraction":{"x":0.093519,"y":0.198438,"largeur":0.234259,"hauteur":0.038021}}],"zonePhrase":{"px":{"x":101,"y":308,"largeur":749,"hauteur":146},"fraction":{"x":0.093519,"y":0.160417,"largeur":0.693519,"hauteur":0.076042}},"rangeesPhrase":2,"etiquettes":[],"date":{"texte":"Testé le 09/10","px":{"x":101,"y":609,"largeur":407,"hauteur":73},"fraction":{"x":0.093519,"y":0.317188,"largeur":0.376852,"hauteur":0.038021}},"tailleLegende":58,"queue":{"px":{"x":123,"y":703,"largeur":28,"hauteur":21},"fraction":{"x":0.113889,"y":0.366146,"largeur":0.025926,"hauteur":0.010938}},"cercle":{"px":{"x":125,"y":496,"largeur":682,"hauteur":72},"fraction":{"x":0.115741,"y":0.258333,"largeur":0.631481,"hauteur":0.0375}}},"encombrement":{"px":{"x":79,"y":286,"largeur":793,"hauteur":438},"fraction":{"x":0.073148,"y":0.148958,"largeur":0.734259,"hauteur":0.228125}}}],"gestes":[]};

const commun = { version: VERSION_TABLEAU_SCENE, largeur: 1080, hauteur: 1920, fps: 25, stylo: "crayon/1", cadre: CADRE, zoneSure: ZONE_SURE, bandeSousTitres: BANDE, dejaEcrits: [], pagePrecedente: null, importants: {}, preuves: {} } as const;

/** `TableauScene` : la première scène (accroche visible dès la première image, entourée ; le dessin se trace). */
export const SCENE_EXEMPLE: ProprietesTableauScene = {
  ...commun,
  dejaEcrits: [],
  importants: {},
  preuves: {},
  scene: { id: "s01", page: 1, debutMs: 0, finMs: 3200, premiere: true },
  page: PAGE_ACCROCHE,
  heures: [
    { elementId: "e01", sceneId: "s01", debutMs: 0 },
    { elementId: "e02", sceneId: "s01", debutMs: 1450 },
  ],
};

/** `TableauLigneEcrite` : une ligne qui s'écrit, un mot important souligné d'orange, puis la ligne soulignée. */
export const LIGNE_EXEMPLE: ProprietesTableauScene = {
  ...commun,
  dejaEcrits: [],
  preuves: {},
  scene: { id: "s04", page: 2, debutMs: 0, finMs: 4000, premiere: false },
  page: PAGE_LIGNE,
  heures: [{ elementId: "e06", sceneId: "s04", debutMs: 300 }],
  importants: { e06: ["questions"] },
};

/** `TableauBullePreuve` : bulle neutre, phrase testée, ligne de résultat surlignée, « Testé le 09/10 ». */
export const BULLE_EXEMPLE: ProprietesTableauScene = {
  ...commun,
  dejaEcrits: [],
  importants: {},
  scene: { id: "s05", page: 3, debutMs: 0, finMs: 5000, premiere: false },
  page: PAGE_BULLE,
  heures: [{ elementId: "e10", sceneId: "s05", debutMs: 200 }],
  preuves: { e10: { phrase: "Posez une question fermée", testeLe: "2026-10-09" } },
};
