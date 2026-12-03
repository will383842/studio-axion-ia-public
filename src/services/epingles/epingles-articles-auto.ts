/**
 * ÉPINGLES D'ARTICLES, SEULES (fiche A1b) : chaque jour, les articles du blog publiés sur le site deviennent des épingles
 * Pinterest « à valider », contrôlées par l'import existant puis validées par le fondateur. Aucun appel à Claude, aucun
 * texte réécrit : le titre de l'article sert de question et son extrait de réponse (Q1b). Une seule fois par 24 h, comme la
 * lecture du site (`source-axion.ts`).
 *
 * Rien n'est publié ici : `importerLot` crée les créneaux « à valider », `validerLot` les valide via la passerelle
 * existante. Aucun appel Zernio ni Pinterest. Rien du secret, d'une signature ou d'un corps de réponse n'est journalisé.
 */
import "server-only";
import { jourParDefautParis, validerParLeFondateur } from "@/components/visuels/BoutonProgrammerVisuel";
import { CLE_REGLAGES_CADENCE, normaliserReglagesCadence } from "@/domaine/cadence/reglages";
import type { EpingleDuLot } from "@/domaine/epingles/format-lot";
import { EPINGLE_OCTETS_ENTETE } from "@/domaine/epingles/image";
import { BASE_PUBLIQUE } from "@/domaine/site-videos/contrat";
import { appliquerLot } from "@/donnees/memoire";
import type { CanalPublication } from "@/fournisseurs/types";
import { depots, ecrireParametre, fournisseur, journaliser, lireParametre, maintenant, sousVerrou } from "../_commun";
import { canauxZernioEnregistres } from "../comptes-envoi-zernio";
import { creerVerifierLien } from "./verifier-lien";
import { lireArticlesDuSite, versArticlePourEpingle, type ArticleDuSite, type ResultatLectureArticles } from "./articles-du-site";
import { depsImageArticleReelles, fabriquerImageArticle, ligneLotImageArticle, type DepsImageArticle } from "./fabriquer-image-article";
import { importerLot, validerLot, type DepsLot, type ResultatImport, type SaisieLot } from "./import-lot";
import { lireTableauxParTheme } from "./tableau-theme";
import { texteEpingleArticle, type ArticlePourEpingle, type OptionsTexteEpingle, type TexteEpingleArticle } from "./texte-epingle-article";
import { tableauDuTheme, type LectureCorrespondance } from "@/domaine/epingles/tableau-theme";

/** Interrupteur de la tâche (allumée par défaut : articles déjà publiés, contrôlés par l'import). */
export const PARAM_REGLAGES = "epingles.articlesAuto";
/** Date du dernier tour abouti (écrite seulement si le site a répondu). */
export const PARAM_DERNIERE = "epingles.articlesAuto.derniere";
/** Slugs déjà traités : plus jamais réessayés, même après un refus. */
export const PARAM_FAITS = "epingles.articlesAuto.faits";
/** Nombre entier d'épingles d'articles déjà préparées (0 si absent ou illisible). */
export const PARAM_COMPTEUR = "epingles.articlesAuto.compteur";

/** Page mise en avant à la place de l'article, une épingle sur `UNE_SUR`. */
export const LIEN_JOURNEE_IA_CHEMIN = "/fr/journee-ia";
export const UNE_SUR = 4;

/** Description de l'épingle « Journée IA » : aucun prix, aucun montant, jamais « garanti ». */
const DESCRIPTION_JOURNEE_IA =
  "Une journée sur place pour mettre l'IA au travail dans votre entreprise : vos tâches répétitives repérées, votre équipe formée, des gains chiffrés dans un rapport.";

/**
 * Description de l'épingle « Journée IA » (pure) : le mot-clé de l'article (exigé par les contrôles de l'import) puis le
 * texte fixe, quelle que soit la description de l'article.
 */
