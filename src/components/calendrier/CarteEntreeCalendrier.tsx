import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Icone, type NomIcone } from "@/components/ui/Icone";
import { Pastille } from "@/components/ui/Pastille";
import { FENETRE_CREATION_MS } from "@/domaine/fenetre-creation-envoi";
import type { EntreeCalendrier } from "@/domaine/calendrier";
import type { IdReseau } from "@/domaine/types";
import type { FamilleCompte } from "@/domaine/plan-editorial/types";
import type { PastillesCommentaire } from "@/domaine/calendrier/pastilles";
import { cn } from "@/lib/cn";
import { chercherDefinitionAffichage } from "@/reseaux/hors-video";
import { PictoReseau } from "./PictoReseau";
import { VignetteDiffuseur } from "./VignetteDiffuseur";
import { SURCHARGES_RESEAUX, SUR_COULEUR_RESEAU, couleurReseau, repliReseau } from "./couleurs-reseaux";
import { PastilleFormat } from "./PastilleFormat";
import { FORMATS_AFFICHES, bouge, formatAfficheSimple, nombreVisuels, type FormatAffiche } from "./formats-visuels";
import { libellesPourEntree } from "./entrees-proposees";
import { PastilleStatutPlan, etatDepuisStatut, statutConnu, libelleEtat, type EtatAffiche, type TableLibelles, type TableStatuts } from "./PastilleStatutPlan";

export type TypeContenu = "video" | "carrousel" | "infographie" | "image";

/** Le type se lit toujours par une icône ET un libellé, jamais par la couleur. */
export const TYPES_CONTENU: Readonly<Record<TypeContenu, { libelle: string; icone: NomIcone }>> = {
  video: { libelle: "Vidéo", icone: "film" },
  carrousel: { libelle: "Carrousel", icone: "images" },
  infographie: { libelle: "Infographie", icone: "resultats" },
  image: { libelle: "Image", icone: "image" },
};

/**
 * Type affiché d'une carte : une épingle (image sur Pinterest) se dit « Épingle », pas « Image ». Le type de la carte reste
 * « image » (comme `typeContenuDuVisuel`) ; seul le mot change.
 */
export function typeAffiche(reseau: string, type: TypeContenu): { libelle: string; icone: NomIcone } {
  const t = TYPES_CONTENU[type] ?? TYPES_CONTENU.video;
  return reseau === "pinterest" && type === "image" ? { ...t, libelle: "Épingle" } : t;
}

/** Libellé court d'une vidéo : « Reel » (Instagram, Facebook), « Short » (YouTube Shorts), sinon « Vidéo ». Absent pour une image, un carrousel, une infographie. */
export function libelleVideo(entree: Pick<EntreeCarte, "reseau" | "type" | "reel">): "Reel" | "Short" | "Vidéo" | null {
  if (entree.type !== "video") return null;
  const f = formatAfficheSimple(entree);
  return f === "reel" ? "Reel" : f === "short" ? "Short" : "Vidéo";
}

/** Durée dite « 45 s » ou « 1 min 05 » ; absente ou illisible : null (rien d'inventé). */
export function dureeLisible(dureeSec: number | null | undefined): string | null {
  if (typeof dureeSec !== "number" || !Number.isFinite(dureeSec) || dureeSec <= 0) return null;
  const t = Math.round(dureeSec);
  return t < 60 ? `${t} s` : `${Math.floor(t / 60)} min ${String(t % 60).padStart(2, "0")}`;
}

