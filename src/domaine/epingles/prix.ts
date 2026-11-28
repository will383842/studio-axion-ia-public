/**
 * Refus d'un prix dans une épingle (jamais de prix publié sur Pinterest).
 */
const SIGNE_EURO = /\u20AC/;
const EURO_MOT = /\beuros?\b/i;
const NOMBRE_EUR = /\d\s*k?\s*eur\b/i;
// « HT », « TTC », « H.T. », « T.T.C. » en MAJUSCULES, mot entier. Sensible à la casse : « html » ou « HTML » ne déclenchent rien.
const MENTIONS_HT_TTC = /\b(?:HT|TTC|H\.T\.|T\.T\.C\.)(?![A-Za-z])/;

/** Vrai si ce texte porte un prix (signe euro, « euros », un montant en euros, ou une mention HT/TTC). « prix » ou « tarif » seuls ne déclenchent rien. */
export function contientPrix(texte: string): boolean {
  const t = texte.normalize("NFKC").replace(/[\u00A0\u202F\u2007]/g, " ");
  return SIGNE_EURO.test(t) || EURO_MOT.test(t) || NOMBRE_EUR.test(t) || MENTIONS_HT_TTC.test(t);
}
