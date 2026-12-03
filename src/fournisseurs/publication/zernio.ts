/**
 * PUBLICATION RÉELLE PAR ZERNIO (z1p). Fournisseur « zernio » du registre ; s'appuie sur le client à liste fermée (z1c).
 *
 * - Brouillon d'abord (`isDraft: true`) ; la promotion en « programmé » est faite plus tard par le client (D5).
 *   Jamais `publishNow`, jamais `facebookSettings.draft` ni `tiktokSettings.draft`.
 * - Clé d'idempotence neutre (D4) : `Idempotency-Key: studio-<hex>`. Après une erreur 5xx ou un délai dépassé : la
 *   liste des posts est LUE (retrouver `metadata.studioCle`) avant toute conclusion ; jamais de renvoi à l'aveugle.
 * - Sans clé : le fournisseur n'est pas inscrit (voir `inscription.ts`), la simulation reste.
 */
import { BASE_PUBLIQUE } from "@/domaine/site-videos/contrat";
import { cleEnvoiPublication } from "@/domaine/outil-publication";
import { CLE_PREMIER_COMMENTAIRE_COUPE } from "@/domaine/interrupteurs/registre";
import type { StatutPublication } from "@/domaine/types";
import type { CanalPublication, DemandePublication, EtatPublicationExterne, FournisseurPublication } from "../types";
import { creerClientZernio, enteteIdempotenceStudio, type ClientZernio, type OptionsClientZernio, type PostZernio } from "./zernio-client";
import { analyserCible, compteLinkedinEstProfil, corpsPostZernio, lireCreateurTiktok, mediasDemandes, plateformeZernio, premierCommentaireTransmissibleZernio, type CreateurTiktok, type DemandeZernio } from "./zernio-corps";
import { ErreurZernio } from "./zernio-erreurs";
import { exigerCorpsSansMotInterdit } from "./zernio-filtre";
import { appliquerSeoGeo, CLE_SEO_GEO_ACTIF } from "./zernio-seo";
import { phraseRefusControle, type ResultatControleDepart } from "@/domaine/epingles/controle-avant-depart";
import { pageInterdite, type PagesInterdites } from "./zernio-pages-interdites";
import { choisirCompteOrganisationLinkedin, type CandidatOrganisationLinkedin } from "./zernio-linkedin";
import { lecteurMediaParDefaut, televerserMedias, type LecteurMedia } from "./zernio-medias";
import { CLE_REGLAGES_YOUTUBE, CLE_YOUTUBE_ACTIF, lireReglagesYoutube, youtubeActifBrut, type ReglagesYoutube } from "./zernio-youtube";

const HEX_64 = /^[0-9a-f]{64}$/;

export interface OptionsPublicationZernio {
  /** Client déjà construit (tests) ; sinon créé avec la clé et `client`. */
  clientPret?: ClientZernio;
  client?: Partial<OptionsClientZernio>;
  lire?: LecteurMedia;
  maintenant?: () => number;
  /** Pages Facebook jamais ciblées (tests) ; sinon la liste du dépôt. */
  pagesInterdites?: PagesInterdites;
  /** Lecture du réglage « premier commentaire coupé » (tests) ; sinon la lecture du réglage en base. */
  lirePremierCommentaireCoupe?: () => Promise<unknown>;
  /** Lecture de l'interrupteur et des réglages YouTube (tests) ; sinon la lecture en base. */
  lireYoutube?: () => Promise<{ actif: unknown; reglages: unknown }>;
  /** Pinterest : lecture du domaine du site (tests) ; sinon le réglage `site.domaine`, par défaut l'hôte de `BASE_PUBLIQUE`. */
  lireDomaineSite?: () => Promise<unknown>;
  /** Interrupteur Pinterest (tests) ; sinon le réglage `zernio.pinterest_actif` (défaut : fermé). */
  lirePinterestActif?: () => Promise<unknown>;
  /** Interrupteur SEO/GEO (tests) ; sinon le réglage `publication.seo_geo_actif` (défaut : éteint). */
  lireSeoGeoActif?: () => Promise<unknown>;
  /**
   * Contrôle avant départ (lecture de la page cible, à la périphérie), appelé juste avant les appels réseau Zernio.
   * Absent = aucun contrôle. Résultat avec un constat bloquant = refus clair, rien n'est envoyé. Exception ou `undefined` = on envoie.
   */
  controleAvantDepart?: (d: DemandeZernio) => Promise<ResultatControleDepart | undefined>;
}