/** Une carte du calendrier : une publication, sur UN réseau, un jour de Paris. */
export interface EntreeCarte {
  /** Unique dans la vue. */
  cle: string;
  /** Une publication qu'on peut encore replanifier (chemin connu, jour non passé) : seule elle se glisse dans la grille. */
  replanifiable?: true;
  /** Pourquoi la carte ne se déplace pas d'ici (phrase de la table de replanification) ; posé par `entreeDepuisPublication`. */
  raisonFixe?: string;
  /** Jour de Paris, AAAA-MM-JJ. */
  jour: string;
  reseau: IdReseau;
  type: TypeContenu;
  etat: EtatAffiche;
  /** Heure de Paris « HH:MM » (déjà convertie par l'appelant) ; absente ou illisible : non affichée. */
  heure?: string;
  /** Début du texte ou titre du média. */
  titre?: string;
  /** Média porté : deux cartes du même média sont le même contenu décliné. */
  mediaId?: string | null;
  /** Repère posé par l'usine sur le créneau (sert à l'alerte de proximité). */
  signatureUsine?: string;
  /** Nom court du compte (« Page », « Profil »), seulement pour un réseau à plusieurs comptes (LinkedIn, Facebook). */
  compte?: string;
  /** D3 · identifiant Zernio du compte (LinkedIn, Facebook). */
  compteId?: string;
  /** D3 · famille du compte : sert au repère, au filtre et aux rangées. */
  compteFamille?: FamilleCompte;
  /** D3 · initiales de la pastille (« AI »). */
  compteInitiales?: string;
  /** D3 · nom complet du compte, dit par le lecteur d'écran. */
  compteNomComplet?: string;
  /** RAP-3 · publication reprise du diffuseur : la carte le dit et montre le début du texte. */
  chezDiffuseur?: boolean;
  /** Envoi réellement parti chez Zernio (via zernio, envoyé, avec identifiant) : jamais « Pas chez Zernio ». Ne rend pas la carte non déplaçable. */
  envoyeChezZernio?: boolean;
  /** Suppression refusée par le diffuseur : le champ `erreur` de la publication est renseigné (pastille orange). */
  erreurSuppression?: boolean;
  /** RAP-3 · repris du diffuseur en brouillon (l'état affiché peut alors être « à vérifier »). */
  brouillonRepris?: boolean;
  /** RAP-3 · adresse DU STUDIO de la miniature (jamais celle du diffuseur) ; absente : carte texte, sans image. */
  vignette?: string;
  /** Vidéo verticale 9:16 sur Instagram ou Facebook (voir `estReel`) : la carte porte le repère « Reel ». */
  reel?: boolean;
  /** Durée de la vidéo en secondes, si le média la donne (pastille « · 45 s ») ; absente : rien d'affiché. */
  dureeSec?: number;
  /** Nombre de visuels d'un carrousel (2 au moins) ; absent : rien d'affiché. */
  visuels?: number;
  /** Marques de format éditorial (voir `formatDe`) ; absentes : le format se lit sur le type et le réseau. */
  story?: boolean;
  /** Infographie animée (marque de la publication, lue seulement) : format « Infographie animée » du bilan. */
  animee?: boolean;
  /** Point d'extension : aucune source ne pose encore cette marque (rangée « Articles »). */
  article?: boolean;
  /** T13 · mot à commenter lié à la publication (normalisé, lecture seule) ; absent : aucun mot. Ne dit rien de l'état du guide. */
  mot?: string;
  /** T13 · mot tel que saisi (avant normalisation), pour pré-remplir le champ de la fiche ; jamais affiché sur la carte. */
  motSaisi?: string;
  /** T13 · guide lié au mot (registre), pour pré-remplir le champ de la fiche. */
  guideId?: string;
}

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Vrai si la chaîne est un jour AAAA-MM-JJ qui existe. */
export function jourLisible(jour: string | null | undefined): jour is string {
  if (!jour || !JOUR.test(jour)) return false;
  const d = new Date(`${jour}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === jour;
}

/** « HH:MM » lisible, sinon null. */
export function heureLisible(heure: string | null | undefined): string | null {
  return heure && HEURE.test(heure) ? heure : null;
}

function definition(reseau: string) {
  return chercherDefinitionAffichage(reseau);
}

export function reseauConnu(reseau: string): reseau is IdReseau {
  return definition(reseau) !== undefined;
}

export function nomReseau(reseau: IdReseau): string {
  return definition(reseau)?.nom ?? "Réseau";
}

export function monogrammeReseau(reseau: IdReseau): string {
  return definition(reseau)?.monogramme ?? "?";
}

/**
 * POINT D'EXTENSION des couleurs de réseau : chaque élément lié à un réseau porte `--c`, lue dans le jeton
 * `--res-<réseau>` (ex. `--res-linkedin`). Tant que le jeton n'existe pas, le trait neutre s'applique.
 * Aucune couleur n'est écrite ici : définir les jetons suffit à colorer cartes, pastilles, couloirs et repères.
 */
export function styleReseau(reseau: IdReseau | string | null | undefined): CSSProperties {
  const jeton = typeof reseau === "string" && reseauConnu(reseau) ? couleurReseau(reseau) : undefined;
  if (!jeton) return { "--c": "var(--trait-fort)", "--sur-c": SUR_COULEUR_RESEAU } as CSSProperties;
  const surcharge = SURCHARGES_RESEAUX[reseau as IdReseau];
  const c = surcharge ? `light-dark(${surcharge.clair}, ${surcharge.sombre})` : `${jeton.slice(0, -1)}, ${repliReseau(reseau as IdReseau)})`;
  return { "--c": c, "--sur-c": SUR_COULEUR_RESEAU } as CSSProperties;
}

/** Picto d'un réseau (monogramme). Décoratif : le nom du réseau est toujours écrit ou dit à côté. */
export function MonogrammeReseau({ reseau, taille = "md", className }: { reseau: IdReseau; taille?: "sm" | "md"; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-grid shrink-0 place-items-center border-0 bg-[color:var(--c)] font-extrabold leading-none text-[color:var(--sur-c)]",
        taille === "sm" ? "size-[18px] rounded-[5px] text-[9px]" : "size-[22px] rounded-md text-[11px]",
        className,
      )}
    >
      {monogrammeReseau(reseau)}
    </span>
  );
}

/**
 * Repère d'un réseau dans une case du mois : picto et nombre de publications. Exporté pour que la couleur (CAL-06)
 * se règle ici, sans toucher aux grilles. Le nom du réseau est dans le `title` ; la grille le redit à l'oral.
 */
export function RepereReseau({ reseau, nombre, className }: { reseau: IdReseau; nombre: number; className?: string }) {
  return (
    <span title={`${nomReseau(reseau)} : ${nombre}`} data-reseau={reseau} style={styleReseau(reseau)} className={cn("rounded-md border-2 border-[color:var(--c)] bg-surface-1 px-1 text-[11px] font-extrabold tabular-nums text-texte", className)}>
      <span className="rounded-[4px] bg-[color:var(--c)] px-0.5 text-[color:var(--sur-c)]">{monogrammeReseau(reseau)}</span> {nombre}
    </span>
  );
}

/** Verrou de la maquette : déjà publiée, ou jour passé (comparé au jour de Paris fourni). */
/** RAP-3 finitions : le post repris du diffuseur est-il un brouillon (alors on ne dit jamais « programmé »). */
export const estBrouillonDiffuseur = (etat: string): boolean => etat === "brouillon_buffer";

/** Pastille qui passe à la ligne (ou se resserre) au lieu de sortir de la carte. */
const PASTILLE_SOUPLE = "min-w-0 max-w-full shrink whitespace-normal break-words text-left";

export function estVerrouillee(entree: Pick<EntreeCarte, "etat" | "jour">, aujourdhui: string): boolean {
  if (entree.etat === "publie") return true;
  return jourLisible(entree.jour) && jourLisible(aujourdhui) && entree.jour < aujourdhui;
}

/** Fenêtre (en jours) dans laquelle une publication du calendrier doit déjà être chez Zernio. */
const FENETRE_ZERNIO_JOURS = Math.round(FENETRE_CREATION_MS / 86_400_000);
const ETATS_A_ENVOYER = ["brouillon", "a_valider", "programme", "a_corriger"];

/**
 * Une publication du calendrier qui n'est PAS chez Zernio alors qu'elle devrait y être (jour passé ou dans les 6 prochains jours) :
 * renvoie la raison, en français simple ; sinon undefined. Les publications reprises de Zernio, publiées ou en idée n'en ont jamais.
 */
export function raisonPasChezZernio(entree: Pick<EntreeCarte, "etat" | "jour"> & { chezDiffuseur?: boolean; envoyeChezZernio?: boolean }, aujourdhui: string): string | undefined {
  if (entree.chezDiffuseur || entree.envoyeChezZernio || !ETATS_A_ENVOYER.includes(entree.etat) || !jourLisible(entree.jour) || !jourLisible(aujourdhui)) return undefined;
  const limite = new Date(`${aujourdhui}T00:00:00Z`);
  limite.setUTCDate(limite.getUTCDate() + FENETRE_ZERNIO_JOURS);
  if (entree.jour > limite.toISOString().slice(0, 10)) return undefined;
  if (entree.etat === "a_corriger") return "L'envoi vers Zernio a échoué ou a été refusé : rien n'est parti.";
  if (entree.jour < aujourdhui) return "Date passée : cette publication n'est jamais partie chez Zernio.";
  if (entree.etat === "brouillon") return "Brouillon : pas encore envoyé à Zernio (légende ou validation manquante).";
  return "Pas chez Zernio : l'envoi est éteint, ou la légende manque.";
}

/** Ordre d'affichage : jour, puis heure (sans heure en dernier), puis clé. Ne modifie pas la liste reçue. */
export function trierEntrees<T extends Pick<EntreeCarte, "cle" | "jour" | "heure">>(entrees: readonly T[]): T[] {
  const h = (e: T) => heureLisible(e.heure) ?? "99:99";
  return [...entrees].sort((a, b) => a.jour.localeCompare(b.jour) || h(a).localeCompare(h(b)) || a.cle.localeCompare(b.cle));
}

export interface OptionsCartesDepuisEntrees {
  /** Table « statut interne → état » fournie de l'extérieur (CAL-10) ; remplace la table par défaut. */
  statuts?: TableStatuts;
  /** Appelée pour chaque entrée dont le statut n'est dans aucune table : elle n'est pas montrée, et ce n'est jamais silencieux. */
  surStatutInconnu?: (statut: string, entree: EntreeCalendrier) => void;
}

/**
 * Vue unifiée → cartes : une carte par réseau connu. Une entrée archivée, sans réseau ou de statut inconnu ne donne
 * aucune carte (le statut inconnu est signalé par `surStatutInconnu`, jamais montré comme « Brouillon »).
 * L'heure n'est pas dans la vue unifiée : l'appelant l'ajoute s'il la connaît.
 */
export function cartesDepuisEntrees(entrees: readonly EntreeCalendrier[], options: OptionsCartesDepuisEntrees = {}): EntreeCarte[] {
  return entrees.flatMap((e) => {
    const etat = etatDepuisStatut(e.statut, options.statuts);
    if (etat === null && !statutConnu(e.statut, options.statuts)) options.surStatutInconnu?.((e.statut ?? "").trim(), e);
    if (!etat) return [];
    return e.reseaux.filter(reseauConnu).map((reseau) => ({ cle: `${e.cle}|${reseau}`, jour: e.jour, reseau, type: e.famille === "epingle" ? "image" : e.famille === "video" ? "video" : "carrousel", etat, titre: e.titre, mediaId: e.mediaId }) satisfies EntreeCarte);
  });
}

/** Ce qu'un lecteur d'écran dit de la carte : réseau, compte, format (avec nombre de visuels et durée, sans doublon), heure, état. */
export function libelleCarte(entree: EntreeCarte, libellesEtat?: TableLibelles, format: FormatAffiche = formatAfficheSimple(entree)): string {
  const visuels = format === "carrousel" ? nombreVisuels(entree) : null;
  const duree = bouge(format, entree.type) ? dureeLisible(entree.dureeSec) : null;
  return [nomReseau(entree.reseau), entree.compteNomComplet ? `compte ${entree.compteNomComplet}` : entree.compte, FORMATS_AFFICHES[format].libelle, visuels ? `${visuels} visuels` : undefined, duree ? `durée ${duree}` : undefined, heureLisible(entree.heure), libelleEtat(entree.etat, libellesEtat).libelle].filter(Boolean).join(", ");
}

export interface ProprietesCarteEntreeCalendrier {
  /** Raison pour laquelle la publication n'est pas chez Zernio (carte surlignée en orange) ; absente : rien à signaler. */
  pasChezZernio?: string;
  entree: EntreeCarte;
  /** Table de libellés d'état fournie de l'extérieur (CAL-10) ; complète la table par défaut. */
  libellesEtat?: TableLibelles;
  /** Ajoute la ligne de titre (vue du jour, réserve). */
  avecTitre?: boolean;
  /** Affiche le cadenas (voir `estVerrouillee`). */
  verrouillee?: boolean;
  /** Affiche le repère « Trop proches » (voir AlerteProximite). */
  tropProche?: boolean;
  /** Premier manque de la publication (CAL-08) : une seule icône d'alerte, discrète, dont l'infobulle le dit. */
  alerte?: string;
  /** Rendu serveur : la carte est un lien. */
  href?: string | null;
  /** Rendu client : la carte est un bouton. */
  onOuvrir?: (entree: EntreeCarte) => void;
  /** Pastilles « 1er commentaire » et « mot à commenter » (voir `pastillesCommentaire`) ; absente : aucun changement de rendu. */
  pastilles?: PastillesCommentaire;
  /** Format affiché (Reel, Épingle, Carrousel…), en une seule pastille ; absent : lu sur la carte (`formatAfficheSimple`). */
  format?: FormatAffiche;
  /** Écrit le nom du réseau à côté du picto (défaut : oui). La grille met `false` : le nom est déjà dans l'en-tête de groupe ; l'aria-label le garde toujours. */
  avecNomReseau?: boolean;
  className?: string;
}

/**
 * « + » d'une case du calendrier : ouvre le formulaire d'ajout avec le réseau et le jour déjà cochés.
 * Une case passée n'a pas de « + » (rien à ajouter dans le passé depuis la grille) ; aujourd'hui en garde un.
 * Les jours sont des chaînes AAAA-MM-JJ de Paris, comparables telles quelles.
 */
export function PlusCase({ jour, aujourdhui, reseau, onOuvrir, className }: { jour: string; aujourdhui: string; reseau: IdReseau; onOuvrir: (choix: { jour: string; reseau: IdReseau }) => void; className?: string }) {
  if (!jourLisible(jour) || !jourLisible(aujourdhui) || jour < aujourdhui) return null;
  return (
    <button type="button" data-plus-case onClick={() => onOuvrir({ jour, reseau })} aria-label={`Ajouter une publication ${nomReseau(reseau)} le ${jour}`} className={cn("grid min-h-6 min-w-6 place-items-center rounded-md border border-dashed border-trait-fort text-sm font-bold text-texte-doux hover:text-texte", className)}>
      +
    </button>
  );
}

/** D3 · pastille ronde de 18 px : initiales du compte, couleur par jeton (terracotta : marque, moka : personne), jamais par classe. */
export function PastilleCompte({ famille, initiales }: { famille: Exclude<FamilleCompte, "a-choisir">; initiales: string }) {
  const marque = famille === "marque";
  return (
    <span aria-hidden="true" data-compte-pastille={famille} className="mr-1 inline-flex size-[18px] shrink-0 items-center justify-center rounded-full align-middle text-[9px] font-extrabold leading-none" style={{ background: marque ? "var(--compte-marque)" : "var(--compte-personne)", color: marque ? "var(--sur-compte)" : "var(--sur-compte-personne)" }}>
      {initiales}
    </span>
  );
}

/**
 * Carte courte d'une publication, en trois lignes : (1) picto du réseau, heure et compte, (2) type, (3) état.
 * Le liseré de gauche prend la couleur du réseau (`--c`) ; l'état d'idée est en pointillé.
 */
export function CarteEntreeCalendrier({ entree, libellesEtat: libellesTable, avecTitre, verrouillee, tropProche, alerte, pasChezZernio, pastilles, format, avecNomReseau = true, href, onOuvrir, className }: ProprietesCarteEntreeCalendrier) {
  const libellesEtat = libellesPourEntree(entree, libellesTable);
  const f = format ?? formatAfficheSimple(entree);
  const heure = heureLisible(entree.heure);
  const duree = bouge(f, entree.type) ? dureeLisible(entree.dureeSec) : null;
  const visuels = f === "carrousel" ? nombreVisuels(entree) : null;
  // Le libellé remplace le contenu pour un lecteur d'écran : le verrou et l'alerte y sont donc redits.
  // La pastille « 1er commentaire » n'existe que si la donnée est connue (oui/non) ; un mot seul ne la justifie pas.
  const commentaireEvalue = pastilles?.commentaire.etat === "oui" || pastilles?.commentaire.etat === "non";
  const libelle = [libelleCarte(entree, libellesEtat, f), verrouillee && "verrouillée", tropProche && "trop proche d'une autre publication", pasChezZernio && `pas chez Zernio : ${pasChezZernio}`, alerte && `à compléter : ${alerte}`, commentaireEvalue ? pastilles?.commentaire.etiquette : undefined, pastilles?.mot?.etiquette].filter(Boolean).join(", ");
  const classes = cn(
    "@container/carte block w-full min-w-0 max-w-full rounded-[9px] border border-l-[5px] border-trait border-l-[color:var(--c)] bg-surface-1 px-1.5 py-1 text-left shadow-carte transition-colors [overflow-wrap:anywhere]",
    entree.etat === "idee" && "border-dashed",
    pasChezZernio && "bg-ambre-doux ring-2 ring-ambre",
    (href || onOuvrir) && "hover:border-trait-fort hover:border-l-[color:var(--c)]",
    className,
  );
  const commun = { "data-carte": entree.cle, "data-reseau": entree.reseau, "data-etat": entree.etat, style: styleReseau(entree.reseau), className: classes, "aria-label": libelle };
  const contenu: ReactNode = (
    <>
      <span data-ligne="1" className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
        <PictoReseau reseau={entree.reseau} taille="sm" avecNom={avecNomReseau} className="text-xs font-bold text-texte" />
        {heure && <span className="text-sm font-extrabold tabular-nums text-texte">{heure}</span>}
        {entree.compte && (
          <span data-compte data-compte-famille={entree.compteFamille} title={entree.compteNomComplet ?? entree.compte} className={cn("block max-w-full truncate whitespace-nowrap text-[11px] font-bold text-texte", entree.compteFamille === "a-choisir" && "rounded-full border border-dashed border-trait-fort px-1.5")}>
            {entree.compteFamille && entree.compteFamille !== "a-choisir" && <PastilleCompte famille={entree.compteFamille} initiales={entree.compteInitiales ?? ""} />}
            {entree.compte}
          </span>
        )}
        {alerte && (
          <span data-alerte-carte title={alerte} className="ml-auto text-texte-doux">
            <Icone nom="attention" size={12} />
          </span>
        )}
        {verrouillee && (
          <span title="Verrouillée : déjà partie, on ne peut plus la changer" className={cn("text-texte-faible", !alerte && "ml-auto")}>
            <Icone nom="cadenas" size={12} />
          </span>
        )}
      </span>
      <span data-ligne="2" className="mb-1 mt-0.5 flex min-w-0 flex-wrap items-center gap-1 text-xs font-semibold text-texte-doux">
        <PastilleFormat format={f} type={entree.type} duree={duree} visuels={visuels} />
      </span>
      <span data-ligne="3" className="flex min-w-0 flex-wrap gap-1">
        <PastilleStatutPlan etat={entree.etat} libelles={libellesEtat} />
        {tropProche && (
          <Pastille ton="ambre" icone="attention" className={PASTILLE_SOUPLE}>
            Trop proches
          </Pastille>
        )}
        {(entree.etat === "a_verifier" || entree.erreurSuppression) && (
          <Pastille ton="orange" icone="attention" className={PASTILLE_SOUPLE}>
            Pas d&apos;accord avec le diffuseur
          </Pastille>
        )}
        {pasChezZernio && (
          <span data-pas-chez-zernio title={pasChezZernio} className="max-w-full break-words rounded-full border border-ambre bg-ambre-doux px-1.5 text-[11px] font-bold text-ambre">
            Pas chez Zernio
          </span>
        )}
      </span>
      {pastilles && (
        <span data-ligne="pastilles" className="mt-1 flex flex-wrap gap-1">
          {commentaireEvalue && (
            <span data-pastille-commentaire={pastilles.commentaire.etat} className="max-w-full break-words rounded-full border border-trait-fort bg-surface-2 px-1.5 text-[11px] font-bold text-texte">
              {pastilles.commentaire.etiquette}
            </span>
          )}
          {pastilles.mot && (
            <span data-pastille-mot={pastilles.mot.etat} className={cn("max-w-full break-words rounded-full border px-1.5 text-[11px] font-bold", pastilles.mot.alerte ? "border-ambre bg-ambre-doux text-ambre" : "border-trait-fort bg-surface-2 text-texte")}>
              {pastilles.mot.etiquette}
            </span>
          )}
        </span>
      )}
      {entree.chezDiffuseur ? (
        <span data-chez-diffuseur className="mt-1 flex min-w-0 flex-col items-start gap-1.5 @[170px]/carte:flex-row">
          {entree.vignette && <VignetteDiffuseur src={entree.vignette} alt={`Image du post ${nomReseau(entree.reseau)} ${estBrouillonDiffuseur(entree.etat) ? "brouillon chez le diffuseur" : "programmé chez le diffuseur"}`} taille={40} />}
          {entree.titre && <span title={entree.titre} className="line-clamp-3 min-w-0 max-w-full flex-1 break-words text-xs text-texte-doux">{entree.titre}</span>}
        </span>
      ) : (
        <>
          {entree.vignette && entree.type === "image" && entree.reseau === "pinterest" && (
            <span data-vignette-epingle className="mt-1 flex">
              <VignetteDiffuseur src={entree.vignette} alt={`Image de l'épingle${entree.titre ? ` : ${entree.titre}` : ""}`} taille={40} />
            </span>
          )}
          {avecTitre && entree.titre && <span title={entree.titre} className="mt-1 line-clamp-3 min-w-0 break-words text-xs text-texte-doux">{entree.titre}</span>}
        </>
      )}
    </>
  );
  if (href) {
    return (
      <Link href={href} {...commun}>
        {contenu}
      </Link>
    );
  }
  if (onOuvrir) {
    return (
      <button type="button" onClick={() => onOuvrir(entree)} {...commun}>
        {contenu}
      </button>
    );
  }
  return (
    <div role="group" {...commun}>
      {contenu}
    </div>
  );
}
