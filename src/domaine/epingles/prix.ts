/**
 * Refus d'un prix dans une épingle (jamais de prix publié sur Pinterest).
 */
// Tout signe monétaire Unicode (€, $, £, ₠…).
const SIGNE_MONETAIRE = /\p{Sc}/u;
const EURO_MOT = /\beuros?\b/i;
const NOMBRE_EUR = /\d\s*k?\s*eur\b/i;
// « HT », « TTC », « H.T. », « T.T.C. » en MAJUSCULES, mot entier. Sensible à la casse : « html » ou « HTML » ne déclenchent rien.
const MENTIONS_HT_TTC = /\b(?:HT|TTC|H\.T\.?|T\.T\.C\.?)(?![A-Za-z])/;
// Après un nombre, toute casse et points facultatifs : « 1490 ht », « 990 t.t.c ».
const NOMBRE_HT_TTC = /\d\s*(?:h\.?\s?t|t\.?\s?t\.?\s?c)\.?(?![a-z])/i;
// « Prix : 1490 », « tarif 990 ».
const PRIX_CHIFFRE = /\b(?:prix|tarifs?)\s*:?\s*(?:de\s+|à\s+)?\d/i;
// Caractères invisibles (espace sans largeur, trait d'union conditionnel…) qui couperaient un mot.
const INVISIBLES = /\p{Default_Ignorable_Code_Point}/gu;
// Lettres cyrilliques et grecques identiques à des lettres latines (contournement par homoglyphe).
const HOMOGLYPHES: Record<string, string> = {
  а: "a", е: "e", о: "o", р: "p", с: "c", у: "y", х: "x", к: "k", т: "t", н: "h", в: "b", м: "m", і: "i", ѕ: "s", ј: "j",
  А: "A", Е: "E", О: "O", Р: "P", С: "C", У: "Y", Х: "X", К: "K", Т: "T", Н: "H", В: "B", М: "M", І: "I", Ѕ: "S", Ј: "J",
  α: "a", ε: "e", ο: "o", ρ: "p", τ: "t", υ: "u", κ: "k", ν: "v", ι: "i",
  Α: "A", Ε: "E", Ο: "O", Ρ: "P", Τ: "T", Υ: "Y", Κ: "K", Ν: "N", Ι: "I", Η: "H", Μ: "M", Χ: "X", Β: "B",
};
const RE_HOMOGLYPHES = new RegExp(`[${Object.keys(HOMOGLYPHES).join("")}]`, "g");

/** Texte ramené à sa forme lisible : NFKC, sans caractères invisibles, homoglyphes remplacés, espaces insécables en espaces. */
export function texteNormalisePrix(texte: string): string {
  return texte
    .normalize("NFKC")
    .replace(INVISIBLES, "")
    .replace(RE_HOMOGLYPHES, (c) => HOMOGLYPHES[c])
    .replace(/[\u00A0\u202F\u2007]/g, " ");
}

/** Vrai si ce texte porte un prix (signe monétaire, « euros », un montant en euros, HT/TTC, ou « prix »/« tarif » suivi d'un nombre). « prix » ou « tarif » seuls ne déclenchent rien. */
export function contientPrix(texte: string): boolean {
  const t = texteNormalisePrix(texte);
  return SIGNE_MONETAIRE.test(t) || EURO_MOT.test(t) || NOMBRE_EUR.test(t) || MENTIONS_HT_TTC.test(t) || NOMBRE_HT_TTC.test(t) || PRIX_CHIFFRE.test(t);
}