export function descriptionJourneeIA(motCle: string): string {
  return `${motCle.trim()} : ${DESCRIPTION_JOURNEE_IA}`;
}

/** Un tour par 24 h au plus. */
export const INTERVALLE_TOUR_MS = 24 * 60 * 60_000;
/** Au plus 3 articles par tour : le fondateur garde la main sur le rythme. */
export const ARTICLES_PAR_TOUR = 3;
/** Les slugs les plus récents gardés : au-delà, les plus anciens sont oubliés (ils sont déjà importés). */
export const FAITS_MAX = 2000;
/** Tableau de repli des articles dont le thème n'a pas de correspondance (tableau existant du compte axion_ia). */
export const TABLEAU_PAR_DEFAUT_ARTICLES = "Intelligence artificielle pour TPE et PME";

export interface ReglagesEpinglesArticles {
  actif: boolean;
}

/** Injections des essais : tout le réseau et le rendu sont remplaçables, rien n'est appelé en vrai. */
export interface DependancesEpinglesArticles {
  maintenant?: () => Date;
  lireArticles?: () => Promise<ResultatLectureArticles>;
  canaux?: () => Promise<CanalPublication[]>;
  depsLot?: () => Promise<DepsLot>;
  depsImage?: () => Promise<DepsImageArticle>;
  fabriquerImage?: (e: Parameters<typeof fabriquerImageArticle>[0], d: DepsImageArticle) => Promise<{ nom: string; prete: boolean }>;
  texte?: (a: ArticlePourEpingle, o: OptionsTexteEpingle) => TexteEpingleArticle;
  tableaux?: () => Promise<LectureCorrespondance>;
  importer?: (d: DepsLot, s: SaisieLot) => Promise<ResultatImport>;
  valider?: typeof validerLot;
  validerParLeFondateur?: (d: Parameters<typeof validerParLeFondateur>[0], id: string, le: string) => Promise<void>;
  journaliser?: (type: string, message: string) => Promise<void>;
}

/** Dépendances réelles de l'import en lot (recopie de `importer-epingles/actions.ts`, qui est « use server »). */
async function depsImport(): Promise<DepsLot> {
  const d = depots();
  return {
    maintenant,
    domaineSite: async () => {
      const v = await lireParametre<unknown>("site.domaine", new URL(BASE_PUBLIQUE).host).catch(() => "");
      return typeof v === "string" ? v : "";
    },
    canaux: async () => (await canauxZernioEnregistres())?.canaux ?? [],
    heuresCadence: async () => {
      const c = normaliserReglagesCadence(await lireParametre<unknown>(CLE_REGLAGES_CADENCE, null)).reseaux.pinterest;
      return { heures: c.heures, ecartMinMinutes: c.ecartMinMinutes };
    },
    // Une image du lot : fichier déposé pour ce lot (type d'entité « epingle »), retrouvé par son nom, lu par son en-tête.
    image: async (nom) => {
      const [f] = (await d.fichiers.lister((x) => x.nom === nom && x.statut === "pret" && x.cleStockage.includes("/epingle/"))).sort((a, b) => b.creeLe.localeCompare(a.creeLe));
      if (!f || !f.sha256) return null;
      const stockage = await fournisseur("stockage");
      if (!stockage.lireDebut) return null;
      return { cle: f.cleStockage, debut: await stockage.lireDebut(f.cleStockage, EPINGLE_OCTETS_ENTETE), taille: f.taille, sha256: f.sha256 };
    },
    appliquerLot,
    verrou: sousVerrou,
    verifierLien: creerVerifierLien(),
    noterRapport: (cle, valeur) => ecrireParametre(cle, valeur),
    depots: { visuels: d.visuels, creneaux: d.creneauxEditoriaux as never, publications: d.publications, envoisPlanifies: d.envoisPlanifies, journal: d.journalDecalages },
  };
}

