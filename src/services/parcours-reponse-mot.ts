/**
 * RÉPONSE PRIVÉE AU MOT D'UNE PUBLICATION (T10 PR3) : porte posée devant le chemin existant du parcours (commentaire → message privé avec le guide lié).
 * Elle ne parle ni à Zernio ni au site : elle DÉCIDE (domaine pur) et tient le registre « une seule réponse par personne et par publication ».
 *
 * Règles de sûreté :
 *  - Éteint par défaut : `reponseAutoMot` de la publication absent = éteint ; l'interrupteur global du parcours doit aussi être allumé (passé par l'appelant).
 *  - Le registre `parcours.reponse-mot-publication` ne contient QUE : une empreinte HMAC de la personne + l'identifiant de NOTRE publication → empreinte du commentaire
 *    et date. Jamais d'identifiant brut de personne ou de commentaire, jamais de texte, de pseudo ni d'adresse.
 *  - Lecture, décision et réservation dans UN SEUL verrou : deux commentaires simultanés de la même personne ne passent pas tous les deux.
 *  - Un même commentaire rejoué (report, réessai) repasse la porte ; un AUTRE commentaire de la même personne sur la même publication est écarté.
 *  - Journal et erreurs : des codes seulement (motif de silence), jamais de donnée de personne.
 */
import "server-only";
import { createHash } from "node:crypto";
import { decisionReponseMot, type DecisionReponseMot } from "@/domaine/guide-reseau/reponse-mot-publication";
import { depots, ecrireParametre, lireParametre, sousVerrou } from "./_commun";

export const PARAM_REPONSES_MOT_PUBLICATION = "parcours.reponse-mot-publication";

type Registre = Record<string, { ref: string; le: string }>;

export interface EntreePorteMot {
  /** Interrupteur global du parcours (PARCOURS_CONVERSATION_ENABLED), déjà évalué par l'appelant. */
  interrupteurGlobal: boolean;
  /** Charge du commentaire reçu (réseau, post, mot canonique). */
  charge: Record<string, unknown>;
  /** Empreinte HMAC de la personne (jamais son identifiant brut). */
  empreinteAuteur: string;
  maintenantMs: number;
}

const texte = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);
const empreinteCommentaire = (id: string): string => createHash("sha256").update(`reponse-mot/commentaire/v1\0${id}`, "utf8").digest("hex").slice(0, 32);

/**
 * Décide, et pour une réponse autorisée réserve la place de la personne sur cette publication. Toute panne de lecture ou d'écriture
 * donne le silence (échec fermé) : jamais un envoi sur un état incertain.
 */
export async function porteReponseMotPublication(e: EntreePorteMot): Promise<DecisionReponseMot> {
  const reseau = texte(e.charge.reseau) ?? "";
  const post = texte(e.charge.idPostPlateforme);
  const idCommentaire = texte(e.charge.idCommentaire);
  try {
    return await sousVerrou(async () => {
      const publications = await depots().publications.lister();
      const registre = await lireParametre<Registre>(PARAM_REPONSES_MOT_PUBLICATION, {});
      const ref = idCommentaire === null ? null : empreinteCommentaire(idCommentaire);
      // La publication visée est connue avant la décision finale : on lit la place de cette personne sur CETTE publication.
      const pre = decisionReponseMot({ interrupteurGlobal: e.interrupteurGlobal, reseau, idPostPlateforme: post, texteCommentaire: texte(e.charge.motSeul), publications, dejaServi: false });
      if (pre.action !== "repondre") return pre;
      const cle = `${e.empreinteAuteur}|${pre.publicationId}`;
      const ancien = registre[cle];
      if (ancien && ancien.ref !== ref) return { action: "silence", motif: "deja_servi" } as const;
      if (!ancien) {
        if (ref === null) return { action: "silence", motif: "deja_servi" } as const; // sans identifiant de commentaire, on ne peut pas garantir l'unicité : fermé
        await ecrireParametre(PARAM_REPONSES_MOT_PUBLICATION, { ...registre, [cle]: { ref, le: new Date(e.maintenantMs).toISOString() } });
      }
      return pre;
    });
  } catch {
    return { action: "silence", motif: "indisponible" };
  }
}
