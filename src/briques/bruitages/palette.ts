/**
 * Les dix bruitages sobres de la face caméra (D-11). PUR. Tous CC0, aucun fichier ajouté au dépôt.
 * Une `cle` vide = le son n'est pas encore rangé dans le stockage privé : son rôle est absent, on s'en passe.
 */
export interface SonPalette {
  id: string;
  role: "clic" | "coche" | "souffle" | "goutte" | "feutre" | "frappe" | "ding" | "grave";
  cle: string;
  mime: "audio/wav";
  dureeSec: number;
  source: string;
  licence: "CC0-1.0";
  sha256: string;
  releveLe: string;
}

const KENNEY = "Kenney « Interface Sounds » / « UI Audio » (studio-rendu, sons de l'interface claire)";
const STUDIO_SYNTHESE = "création du studio par synthèse (studio-rendu, sons de l'interface claire)";
const BANQUE = "création du studio par synthèse (public/bruitages)";

const son = (id: string, role: SonPalette["role"], cle: string, dureeSec: number, source: string, sha256: string): SonPalette => ({
  id, role, cle, mime: "audio/wav", dureeSec, source, licence: "CC0-1.0", sha256, releveLe: "2027-01-01",
});

export const PALETTE: readonly SonPalette[] = Object.freeze([
  son("clic-1", "clic", "", 0.097125, KENNEY, "7bb138c1ac043d6800679c5b6a3bc322f0ab42f802d205ac32fb5f88a65f4cf6"),
  son("clic-2", "clic", "", 0.011625, KENNEY, "cc27cf9b4d0a74879fc44eb673d8c313e68a76b6bf4702ad6edb82acbe4c7a65"),
  son("coche-1", "coche", "", 0.020333, KENNEY, "fceb2ee5e2c68066ed138832de1a95a421afcf634e3f1da311f906da86d2087c"),
  son("ding-1", "ding", "", 0.37, STUDIO_SYNTHESE, "fa0beec01fbc4be7a6eb6768f6803f765aa0cb0369201641df1f811fddc24a1d"),
  son("feutre-1", "feutre", "", 0.32, STUDIO_SYNTHESE, "6f332916b17771d34743f9219c49f0fca6bd1e854e62d7a07fce9f624cb54a71"),
  son("goutte-1", "goutte", "", 0.188188, KENNEY, "acaa47c01463ab04a8dfdc19cded1ba20ae2abb5411538819f5c66ff302ac7cf"),
  son("souffle-1", "souffle", "/bruitages/illustration-forte-1.wav", 0.24, BANQUE, "6004477aed2a0600dd1209ca551495aa041b124a43727c537ae74846435219c0"),
  son("souffle-2", "souffle", "/bruitages/illustration-forte-3.wav", 0.22, BANQUE, "9e64bafa5770c9f67dca911603dc482de9eed8048741f6d56a5a329f2ecced5a"),
  son("frappe-1", "frappe", "/bruitages/chiffre-1.wav", 0.09, BANQUE, "130cb36eb976c905a8722e85ce02802e148afe43762f00a744bb32df6d5b075e"),
  son("grave-1", "grave", "/bruitages/impact-1.wav", 0.16, BANQUE, "46d24155b39956661bcd370102da7344ce187e5b70a7a925d616a1f4b3a4697b"),
]);

export const DUREE_MAX_SEC = 0.4;

/** Un son sans source, sans licence, sans empreinte ou trop long est écarté. */
export function sonValide(s: SonPalette): boolean {
  return s.source.trim() !== "" && s.licence === "CC0-1.0" && /^[0-9a-f]{64}$/.test(s.sha256) && s.dureeSec > 0 && s.dureeSec <= DUREE_MAX_SEC;
}