const DELAI_LECTURE_COUPE_MS = 500;

/** Lecture à chaque envoi, sans jamais bloquer : exception, lenteur ou valeur illisible = faux (le premier commentaire part). */
async function premierCommentaireCoupe(lecture: () => Promise<unknown>): Promise<boolean> {
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  try {
    const attente = new Promise<undefined>((r) => { minuteur = setTimeout(() => r(undefined), DELAI_LECTURE_COUPE_MS); });
    return (await Promise.race([lecture(), attente])) === true;
  } catch {
    return false;
  } finally {
    clearTimeout(minuteur);
  }
}

const lireReglagePremierCommentaireCoupe = async (): Promise<unknown> => (await import("@/services/_commun")).lireParametre<unknown>(CLE_PREMIER_COMMENTAIRE_COUPE, false);

const lireYoutubeEnBase = async (): Promise<{ actif: unknown; reglages: unknown }> => {
  const { lireParametre } = await import("@/services/_commun");
  return { actif: await lireParametre<unknown>(CLE_YOUTUBE_ACTIF, false), reglages: await lireParametre<unknown>(CLE_REGLAGES_YOUTUBE, null) };
};

export const CLE_PINTEREST_ACTIF = "zernio.pinterest_actif";
const lirePinterestActifEnBase = async (): Promise<unknown> => (await import("@/services/_commun")).lireParametre<unknown>(CLE_PINTEREST_ACTIF, false);

const lireSeoGeoActifEnBase = async (): Promise<unknown> => (await import("@/services/_commun")).lireParametre<unknown>(CLE_SEO_GEO_ACTIF, false);

/** Pinterest : porte du fournisseur. Lecture bornée à 500 ms ; exception, délai ou valeur autre que `true` = fermé, rien n'est envoyé. */
async function verifierPinterestPermis(lecture: () => Promise<unknown>): Promise<void> {
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  let ouvert = false;
  try {
    const attente = new Promise<undefined>((r) => { minuteur = setTimeout(() => r(undefined), DELAI_LECTURE_COUPE_MS); });
    ouvert = (await Promise.race([lecture(), attente])) === true;
  } catch {
    ouvert = false;
  } finally {
    clearTimeout(minuteur);
  }
  if (!ouvert) throw new ErreurZernio("refuse", "Pinterest : l'envoi est éteint (réglage à allumer). Rien n'a été envoyé.");
}

/** Domaine du site pour le lien d'une épingle : réglage `site.domaine`, sinon l'hôte public du site. Illisible ou vide = tout lien refusé. */
async function domaineDuSite(lecture: () => Promise<unknown>, borne = true): Promise<string> {
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  try {
    // Non bornée (Pinterest, comportement d'origine d'avant #1991) ou bornée à 500 ms (SEO/GEO sur les autres réseaux).
    const attente = borne ? new Promise<undefined>((r) => { minuteur = setTimeout(() => r(undefined), DELAI_LECTURE_COUPE_MS); }) : undefined;
    const v = await (attente ? Promise.race([lecture(), attente]) : lecture());
    return typeof v === "string" ? v.trim() : "";
  } catch {
    return "";
  } finally {
    clearTimeout(minuteur);
  }
}
const lireDomaineSiteEnBase = async (): Promise<unknown> => {
  const { lireParametre } = await import("@/services/_commun");
  return lireParametre<unknown>("site.domaine", new URL(BASE_PUBLIQUE).host);
};

