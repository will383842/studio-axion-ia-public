/**
 * D-24 : les six questions posées au monteur. PUR : reconnues sans Claude, répondues avec les seules données reçues.
 * Une donnée absente est dite absente, jamais devinée. Aucune opération, aucun montant.
 */
import type { LigneBilan } from "@/domaine/bilan-facecam";
import { compteRenduMontage, type EntreeCompteRendu } from "@/domaine/compte-rendu-montage";

export type QuestionMontage = "etat" | "prise" | "image" | "grise" | "coupe" | "cout";

export interface DonneesReponse {
  /** Le calcul en cours ; absent : aucun. `heure` : déjà écrite pour être lue. */
  enCours?: { etape: string; heure?: string } | null;
  /** Constats écrits sur la prise ; `[]` : vérifiée, rien à dire ; absent : non vérifiée. */
  constatsPrise?: readonly string[] | null;
  /** Lignes du bilan de la version. */
  lignes?: readonly Pick<LigneBilan, "cle" | "etat" | "message">[] | null;
  avisLog?: string | null;
  compteRendu?: EntreeCompteRendu | null;
}

const normaliser = (t: string) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’-]/g, " ").replace(/[.!?]+\s*$/g, "").replace(/\s+/g, " ").trim();

const VIDEO = "(?:ma|la|cette) video";
const QUESTIONS: readonly [QuestionMontage, RegExp][] = [
  ["etat", new RegExp(`^(?:ou en est (?:${VIDEO}|le montage|on)|(?:${VIDEO} )?(?:est elle|c est) (?:prete|pret))$`)],
  ["prise", /^(?:(?:est ce que )?ma prise est (?:elle )?bonne|la prise est elle bonne)$/],
  ["image", /^qu est ce qui (?:ne va pas|cloche) (?:dans|avec|sur) (?:l image|mon image)$/],
  ["grise", new RegExp(`^pourquoi (?:mon image|l image|${VIDEO}) est (?:elle )?(?:si )?grise$`)],
  ["coupe", /^(?:qu as tu coupe|qu est ce que tu as coupe|(?:tu as|as tu) coupe quoi)$/],
  ["cout", new RegExp(`^(?:combien (?:(?:ca )?a(?: t (?:il|elle))?|ca m a|m a) coute(?: ${VIDEO})?|combien a coute ${VIDEO}|(?:quel est )?le cout(?: de ${VIDEO})?)$`)],
];

const reconnue = (partie: string) => QUESTIONS.find(([, motif]) => motif.test(normaliser(partie)))?.[0] ?? null;

/** Les questions posées, dans l'ordre et une fois chacune, et le reste du message (les ordres), à traiter après. */
export function separerQuestion(demande: string): { questions: QuestionMontage[]; reste: string } {
  // Les séparateurs sont gardés : sans question, le message revient tel quel.
  const morceaux = demande.split(/((?<=[.!?;])\s+|\s+et\s+|\n+)/i);
  const questions: QuestionMontage[] = [];
  let reste = "";
  for (let i = 0; i < morceaux.length; i += 2) {
    const question = reconnue(morceaux[i]);
    if (question === null) reste += (reste ? morceaux[i - 1] : "") + morceaux[i];
    else if (!questions.includes(question)) questions.push(question);
  }
  // « … ? et … » : le « et » resté en tête ne fait pas partie de l'ordre.
  return { questions, reste: questions.length ? reste.trim().replace(/^et\s+/i, "") : demande };
}

export function questionPosee(demande: string): QuestionMontage | null {
  return separerQuestion(demande).questions[0] ?? null;
}

const LIGNES_IMAGE = ["peau", "nettete-visage", "visage-present", "texte-visage"];

function image(x: DonneesReponse): string {
  const lignes = (x.lignes ?? []).filter((l) => LIGNES_IMAGE.includes(l.cle) && l.etat !== "non-verifie");
  if (!lignes.length) return "Non vérifié sur cette version.";
  const defauts = lignes.filter((l) => l.etat !== "bon").map((l) => l.message);
  return defauts.length ? [...new Set(defauts)].join(" ") : "Aucun défaut relevé sur ce qui a été vérifié.";
}

function coupe(x: DonneesReponse): string {
  const c = x.compteRendu ? compteRenduMontage(x.compteRendu).coupe : null;
  if (!c) return "Non mesuré pour cette version.";
  const doutes = c.aVerifier ? ` ${c.aVerifier} à vérifier.` : "";
  if (!c.nombre) return `Aucun passage coupé.${doutes}`;
  const gagne = Math.round(c.gagneSec);
  const total = `${c.nombre} ${c.nombre > 1 ? "passages coupés" : "passage coupé"}${gagne ? `, ${gagne} s gagnées` : ""}`;
  return `${total}${c.details.length ? ` : ${c.details.join(", ")}` : ""}.${doutes}`;
}

const REPONSES: Record<QuestionMontage, (x: DonneesReponse) => string> = {
  etat: ({ enCours }) => (enCours ? `En cours : ${enCours.etape}.${enCours.heure ? ` Prête vers ${enCours.heure}.` : ""}` : "Aucun calcul en cours."),
  prise: ({ constatsPrise }) => (!constatsPrise ? "Je ne l'ai pas vérifié." : constatsPrise.join(" ") || "Je n'ai rien relevé sur cette prise."),
  image,
  grise: ({ avisLog }) => avisLog || "Je ne sais pas le dire pour cette prise.",
  coupe,
  // Le montant ne s'affiche que dans le compte rendu d'une vidéo finie.
  cout: () => "Le coût est dans le compte rendu de la vidéo.",
};

export function repondre(q: QuestionMontage, x: DonneesReponse): string {
  return REPONSES[q](x);
}