/** Les comptes Pinterest distincts des canaux enregistrés (partie avant « :pin: »). */
export function comptesPinterest(canaux: readonly CanalPublication[]): string[] {
  return [...new Set(canaux.filter((c) => c.id.includes(":pin:")).map((c) => c.id.split(":pin:")[0]))];
}

/** Date de publication en millisecondes : une date absente ou illisible compte comme la plus ancienne. */
function datePublication(a: ArticleDuSite): number {
  const t = a.publieLe ? Date.parse(a.publieLe) : NaN;
  return Number.isFinite(t) ? t : 0;
}

/** Compteur lu : un entier positif ou nul ; tout le reste (absent, texte, NaN, négatif) vaut 0. */
function compteurLisible(v: unknown): number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : 0;
}

/**
 * Un tour de la tâche quotidienne : lit les articles, garde au plus 3 articles neufs, fabrique texte et image, puis passe
 * par l'import existant (créneaux « à valider ») et sa validation. Ne lève jamais : tout échec est journalisé.
 */
export async function tourEpinglesArticles(dep: DependancesEpinglesArticles = {}): Promise<void> {
  const journal = dep.journaliser ?? journaliser;
  const noter = (raison: string) => journal("epingles-articles", `[studio] épingles d'articles : ${raison}`);
  try {
    // 1. Interrupteur puis cadence : rien avant 24 h.
    const reglages = await lireParametre<ReglagesEpinglesArticles>(PARAM_REGLAGES, { actif: true });
    if (reglages?.actif === false) return;
    const quand = dep.maintenant?.() ?? new Date();
    const derniere = await lireParametre<string | null>(PARAM_DERNIERE, null);
    const derniereMs = derniere ? Date.parse(derniere) : NaN;
    if (Number.isFinite(derniereMs) && quand.getTime() - derniereMs < INTERVALLE_TOUR_MS) return;

    // 2. Articles du site. Site muet : aucune date écrite, nouvel essai au tour suivant.
    const lecture = await (dep.lireArticles ?? (() => lireArticlesDuSite({})))();
    if (!lecture.ok) {
      await noter(lecture.raison);
      return;
    }

    // 3. Un SEUL compte Pinterest distinct, sinon on ne saurait pas où importer.
    const canaux = await (dep.canaux ?? (async () => (await canauxZernioEnregistres())?.canaux ?? []))();
    const comptes = comptesPinterest(canaux);
    if (comptes.length !== 1) {
      await noter("aucun compte Pinterest unique");
      return;
    }
    const compte = comptes[0];

    // 4. Articles neufs, du plus récent au plus ancien, au plus 3.
    const faits = new Set(await lireParametre<string[]>(PARAM_FAITS, []));
    const aTraiter = lecture.articles
      .map((article) => ({ article, a: versArticlePourEpingle(article) }))
      .filter((x): x is { article: ArticleDuSite; a: ArticlePourEpingle } => x.a !== null && !faits.has(x.article.slug))
      .sort((x, y) => datePublication(y.article) - datePublication(x.article))
      .slice(0, ARTICLES_PAR_TOUR);

    const deps = await (dep.depsLot ?? depsImport)();
    const tableaux = await (dep.tableaux ?? lireTableauxParTheme)();
    if (!tableaux.ok) {
      await noter(tableaux.erreurs.join(" ; "));
      await ecrireParametre(PARAM_DERNIERE, quand.toISOString());
      return;
    }

    const domaineSite = await deps.domaineSite();
    const compteur = compteurLisible(await lireParametre<unknown>(PARAM_COMPTEUR, 0));
    const lignes: EpingleDuLot[] = [];
    const slugsParLigne: string[] = [];
    const faitsAAjouter: string[] = [];

    for (const { article, a } of aTraiter) {
      // Une épingle sur UNE_SUR renvoie vers la page Journée IA (même domaine) au lieu de l'article ; son texte alternatif
      // est de construction différente (variante 2) de celui de l'épingle de l'article.
      const n = compteur + lignes.length;
      const journeeIA = n % UNE_SUR === UNE_SUR - 1;

      // Texte refusé : noté comme fait, jamais réessayé en boucle.
      const r = (dep.texte ?? texteEpingleArticle)(a, { domaineSite, contenuIA: true, variante: journeeIA ? 2 : 1 });
      if (!r.ok) {
        faitsAAjouter.push(article.slug);
        await noter(`article « ${article.slug} » refusé : ${r.raisons.join(" ; ")}`);
        continue;
      }

      // Image pas prête : on passe, le slug reste à faire (repris au tour suivant).
      let image: { nom: string; prete: boolean };
      try {
        image = await (dep.fabriquerImage ?? fabriquerImageArticle)(r.image, await (dep.depsImage ?? depsImageArticleReelles)());
      } catch {
        await noter(`article « ${article.slug} » : image impossible, reprise au tour suivant`);
        continue;
      }
      if (!image.prete) {
        await noter(`article « ${article.slug} » : image pas prête, reprise au tour suivant`);
        continue;
      }

      // Thème → tableau : la correspondance enregistrée si elle a ce thème, sinon le tableau par défaut (aucune saisie).
      const trouve = tableauDuTheme(article.theme?.slug, tableaux.table);
      const ligne = ligneLotImageArticle(
        {
          titre: r.texte.titre,
          description: journeeIA ? descriptionJourneeIA(r.texte.motCle) : r.texte.description,
          url: journeeIA ? `https://${domaineSite}${LIEN_JOURNEE_IA_CHEMIN}` : r.texte.url,
          tableau: trouve.ok ? trouve.tableau : TABLEAU_PAR_DEFAUT_ARTICLES,
          texteAlternatif: r.texte.texteAlternatif,
          contenuIA: r.texte.contenuIA,
          cle: `art-${article.slug}`,
        },
        image.nom,
      );
      // Sans motCle, les contrôles stricts de Q1a ne s'appliqueraient pas.
      lignes.push({ ...ligne, motCle: r.texte.motCle });
      slugsParLigne.push(article.slug);
    }

    // 5. Import existant puis validation du fondateur (aucun envoi Pinterest ici).
    if (lignes.length) {
      const resultat = await (dep.importer ?? importerLot)(deps, {
        json: JSON.stringify({ version: 1, epingles: lignes }),
        compte,
        jourDepart: jourParDefautParis(quand.toISOString()),
        alternerTableaux: true,
      });
      // Import réussi seulement : le compteur avance des lignes préparées ; un import en échec le laisse tel quel.
      if (resultat.rapport.ok) await ecrireParametre(PARAM_COMPTEUR, compteur + lignes.length);
      await (dep.valider ?? validerLot)(deps, resultat.creneauIds, dep.validerParLeFondateur ?? validerParLeFondateur);
      for (const ligne of resultat.rapport.lignes) {
        if (ligne.statut !== "pret" && ligne.statut !== "deja-la") continue;
        const slug = slugsParLigne[ligne.numero - 1];
        if (slug) faitsAAjouter.push(slug);
      }
    }

    // 6. Slugs faits (au plus 2000, les plus récents gardés), puis la date du tour.
    if (faitsAAjouter.length) {
      const existants = await lireParametre<string[]>(PARAM_FAITS, []);
      const vus = new Set(existants);
      const tous = [...existants];
      for (const slug of faitsAAjouter) {
        if (vus.has(slug)) continue;
        vus.add(slug);
        tous.push(slug);
      }
      await ecrireParametre(PARAM_FAITS, tous.slice(-FAITS_MAX));
    }
    await ecrireParametre(PARAM_DERNIERE, quand.toISOString());
  } catch {
    // Jamais le message de l'erreur (il peut porter un secret ou un corps de réponse) : seulement un texte fixe.
    await journal("epingles-articles", "[studio] épingles d'articles en échec").catch(() => undefined);
  }
}
