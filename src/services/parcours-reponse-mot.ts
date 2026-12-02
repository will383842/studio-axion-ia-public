/**
 * RÉPONSE PRIVÉE AU MOT D'UNE PUBLICATION (T10 PR3) : porte posée devant le chemin existant du parcours (commentaire → message privé avec le guide lié).
 * Elle ne parle ni à Zernio ni au site : elle DÉCIDE (domaine pur) et tient le registre « une seule réponse par personne et par publication ».
 *
 * Règles de sûreté :
 *  - Éteint par défaut : `reponseAutoMot` de la publication absent = éteint ; l'interrupteur global du parcours doit aussi être allumé (passé par l'appelant).
 *  - Le registre `parcours.reponse-mot-publication` ne contient QUE : une empreinte HMAC de la personne + l'identifiant de NOTRE publication → empreinte du commentaire
 *    et date. Jamais d'identifiant brut de personne ou de commentaire, jamais de texte, de pseudo ni d'adresse.
 *  - Lecture, décision et réservation dans UN SEUL verrou : deux commentaires simultanés de la même personne ne passent pas tous les deux.
 *  - La clé de la personne est l'empreinte de la RACINE de son dossier (stable à travers les rotations de clés), jamais la forme courante.
 *  - La place réservée est libérée par l'appelant si l'événement est clos sans envoi ; les entrées expirées sont retirées à l'expiration des conversations et effacées avec le dossier opposé.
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
  /** Empreinte de la RACINE du dossier de la personne (stable, jamais son identifiant brut). */
  empreinteAuteur: string;
  maintenantMs: number;
}

const texte = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);
const empreinteCommentaire = (id: string): string => createHash("sha256").update(`reponse-mot/commentaire/v1\0${id}`, "utf8").digest("hex").slice(0, 32);
const cleRegistre = (racine: string, publicationId: string): string => `${racine}|${publicationId}`;

/**
 * Décide, et pour une réponse autorisée réserve la place de la personne sur cette publication. Toute panne de lecture ou d'écriture
 * donne le silence « indisponible » (échec fermé) : jamais un envoi sur un état incertain. L'appelant REPORTE alors l'événement.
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
      const pre = decisionReponseMot({ interrupteurGlobal: e.interrupteurGlobal, reseau, idPostPlateforme: post, texteCommentaire: texte(e.charge.motSeul), publications, dejaServi: false });
      if (pre.action !== "repondre") return pre;
      const cle = cleRegistre(e.empreinteAuteur, pre.publicationId);
      const ancien = registre[cle];
      if (ancien) return ancien.ref === ref ? pre : ({ action: "silence", motif: "deja_servi" } as const);
      if (ref === null) return { action: "silence", motif: "commentaire_sans_id" } as const; // sans identifiant de commentaire, l'unicité n'est pas garantissable : fermé
      await ecrireParametre(PARAM_REPONSES_MOT_PUBLICATION, { ...registre, [cle]: { ref, le: new Date(e.maintenantMs).toISOString() } });
      return pre;
    });
  } catch {
    return { action: "silence", motif: "indisponible" };
  }
}

/** Libère la place réservée par CE commentaire quand l'événement est clos sans aucun envoi. Sans effet si la place appartient à un autre commentaire. Meilleur effort. */
export async function libererPlaceReponseMot(o: { empreinteAuteur: string; publicationId: string; idCommentaire: string | null | undefined }): Promise<void> {
  const id = texte(o.idCommentaire);
  if (id === null) return;
  try {
    await sousVerrou(async () => {
      const registre = await lireParametre<Registre>(PARAM_REPONSES_MOT_PUBLICATION, {});
      const cle = cleRegistre(o.empreinteAuteur, o.publicationId);
      if (registre[cle]?.ref !== empreinteCommentaire(id)) return;
      const { [cle]: _retire, ...reste } = registre;
      await ecrireParametre(PARAM_REPONSES_MOT_PUBLICATION, reste);
    });
  } catch {
    /* la place reste prise : fermé */
  }
}

/** Efface toutes les places d'un dossier (racine) : dossier opposé ou effacé. Meilleur effort. */
export async function effacerPlacesReponseMot(racine: string): Promise<void> {
  try {
    await sousVerrou(async () => {
      const registre = await lireParametre<Registre>(PARAM_REPONSES_MOT_PUBLICATION, {});
      const gardees = Object.entries(registre).filter(([k]) => !k.startsWith(`${racine}|`));
      if (gardees.length === Object.keys(registre).length) return;
      await ecrireParametre(PARAM_REPONSES_MOT_PUBLICATION, Object.fromEntries(gardees));
    });
  } catch {
    /* meilleur effort */
  }
}

/** Retire les places plus vieilles que `dureeMs` (même durée que l'expiration des conversations). Rend le nombre d'entrées retirées. Meilleur effort. */
export async function retirerPlacesExpireesReponseMot(maintenantMs: number, dureeMs: number): Promise<number> {
  try {
    return await sousVerrou(async () => {
      const registre = await lireParametre<Registre>(PARAM_REPONSES_MOT_PUBLICATION, {});
      const gardees = Object.entries(registre).filter(([, v]) => {
        const t = Date.parse(v.le);
        return Number.isFinite(t) && maintenantMs - t <= dureeMs;
      });
      const retirees = Object.keys(registre).length - gardees.length;
      if (retirees > 0) await ecrireParametre(PARAM_REPONSES_MOT_PUBLICATION, Object.fromEntries(gardees));
      return retirees;
    });
  } catch {
    return 0;
  }
}
