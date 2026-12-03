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
 * Contrôle avant promotion d'un post de LISTE. Interrupteur allumé : aucune lecture. Éteint : si le post liste porte
 * `platformSpecificData` il fait foi ; sinon il est relu (un GET) avant de conclure « pas une story ». Une lecture qui échoue
 * relance l'erreur d'origine (rien n'est promu). `lectures` = nombre de GET ajoutés, à compter dans le débit.
 */
export async function controlerStoryAvantPromotion(
  post: PostZernio,
  d: { storiesActives?: () => boolean | Promise<boolean>; lirePost: (id: string) => Promise<PostZernio> },
): Promise<{ refus: boolean; lectures: number; allumees: boolean }> {
  if (await storiesAllumees(d.storiesActives)) return { refus: false, lectures: 0, allumees: true };
  const sansPrecision = !(Array.isArray(post.platforms) ? post.platforms : []).some((p) => p.platformSpecificData !== undefined);
  if (!sansPrecision) return { refus: postEstStory(post), lectures: 0, allumees: false };
  const lu = await d.lirePost(post._id);
  return { refus: postEstStory(lu), lectures: 1, allumees: false };
}
