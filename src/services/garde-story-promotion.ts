/**
 * Garde commune des appelants de `client.promouvoir` : une story en brouillon n'est jamais programmée quand l'interrupteur
 * `zernio.stories` est éteint, absent ou illisible. Pur : l'interrupteur est passé en paramètre (aucun service serveur).
 */
import type { PostZernio } from "@/fournisseurs/publication/zernio-client";

export const RAISON_STORY_ETEINTE = "STORY_ETEINTE : les stories ne sont pas ouvertes, la story reste en brouillon, rien n'a été programmé.";

/** Vrai si une des plateformes du post porte `contentType: "story"`. */
export const postEstStory = (post: Pick<PostZernio, "platforms"> | undefined): boolean =>
  (Array.isArray(post?.platforms) ? post.platforms : []).some((p) => p.platformSpecificData?.contentType === "story");

/** Seul `true` exact allume ; interrupteur non branché, faux, autre valeur ou lecture en échec = éteint. */
export async function storiesAllumees(lire?: () => boolean | Promise<boolean>): Promise<boolean> {
  try {
    return lire ? (await lire()) === true : false;
  } catch {
    return false;
  }
}

/**
 * Contrôle avant promotion d'un post de LISTE, sans aucune requête : seul `platformSpecificData.contentType` du post déjà listé
 * est lu (jamais de relecture). Interrupteur allumé : aucune lecture non plus. Éteint ou illisible et post « story » : refus.
 * Le débit reste celui d'origine (GET avant + PUT + GET après).
 */
export async function refuserStoryListee(post: PostZernio, storiesActives?: () => boolean | Promise<boolean>): Promise<boolean> {
  if (!postEstStory(post)) return false;
  return !(await storiesAllumees(storiesActives));
}