/** YouTube Shorts : lecture bornée à 500 ms ; exception, délai ou interrupteur autre que `true` = éteint, rien n'est envoyé. */
async function reglagesYoutubeSiPermis(lecture: () => Promise<{ actif: unknown; reglages: unknown }>): Promise<ReglagesYoutube> {
  const eteint = () => new ErreurZernio("refuse", "YouTube Shorts : l'envoi est éteint (réglage à allumer). Rien n'a été envoyé.");
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  let lu: { actif: unknown; reglages: unknown } | undefined;
  try {
    const attente = new Promise<undefined>((r) => { minuteur = setTimeout(() => r(undefined), DELAI_LECTURE_COUPE_MS); });
    lu = await Promise.race([lecture(), attente]);
  } catch {
    throw eteint();
  } finally {
    clearTimeout(minuteur);
  }
  if (!lu || !youtubeActifBrut(lu.actif)) throw eteint();
  const reglages = lireReglagesYoutube(lu.reglages);
  if (!reglages) throw new ErreurZernio("refuse", "YouTube : réglages pas encore choisis. Rien n'a été envoyé.");
  return reglages;
}

/** Statut Studio d'un statut Zernio. */
export function statutDepuisZernio(statut: string | undefined): StatutPublication {
  switch ((statut ?? "").toLowerCase()) {
    case "published":
      return "publiee";
    case "scheduled":
    case "publishing":
      return "programmee";
    case "failed":
    case "partial":
    case "cancelled":
      return "echec";
    default:
      return "brouillon";
  }
}

function etatDepuisPost(p: PostZernio): EtatPublicationExterne {
  const cible = p.platforms[0];
  const accountId = cible ? (typeof cible.accountId === "string" ? cible.accountId : cible.accountId?._id) : undefined;
  return {
    idExterne: p._id,
    canalId: accountId,
    statut: statutDepuisZernio(p.status),
    date: p.scheduledFor,
    envoyeeLe: typeof cible?.publishedAt === "string" ? cible.publishedAt : undefined,
    lien: cible?.platformPostUrl || undefined,
    erreur: cible?.errorMessage,
    texte: p.content,
    creeeLe: typeof p.createdAt === "string" ? p.createdAt : undefined,
  };
}

/**
 * Clé neutre en hexadécimal : celle du service si elle l'est, sinon dérivée de `cleEnvoi` (identifiant stable de l'envoi).
 * Sans `cleEnvoi` : refus. `fichierCle` est une adresse signée qui change à chaque signature : jamais une base de clé.
 */
function cleHex(d: DemandePublication): string {
  if (!d.cleEnvoi?.trim()) throw new ErreurZernio("refuse", "Cet envoi n'a pas d'empreinte (clé d'envoi) : rien n'a été envoyé.");
  if (HEX_64.test(d.cleEnvoi)) return d.cleEnvoi;
  return cleEnvoiPublication(d.cleEnvoi, d.reseau, d.date, d.cible ?? d.canalId ?? null);
}

