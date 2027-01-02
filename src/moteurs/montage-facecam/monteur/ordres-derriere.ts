/**
 * X-24c, partie pure : comprendre les ordres « mot derrière moi », sans rien appliquer et sans appelant. La phrase ENTIÈRE
 * doit être comprise, sinon `null`. Les mots entre guillemets sont ceux de la personne : jamais lus comme un ordre.
 */
import { motCourt } from "../mot-derriere";

export type OrdreDerriere =
  | { type: "poser"; mot?: string; instantSec?: number }
  | { type: "hauteur"; sens: "plus-haut" | "plus-bas" }
  | { type: "retirer" };

const CITE = /«\s*([^»]*?)\s*»|"\s*([^"]*?)\s*"|“\s*([^”]*?)\s*”/;
const DERRIERE = "derriere (?:moi|ma tete)";
const QUAND = "(?: (ici)| a (\\d{1,2}):([0-5]\\d)| a (\\d{1,3}) ?s(?:ec(?:ondes?)?)?)?";
const POSER = new RegExp(`^(?:mets|met|mettre|place|ecris|affiche|ajoute|pose) (?:(?:le |un )?(?:mot |chiffre |titre )?§|le (?:mot|chiffre|titre)|un (?:mot|chiffre)|(\\d[\\d.,]*(?: ?[%€k])?)) ${DERRIERE}${QUAND}$`);
const RETIRER = new RegExp(`^(?:enleve|retire|supprime|efface) (?:le (?:mot|chiffre|titre)(?: §)?|§) ${DERRIERE}$`);
const RETIRER_LE = /^(?:enleve|retire|supprime|efface)[- ]le$/;
const HAUTEUR = /^(?:(?:mets[- ]le|mets le mot|le mot) )?(?:un (?:petit )?peu )?plus (haut|bas)$/;

const simple = (t: string) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/’/g, "'").replace(/\s+/g, " ").trim().replace(/[ .!]+$/, "");

/** `pose` : la vidéo a déjà un mot derrière ; `instantSec` : l'instant du lecteur. */
export function ordreDerriere(demande: string, x: { pose: boolean; instantSec?: number }): { ordre: OrdreDerriere } | { dire: string } | null {
  const cite = CITE.exec(demande);
  const mot = cite ? (cite[1] ?? cite[2] ?? cite[3]) : undefined;
  const phrase = simple(cite ? demande.replace(CITE, " § ") : demande);

  if (RETIRER.test(phrase) || (x.pose && RETIRER_LE.test(phrase))) return { ordre: { type: "retirer" } };
  const h = HAUTEUR.exec(phrase);
  if (h) return x.pose ? { ordre: { type: "hauteur", sens: h[1] === "haut" ? "plus-haut" : "plus-bas" } } : null;
  const p = POSER.exec(phrase);
  if (!p) return null;
  const [, chiffre, ici, minutes, secondes, seules] = p;
  const dit = mot ?? chiffre;
  if (dit !== undefined && !motCourt(dit)) return { dire: "Un seul mot court, ou un chiffre." };
  if (x.pose) return { dire: "Un seul par vidéo : enlevez l'autre d'abord." };
  const instantSec = ici ? x.instantSec : minutes ? Number(minutes) * 60 + Number(secondes) : seules ? Number(seules) : undefined;
  return { ordre: { type: "poser", ...(dit === undefined ? {} : { mot: dit }), ...(instantSec === undefined ? {} : { instantSec }) } };
}