// En-tête x-request-id : ce fournisseur n'en pose AUCUN aujourd'hui. Si un jour il en pose un, la valeur doit d'abord
// passer par `motsInterditsEnvoi` (zernio-filtre) avant d'être transmise au client.
export function creerPublicationZernio(cle: string, options: OptionsPublicationZernio = {}): FournisseurPublication {
  const client = options.clientPret ?? creerClientZernio({ cle, ...options.client });
  const lire = options.lire ?? lecteurMediaParDefaut;
  const maintenant = () => options.maintenant?.() ?? Date.now();

  async function retrouver(studioCle: string): Promise<PostZernio | undefined> {
    // Limite connue : seuls les 50 derniers posts sont lus (le client ne filtre pas par compte ni par date). Un envoi
    // plus ancien que ces 50 posts resterait « à vérifier » : jamais de renvoi automatique dans ce cas.
    const posts = await client.listerPosts({ limit: 50 });
    return posts.find((p) => p.metadata?.studioCle === studioCle);
  }

  return {
    id: "zernio",
    type: "publication",
    nom: "Publication (Zernio)",
    reelPrevu: "Zernio",
    mode: "reel",
    capacites: { asynchrone: false, accordExige: false },

    async envoyer(demande: DemandeZernio) {
      // Lecture lancée tout de suite, jamais attendue ici (ne rejette jamais) : elle se fait pendant les appels réseau ci-dessous.
      const coupeP = premierCommentaireCoupe(options.lirePremierCommentaireCoupe ?? lireReglagePremierCommentaireCoupe);
      const hex = cleHex(demande);
      let d: DemandeZernio = { ...demande, cleEnvoi: hex };
      // SEO/GEO (éteint par défaut) : lectures lancées tout de suite et bornées à 500 ms (ne rejettent jamais), attendues seulement au moment d'appliquer.
      const seoP = premierCommentaireCoupe(options.lireSeoGeoActif ?? lireSeoGeoActifEnBase);
      const lireDomaine = options.lireDomaineSite ?? lireDomaineSiteEnBase;
      // Domaine : Pinterest seulement, lu à chaque envoi, attente d'origine non bornée (interrupteur éteint = comportement d'avant #1991).
      // Les autres réseaux ne le lisent que si l'interrupteur SEO/GEO est allumé (lecture bornée à 500 ms, au moment d'appliquer).
      const pinterest = plateformeZernio(d.reseau) === "pinterest";
      let domainePinterestP: Promise<string> | undefined;
      const instant = maintenant();
      const cible = analyserCible(d.cible ?? d.canalId);
      // YouTube Shorts : porte du fournisseur, AVANT le premier corps et tout appel client (les autres réseaux ne lisent rien ici).
      const youtube = plateformeZernio(d.reseau) === "youtube" ? await reglagesYoutubeSiPermis(options.lireYoutube ?? lireYoutubeEnBase) : undefined;
      // Pinterest : porte du fournisseur (interrupteur fermé par défaut), AVANT tout corps et tout appel client.
      if (plateformeZernio(d.reseau) === "pinterest") await verifierPinterestPermis(options.lirePinterestActif ?? lirePinterestActifEnBase);
      // Lancée juste après la porte Pinterest (même ordre qu'avant #1991).
      if (pinterest) domainePinterestP = domaineDuSite(lireDomaine, false);
      // Pinterest : domaine du site lu à chaque envoi.
      const domaineSite = domainePinterestP ? await domainePinterestP : undefined;
      // Contrôle avant départ : page cible lue par la périphérie (jamais ici). Bloquant = refus ; doute ou panne = on envoie.
      if (options.controleAvantDepart) {
        let controle: ResultatControleDepart | undefined;
        try {
          controle = await options.controleAvantDepart(d);
        } catch {
          controle = undefined;
        }
        if (controle && !controle.ok) throw new ErreurZernio("refuse", `${phraseRefusControle(controle)} Rien n'a été envoyé.`);
      }
      // 1. Tout refus pur, avant le réseau (TikTok : réglages fictifs prudents, remplacés par les vrais ensuite).
      const niveau = d.niveauConfidentialiteTiktok ?? "";
      const prudent: CreateurTiktok = { privacyLevels: [niveau], allowComment: false, allowDuet: false, allowStitch: false };
      corpsPostZernio(d, { maintenant: instant, createurTiktok: prudent, profilLinkedinProuve: true, youtube, domaineSite });
      // LinkedIn profil : prouvé par la lecture du compte (jamais présumé).
      const profilLinkedinProuve = cible.profilLinkedin ? compteLinkedinEstProfil((await client.listerComptes()).find((c) => c._id === cible.accountId)) : false;
      const demandes = mediasDemandes(d);
      // 2. Réglages du créateur TikTok, puis médias.
      const createurTiktok = plateformeZernio(d.reseau) === "tiktok" ? lireCreateurTiktok(await client.infoCreateurTiktok(cible.accountId)) : undefined;
      const hotesPublics = new Set<string>();
      const medias = await televerserMedias(client, lire, demandes, hotesPublics);
      // Seule attente de la lecture : juste avant la création (au plus 500 ms, en pratique déjà terminée).
      const coupe = await coupeP;
      // SEO/GEO : seul `true` allume ; UTM sur les liens du site et premier commentaire du service, jamais le texte, le titre ni l'alt.
      const avantSeo = d;
      if (await seoP) d = appliquerSeoGeo(d, { domaineSite: domainePinterestP ? await domainePinterestP : await domaineDuSite(lireDomaine) });
      const optionsCorps = { maintenant: instant, createurTiktok, medias, hotesPublics, profilLinkedinProuve, premierCommentaireCoupe: coupe, youtube, domaineSite };
      let corps;
      try {
        corps = corpsPostZernio(d, optionsCorps);
        // Le filtre du client (lien d'épingle, etc.) ne doit pas refuser à cause du SEO : même repli.
        if (d !== avantSeo) exigerCorpsSansMotInterdit(corps, "SEO/GEO");
      } catch (e) {
        // L'envoi ne doit jamais échouer à cause du SEO (ex. mot interdit dans le slug d'un lien) : retour à la demande d'avant le SEO.
        if (d === avantSeo || !(e instanceof ErreurZernio)) throw e;
        d = avantSeo;
        corps = corpsPostZernio(d, optionsCorps);
      }
      // 3. Création, clé d'idempotence neutre. Sous essai borné : brouillon seul, compte de l'essai seul, refus AVANT l'appel.
      await (await import("@/services/essai-zernio")).verifierCorpsSousEssai(corps);
      let resultat;
      try {
        resultat = await client.creerPost(corps, enteteIdempotenceStudio(hex));
      } catch (e) {
        if (e instanceof ErreurZernio && e.code === "a-verifier") {
          // État inconnu : lire d'abord. Trouvé = envoi réussi ; sinon l'envoi reste « à vérifier » (aucun renvoi automatique).
          const trouve = await retrouver(hex);
          if (trouve) return { idExterne: trouve._id, via: "zernio" as const, statut: statutDepuisZernio(trouve.status) === "brouillon" ? ("brouillon" as const) : ("programmee" as const), ...commentaire(d, coupe) };
        }
        if (e instanceof ErreurZernio && e.code === "doublon" && e.existingPostId) {
          // Le doublon est jugé par compte : le post d'origine peut être celui d'une autre page. On relit et on compare la clé.
          let origine: PostZernio | undefined;
          try {
            origine = await client.lirePost(e.existingPostId);
          } catch {
            origine = undefined;
          }
          if (origine?.metadata?.studioCle === hex) return { idExterne: origine._id, via: "zernio" as const, statut: statutDepuisZernio(origine.status) === "brouillon" ? ("brouillon" as const) : ("programmee" as const), ...commentaire(d, coupe) };
          // Clé différente ou post illisible : pas de conclusion « envoyé », l'envoi reste à vérifier (identifiant non transmis).
          throw new ErreurZernio("doublon", e.message, { statut: e.statut, detailTechnique: e.detailTechnique });
        }
        throw e;
      }
      if (resultat.issue !== "ok") {
        // Écriture réussie (2xx) : le post existe chez Zernio. Jamais un refus net : l'envoi reste « à vérifier ».
        throw new ErreurZernio("creation-incomplete", "Zernio n'a pas pu créer cette publication : vérifiez le compte et le contenu.", {
          statut: 200,
          detailTechnique: resultat.echecs.map((x) => `${x.platform}: ${x.errorCategory ?? "?"}`).join("; "),
        });
      }
      return { idExterne: resultat.post._id, via: "zernio" as const, statut: corps.isDraft ? ("brouillon" as const) : ("programmee" as const), ...commentaire(d, coupe) };
    },

    async listerCanaux() {
      const canaux: CanalPublication[] = [];
      // Facebook : deux comptes peuvent exposer les MÊMES pages. Un seul canal par page (identifiant de page), tenu par le compte
      // dont la page PAR DÉFAUT est cette page. Sans tel compte, tous les canaux de cette page restent : la cible est alors refusée (jamais tirée au hasard).
      const facebook = new Map<string, { base: CanalPublication; page: { id: string; name?: string; parDefaut?: boolean }; compte: string }[]>();
      // LinkedIn : plusieurs comptes (organisation, profil personnel) peuvent exposer la MÊME organisation. Un seul canal par organisation.
      const linkedin = new Map<string, CandidatOrganisationLinkedin<CanalPublication>[]>();
      for (const c of await client.listerComptes()) {
        const base: CanalPublication = { id: c._id, organisationId: "zernio", nom: c.displayName ?? c.username ?? "Compte", service: c.platform, deconnecte: c.isActive === false };
        if (c.platform === "facebook") {
          for (const p of await client.pagesFacebook(c._id)) {
            if (pageInterdite(p.id, p.name, options.pagesInterdites)) continue;
            const l = facebook.get(p.id) ?? [];
            l.push({ base, page: p, compte: c._id });
            facebook.set(p.id, l);
          }
        } else if (c.platform === "linkedin") {
          // Pas de canal « profil » implicite : le profil n'est proposé que si le compte lu est un profil personnel.
          if (compteLinkedinEstProfil(c)) canaux.push({ ...base, id: `${c._id}:li:profil`, genre: "profile" });
          for (const o of await client.organisationsLinkedin(c._id)) {
            const nom = o.localizedName ?? o.name ?? base.nom;
            const l = linkedin.get(o.id) ?? [];
            l.push({ canal: { ...base, id: `${c._id}:li:${o.id}`, nom, genre: "page" }, compte: c as Record<string, unknown>, organisation: o, nomOrganisation: nom });
            linkedin.set(o.id, l);
          }
        } else if (c.platform === "pinterest") {
          // Un canal par tableau PUBLIC (cible explicite « compte:pin:tableau ») ; un tableau secret ou sans identifiant n'est jamais proposé.
          // Une panne de lecture (404, 429, 500, réponse sans `boards`) ne bloque jamais les autres réseaux : ce compte n'a alors aucun canal.
          let tableaux: Awaited<ReturnType<typeof client.tableauxPinterest>> = [];
          try {
            tableaux = await client.tableauxPinterest(c._id);
          } catch {
            tableaux = [];
          }
          for (const t of tableaux) {
            if (t.privacy !== "PUBLIC" || !/^\d{1,24}$/.test(t.id)) continue;
            canaux.push({ ...base, id: `${c._id}:pin:${t.id}`, nom: `${base.nom} · ${t.name ?? t.id}`, genre: "tableau" });
          }
        } else canaux.push(base);
      }
      for (const l of linkedin.values()) canaux.push(...choisirCompteOrganisationLinkedin(l));
      for (const [idPage, l] of facebook) {
        const dePage = l.filter((x) => x.page.parDefaut);
        const retenus = l.length > 1 && dePage.length === 1 ? dePage : l;
        for (const x of retenus) canaux.push({ ...x.base, id: `${x.compte}:fb:${idPage}`, nom: x.page.name ?? x.base.nom, genre: "page" });
      }
      return canaux;
    },

    async lireEtat(idExterne) {
      return etatDepuisPost(await client.lirePost(idExterne));
    },

    async publicationsRecentes({ canalId, depuis }) {
      const compte = canalId.split(":")[0];
      const posts = await client.listerPosts({ limit: 50 });
      return posts.map(etatDepuisPost).filter((e) => e.canalId === compte && (!e.creeeLe || e.creeeLe >= depuis));
    },
  };
}

function commentaire(d: DemandePublication, coupe: boolean): { premierCommentaire?: "transmis" | "a-la-main" } {
  // Premier commentaire coupé : rien n'est parti, donc rien n'est annoncé (ni « transmis » ni « à la main »).
  if (coupe || !d.premierCommentaire?.trim()) return {};
  // Story : la légende n'est pas affichée et le corps ne porte jamais de premier commentaire (zernio-corps) : à poser à la main.
  if (d.story === true) return { premierCommentaire: "a-la-main" };
  return { premierCommentaire: premierCommentaireTransmissibleZernio(d.reseau) ? "transmis" : "a-la-main" };
}
