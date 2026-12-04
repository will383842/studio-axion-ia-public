"use client";

/**
 * Aperçu de la publication sur place (RC-36) : un clic sur une carte de la semaine ouvre ce panneau à droite, sans
 * quitter le calendrier. Il montre le rendu du réseau (texte, visuel ou lecteur vidéo, hashtags, premier commentaire),
 * le format, la date et l'heure de Paris, l'état et la campagne d'origine. Les flèches passent à la suivante ; la date
 * changée ici se voit aussitôt dans la grille. Rien n'est publié d'ici : le décalage est l'action de L4-06.
 * Disposition, mots et couleurs : la maquette validée (docs/maquettes/calendrier/calendrier-du-studio.html).
 */
import Link from "next/link";
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { decalerEntree } from "@/app/(studio)/calendrier/actions/decaler";
import { deplacerProgrammationAction } from "@/app/(studio)/calendrier/actions/deplacer";
import { deplacerPublicationLocaleAction } from "@/app/(studio)/calendrier/actions/deplacer-publication-locale";
import { replanifierPublicationAction } from "@/app/(studio)/calendrier/actions/replanifier";
import { Icone } from "@/components/ui/Icone";
import { cn } from "@/lib/cn";
import { plageSemaine } from "@/lib/calendrier-plages";
import { PHRASES_REPLANIFICATION, controlerDate, instantVise } from "@/domaine/calendrier/replanification";
import { ORDRE_RESEAUX, RESEAUX_CALENDRIER } from "./BarreFiltres";
import { PastilleFormat } from "./PastilleFormat";
import { nombreVisuels } from "./formats-visuels";
import { MonogrammeReseau, dureeLisible, estBrouillonDiffuseur, trierEntrees, heureLisible, jourLisible, reseauConnu, styleReseau, type EntreeCarte } from "./CarteEntreeCalendrier";
import { GrilleSemaine } from "./GrilleSemaine";
import { PHRASES_VERROU, lireCleFiche, verrouFiche } from "./FicheEntree";
import { LIBELLES_ENVOI, PHRASE_SUPPRESSION_NON_ABOUTIE, PHRASE_LECTURE_SEULE_DIFFUSEUR, adresseDiffuseurSure, PHRASE_DEPUIS_LA_VIDEO, apercuReseau, deplacerEntree, entreeVoisine, estProgrammeeDeplacable, estPublicationLocaleDeplacable, extraireHashtags, type EntreeApercu } from "./apercu-reseau";
import { AlerteDureeReseau } from "@/components/publication/AlerteDureeReseau";
import { ApercuMedia } from "./ApercuMedia";
import { AlerteReel } from "./AlerteReel";
import { SectionReels } from "./SectionReels";
import { ApercuEpingle } from "@/components/visuels/ApercuEpingle";
import { ControleEpingleFiche } from "./ControleEpingleFiche";
import { PastilleStatutPlan } from "./PastilleStatutPlan";
import { PretAPartir } from "./PretAPartir";
import { RetirerDuCalendrier } from "./RetirerDuCalendrier";
import { RetirerProgrammation } from "./RetirerProgrammation";
import { RetirerRapatriee } from "./RetirerRapatriee";
import { SupprimerEntree } from "./SupprimerEntree";
import { VignetteDiffuseur } from "./VignetteDiffuseur";
import type { CodeControle } from "@/services/pret-a-partir";
import { SaisieMotCommentaire } from "./SaisieMotCommentaire";
import { motAdmissible } from "@/domaine/guide-reseau/mot-publication";
import { BlocMotsCommentaires, type MotsPublication } from "./BlocMotsCommentaires";
import { accepteReponseAutomatique, nomReponseALaMain } from "@/domaine/calendrier/reponses-auto";
import { TiroirAccessible } from "./TiroirAccessible";
import { filtrerEntrees, type CriteresFiltre } from "@/domaine/calendrier/regroupement";
import type { IdReseau } from "@/domaine/types";
import type { CiblesFormat } from "@/domaine/cadence/cibles-format";
import { compteursParCase, entreeCompteur, formatAfficheDeEntree, formatsDesEntrees, pastillesDesEntrees, rangeesDeCadence, type EntreeCompteur } from "./rangees-calendrier";

export interface ProprietesApercuPublication {
  /** L'entrée à montrer ; absente (panneau fermé ou entrée disparue) : rien n'est rendu. */
  entree: EntreeApercu;
  /** Jour de Paris d'aujourd'hui (AAAA-MM-JJ), fourni par l'appelant. */
  aujourdhui: string;
  onPrecedente: () => void;
  onSuivante: () => void;
  onFermer: () => void;
  /** Un nouveau jour (AAAA-MM-JJ) a été choisi dans le champ. */
  onChangerDate: (jour: string) => void;
  /**
   * Lot 5 : un nouveau jour (AAAA-MM-JJ) ET une heure (HH:MM, Paris) ont été enregistrés (bouton « Enregistrer la date »).
   * Utilisée pour une entrée `replanifiable` ; sans elle, le champ de date seul et `onChangerDate` restent.
   */
  onChangerDateHeure?: (jour: string, heure: string) => void | Promise<unknown>;
  /** Phrase sous le champ de date : un refus, ou une précision. */
  message?: string | null;
  tonMessage?: "alerte" | "info";
  /** Mot-clé, guide et commentaires (RC-38), fournis par l'appelant ; montrés seulement sur Instagram et Facebook (CAL-04). */
  mots?: MotsPublication | null;
}

/** Geste du bouton « Copier » du tiroir : presse-papiers du navigateur, sans appel serveur ; sans presse-papiers, rien ne se passe. */
function copierDansLePressePapiers(texte: string): void {
  try {
    void navigator.clipboard?.writeText(texte).catch(() => undefined);
  } catch {
    /* presse-papiers indisponible */
  }
}

/**
 * « Prêt à partir ? » d'une entrée, à partir de ce qu'elle porte déjà (réseau, texte, hashtags du texte, date, type, premier
 * commentaire s'il est connu). Le fichier décrit et le mot ne sont pas dans ces données : « à vérifier à la main », jamais inventés.
 */
function pretAPartirDe(entree: EntreeApercu) {
  // Heure illisible ou absente : pas d'instant (la ligne « Il manque la date et l'heure » reste), jamais « 00:00 » inventé.
  const heure = heureLisible(entree.heure);
  const instant = jourLisible(entree.jour) && heure ? `${entree.jour}T${heure}` : null;
  const averifier: CodeControle[] = ["fichier"];
  const commentaireConnu = typeof entree.premierCommentaire === "string" && entree.premierCommentaire.trim() !== "";
  if (!commentaireConnu) averifier.push("premier-commentaire");
  if (accepteReponseAutomatique(entree.reseau)) averifier.push("mot");
  return {
    averifier,
    publications: [{ reseau: entree.reseau, texte: entree.texte, hashtags: extraireHashtags(entree.texte ?? ""), premierCommentaire: entree.premierCommentaire, instant, typeContenu: entree.type }],
  };
}

const CHAMP_DE_SAISIE = new Set(["INPUT", "TEXTAREA", "SELECT"]);
const BOUTON = "min-h-[38px] rounded-[10px] border border-trait-fort bg-surface-2 px-3 py-1.5 text-sm font-bold text-texte hover:bg-surface-3";

const CHAMP = "mt-1 block w-full rounded-[9px] border border-trait-fort bg-surface-2 p-2 text-sm text-texte";

/** Lot 5 · jour (à partir d'aujourd'hui) et heure de Paris (pas de 5 minutes) : rien ne part avant « Enregistrer la date ». */
export function ChampsDateHeure({ jour, heure, aujourdhui, onEnregistrer }: { jour: string; heure: string; aujourdhui: string; onEnregistrer: (jour: string, heure: string) => void | Promise<unknown> }): ReactNode {
  const [j, setJ] = useState(jour);
  const [h, setH] = useState(heure);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const enregistrer = async () => {
    if (envoi) return;
    if (!jourLisible(j)) return setErreur("Choisissez un jour.");
    if (j < aujourdhui) return setErreur("Impossible : ce jour est passé.");
    if (!heureLisible(h)) return setErreur("Indiquez une heure (HH:MM).");
    // Aujourd'hui, une heure déjà passée (ou à moins de 30 minutes) : mêmes règles que le serveur, sans appel.
    if (j === aujourdhui) {
      const vise = instantVise(j, h);
      if (!vise.ok) return setErreur(PHRASES_REPLANIFICATION[vise.refus]);
      // Origine fictive très lointaine : seule la règle sur l'instant visé est utile ici.
      const refus = controlerDate(vise.iso, "9999-12-31T00:00:00Z", new Date());
      if (refus === "date-passee" || refus === "trop-proche") return setErreur(PHRASES_REPLANIFICATION[refus]);
    }
    setErreur(null);
    if (j === jour && h === heure) return;
    setEnvoi(true);
    try {
      await onEnregistrer(j, h);
    } finally {
      setEnvoi(false);
    }
  };
  return (
    <>
      <label htmlFor="apercu-date" className="text-sm font-bold text-texte">
        Déplacer au
      </label>
      <input id="apercu-date" type="date" value={j} min={aujourdhui} onChange={(e) => setJ(e.target.value)} className={CHAMP} />
      <label htmlFor="apercu-heure" className="mt-2 block text-sm font-bold text-texte">
        À quelle heure (heure de Paris)
      </label>
      <input id="apercu-heure" type="time" step={300} value={h} onChange={(e) => setH(e.target.value)} className={CHAMP} />
      <button type="button" onClick={() => void enregistrer()} disabled={envoi} aria-busy={envoi} className={cn(BOUTON, "mt-2 disabled:opacity-60")}>
        Enregistrer la date
      </button>
      {erreur && (
        <p role="alert" className="mt-1 text-xs font-bold text-texte">
          {erreur}
        </p>
      )}
    </>
  );
}

/** Le panneau : sans état propre, tout vient de l'appelant. */
export function ApercuPublication({ entree, aujourdhui, onPrecedente, onSuivante, onFermer, onChangerDate, onChangerDateHeure, message, tonMessage = "alerte", mots }: ProprietesApercuPublication): ReactNode {
  if (!entree) return null;
  const a = apercuReseau(entree, aujourdhui, Boolean(onChangerDateHeure));
  // T13 : le mot lié à la publication (registre des mots) arrive jusqu'au bloc ; sans mot fourni par l'appelant, on ne montre que lui.
  const motsAffiches: MotsPublication | null | undefined = mots ?? (entree.mot ? { mot: entree.mot, commentaires: null } : null);
  const nom = a.nomReseau;
  // Retrait : seulement une publication de carrousel « programmée », à venir (le serveur refuse le reste).
  // CAL-23 : une entrée de créneau programmée (chez le diffuseur) se retire par l'action de CAL-22 ; l'ancien geste local reste pour les autres.
  const retirableChezDiffuseur = lireCleFiche(entree.cle)?.origine === "creneau" && entree.etat === "programme" && jourLisible(entree.jour) && entree.jour >= aujourdhui;
  const retirable = lireCleFiche(entree.cle)?.origine === "publication" && entree.etat === "programme" && entree.type === "carrousel" && jourLisible(entree.jour) && entree.jour >= aujourdhui;
  // Carte « publication » d'un visuel programmé (épingle, image) : le serveur retrouve son créneau et la retire chez Zernio puis du calendrier.
  const retirableCarteCreneau = !retirable && lireCleFiche(entree.cle)?.origine === "publication" && entree.etat === "programme" && entree.type !== "video" && entree.chezDiffuseur !== true && jourLisible(entree.jour) && entree.jour >= aujourdhui;

  // RAP-3 : post repris du diffuseur. Seul geste : le retirer du calendrier (local, il reste programmé chez le diffuseur).
  const chez = entree.chezDiffuseur === true;
  const retirableRapatriee = chez && lireCleFiche(entree.cle)?.origine === "publication" && !["publie", "retire_diffuseur", "essai"].includes(entree.etat);

  const lienDiffuseur = chez ? adresseDiffuseurSure(entree.lienDiffuseur) : null;

  const surTouche = (e: KeyboardEvent<HTMLElement>) => {
    // Une touche déjà traitée plus bas (flèches du carrousel, Échap de la vue agrandie) ne change pas de publication.
    if (e.defaultPrevented) return;
    if (e.key === "Escape") {
      e.preventDefault();
      onFermer();
      return;
    }
    if (CHAMP_DE_SAISIE.has((e.target as HTMLElement | null)?.tagName ?? "")) return;
    if (e.key === "ArrowRight") onSuivante();
    else if (e.key === "ArrowLeft") onPrecedente();
  };

  // Épingle Pinterest : l'aperçu dédié (image 2:3, texte alternatif, tableau, lien vérifié comme à l'envoi) remplace le visuel générique.
  const ep = entree.reseau === "pinterest" ? entree.epingle : undefined;
  const tableau = entree.tableauPinterest?.trim() || (entree.canalNom ?? "").split(" · ").slice(1).join(" · ").trim() || entree.canalNom || "—";
  const visuel = ep ? (
    <div className="my-2">
      <ApercuEpingle imageUrl={ep.imageUrl} titre={ep.titre} description={entree.texte ?? ""} texteAlternatif={ep.texteAlternatif} lien={ep.lien} tableau={tableau} contenuIA={ep.contenuIA} domaine={ep.domaine} />
      {lireCleFiche(entree.cle)?.origine === "creneau" && <ControleEpingleFiche key={lireCleFiche(entree.cle)!.id} creneauId={lireCleFiche(entree.cle)!.id} />}
    </div>
  ) : (
    <div className="relative my-2 grid min-h-[160px] place-items-center overflow-hidden rounded-[10px] border border-trait bg-surface-3 text-center text-sm font-bold text-texte-doux">
      {chez ? (
        entree.vignette ? <VignetteDiffuseur key={entree.cle} src={entree.vignette} alt={`Image du post ${nom} ${estBrouillonDiffuseur(entree.etat) ? "brouillon chez le diffuseur" : "programmé chez le diffuseur"}`} taille={320} grande /> : <span>Pas d&apos;image sur ce post</span>
      ) : entree.type === "carrousel" || (a.media.genre === "video" && a.media.url) || (entree.type === "infographie" && a.media.url) ? (
        <ApercuMedia key={entree.cle} type={a.media.genre === "video" ? "video" : entree.type === "infographie" ? "infographie" : "carrousel"} url={a.media.url} poster={a.media.poster} pages={entree.media?.pages} />
      ) : a.media.genre === "image" && a.media.url ? (
        // eslint-disable-next-line @next/next/no-img-element -- adresse libre d'un visuel du Studio, montrée entière
        <img src={a.media.url} alt={`Visuel de la publication ${nom}`} className="max-h-[60vh] w-full object-contain" />
      ) : (
        <span>Visuel à venir</span>
      )}
      {a.disposition === "legende-sur-media" && a.texte && (
        // Carrousel : la légende se lit sous les boutons de pages, sans les recouvrir.
        <p className={cn("whitespace-pre-line bg-voile p-3 text-left text-sm font-semibold text-sur-orange", entree.type === "carrousel" ? "w-full" : "absolute inset-x-0 bottom-0")}>{a.texte}</p>
      )}
    </div>
  );
  const texte = ep ? null : (
    <p className="my-2 whitespace-pre-line text-sm text-texte">{a.texte || "Texte à écrire."}</p>
  );

  return (
    <TiroirAccessible aria-label={`Aperçu de la publication ${nom}, ${a.dateDite}`} data-apercu={entree.cle} data-reseau={entree.reseau} style={styleReseau(entree.reseau)} onFermer={onFermer}>
    <aside onKeyDown={surTouche}>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onPrecedente} className={BOUTON}>
          <Icone nom="chevron-gauche" size={14} /> Précédente
        </button>
        <button type="button" onClick={onSuivante} className={BOUTON}>
          Suivante <Icone nom="chevron-droite" size={14} />
        </button>
        <button type="button" onClick={onFermer} autoFocus className={cn(BOUTON, "ml-auto")}>
          Fermer
        </button>
      </div>

      <h2 className="mt-3 flex items-center gap-2 font-titre text-lg text-texte">
        {reseauConnu(entree.reseau) && <MonogrammeReseau reseau={entree.reseau} />}
        {nom}
        <PastilleFormat format={formatAfficheDeEntree(entree)} type={entree.type} duree={dureeLisible(entree.media?.dureeSec)} visuels={formatAfficheDeEntree(entree) === "carrousel" ? nombreVisuels(entree) : null} />
      </h2>
      <p className="text-xs text-texte-faible">{a.dateDite}</p>
      {chez && entree.canalNom && <p data-compte-fiche className="text-xs text-texte-faible">Compte : {entree.canalNom}</p>}
      <p className="mt-1 text-xs text-texte-faible">Cadre : {a.media.ratio}</p>
      {entree.media?.genre === "video" && (
        <div className="mt-1">
          <AlerteDureeReseau reseaux={[entree.reseau]} dureeSec={entree.media.dureeSec} />
          <AlerteReel description={{ reseau: entree.reseau, type: "video", ratio: entree.media.ratio, dureeSec: entree.media.dureeSec }} />
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-2 rounded-[10px] bg-surface-1 p-2 text-sm font-bold text-texte">
        <PastilleStatutPlan etat={entree.etat} libelles={LIBELLES_ENVOI} />
        <span>{a.phraseEtat}</span>
        {entree.essai && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-bold text-texte-doux">{entree.essaiExpire ? "Essai (expiré)" : "Essai"}</span>}
      </div>
      {entree.message && <p className="mt-2 rounded-[10px] bg-surface-1 p-2 text-sm font-bold text-texte">{entree.message}</p>}
      {a.campagne && <p className="mt-2 text-xs text-texte-doux">Campagne d&apos;origine : {a.campagne}</p>}

      <section data-disposition={a.disposition} aria-label={`Rendu sur ${nom}`} className="mt-2">
        {a.disposition === "texte-dessus" && (
          <>
            {texte}
            {visuel}
          </>
        )}
        {a.disposition === "media-dessus" && (
          <>
            {visuel}
            {texte}
          </>
        )}
        {a.disposition === "legende-sur-media" && visuel}
      </section>

      {a.hashtags.length > 0 && (
        <p className="text-sm text-texte-doux">
          <span className="font-bold text-texte">Hashtags</span> : {a.hashtags.join(" ")}
        </p>
      )}

      {!chez && (
        <div className="mt-3 text-sm">
          <p className="font-bold text-texte">Premier commentaire</p>
          <p className="text-texte-doux">{a.premierCommentaire ?? a.phrasePremierCommentaire}</p>
        </div>
      )}

      {accepteReponseAutomatique(entree.reseau) ? (
        <>
          <BlocMotsCommentaires reseau={entree.reseau} mots={motsAffiches} />
          {lireCleFiche(entree.cle)?.origine === "publication" && !entree.chezDiffuseur && motAdmissible({ reseau: entree.reseau, story: entree.story === true }) /* une Story est refusée par le serveur */ && (
            <SaisieMotCommentaire key={entree.cle} cle={entree.cle} mot={(entree.motSaisi || motsAffiches?.mot) ?? undefined} guideId={entree.guideId} />
          )}
        </>
      ) : (
        nomReponseALaMain(entree.reseau) && (
          <section aria-label="Réponses aux commentaires" className="mt-2 text-sm text-texte-doux">
            <p>
              Réponses aux commentaires : toujours à la main sur {nomReponseALaMain(entree.reseau)}.{" "}
              <Link href="/a-traiter" className="font-bold text-texte underline">
                À traiter
              </Link>
            </p>
          </section>
        )
      )}

      {!chez && (
        <div className="mt-3">
          <PretAPartir {...pretAPartirDe(entree)} onCopier={copierDansLePressePapiers} />
        </div>
      )}

      {chez ? (
        <div className="mt-3 rounded-[10px] bg-surface-1 p-2 text-sm font-bold text-texte">
          <p data-lecture-seule>{PHRASE_LECTURE_SEULE_DIFFUSEUR}</p>
          {lienDiffuseur && (
            <a href={lienDiffuseur} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-11 items-center rounded-[10px] border border-trait-fort px-3 font-bold text-texte hover:bg-surface-3">
              Ouvrir chez le diffuseur
            </a>
          )}
        </div>
      ) : (
      <div className="mt-3">
        {a.replanifiable && onChangerDateHeure ? (
          <ChampsDateHeure key={`${entree.cle}|${entree.jour}|${entree.heure ?? ""}`} jour={entree.jour} heure={heureLisible(entree.heure) ?? ""} aujourdhui={aujourdhui} onEnregistrer={onChangerDateHeure} />
        ) : (
          <>
        <label htmlFor="apercu-date" className="text-sm font-bold text-texte">
          Déplacer au
        </label>
        <input
          id="apercu-date"
          type="date"
          value={entree.jour}
          min={aujourdhui}
          disabled={!(a.deplacable || a.publicationLocaleDeplacable) || (a.verrou !== null && !a.programmeeDeplacable && !a.publicationLocaleDeplacable)}
          onChange={(e) => {
            if (e.target.value) onChangerDate(e.target.value);
          }}
          className="mt-1 block w-full rounded-[9px] border border-trait-fort bg-surface-2 p-2 text-sm text-texte disabled:opacity-60"
        />
          </>
        )}
        <p className="mt-1 text-xs text-texte-faible">{a.phraseVerrou ?? "L'heure ne change pas."}</p>
        {message && (
          <p role={tonMessage === "alerte" ? "alert" : "status"} className="mt-2 rounded-[10px] bg-surface-1 p-2 text-sm font-bold text-texte">{message}</p>
        )}
      </div>
      )}

      {entree.lienSource && (
        <Link href={entree.lienSource} className="mt-4 inline-flex min-h-[38px] items-center rounded-[10px] border border-trait-fort px-3 text-sm font-bold text-texte hover:bg-surface-3">
          Ouvrir la vidéo
        </Link>
      )}
      {retirable && <RetirerDuCalendrier key={entree.cle} cle={entree.cle} />}
      {retirableRapatriee && <RetirerRapatriee key={entree.cle} publicationId={lireCleFiche(entree.cle)!.id} brouillon={estBrouillonDiffuseur(entree.etat) || !!entree.brouillonRepris} introuvable={entree.etat === "a_verifier"} />}
      {lireCleFiche(entree.cle)?.origine === "publication" && !["publie", "retire_diffuseur", "essai"].includes(entree.etat) && (
        <SupprimerEntree key={entree.cle} publicationId={lireCleFiche(entree.cle)!.id} raisonDesaccord={entree.etat === "a_verifier" ? "le diffuseur ne retrouve plus ce post, ou n'a pas confirmé sa suppression. Vérifiez-le chez le diffuseur." : entree.erreurSuppression ? PHRASE_SUPPRESSION_NON_ABOUTIE : undefined} />
      )}
      {(retirableChezDiffuseur || retirableCarteCreneau) && <RetirerProgrammation key={entree.cle} cle={entree.cle} />}
    </aside>
    </TiroirAccessible>
  );
}

/* ------------------------------------------------------------------ */

export type DecalerLeJour = (saisie: { id: string; nouveauJour: string; raison: string; cle: string }) => Promise<{ ok: true; donnees: unknown; avertissement?: string } | { ok: false; message: string }>;

/** Action de CAL-23 pour une publication DÉJÀ programmée : elle la retire chez Zernio puis la recrée au nouveau jour. */
export type DeplacerLaProgrammation = (cle: string, nouveauJour: string, cleFormulaire: string) => Promise<{ ok: true; donnees: { message?: string } } | { ok: false; message: string }>;

/** Action d'une publication LOCALE programmée : elle change seulement la date du Studio, sans aucun appel au diffuseur. */
export type DeplacerLaPublicationLocale = (cle: string, nouveauJour: string, cleFormulaire: string) => Promise<{ ok: true; donnees: { message?: string } } | { ok: false; message: string }>;

/** Lot 5 · action de replanification (ADR-0017) : un réseau, jour + heure de Paris, aussi chez Zernio. Doublure en test. */
export type ReplanifierLaPublication = (cle: string, jour: string, heure: string, cleFormulaire: string) => Promise<{ ok: true; donnees: { message?: string } } | { ok: false; message: string }>;

export interface ProprietesSemaineAvecApercu {
  entrees: readonly EntreeApercu[];
  /** N'importe quel jour de Paris de la semaine à montrer. */
  semaineDu: string;
  /** Jour de Paris d'aujourd'hui (AAAA-MM-JJ). */
  aujourdhui: string;
  /** Action de décalage de L4-06 (doublure en test). */
  decaler?: DecalerLeJour;
  /** Action de déplacement d'une publication déjà programmée, CAL-23 (doublure en test). */
  deplacerProgramme?: DeplacerLaProgrammation;
  /** Action de déplacement d'une publication LOCALE programmée, pas encore partie (doublure en test). */
  deplacerLocale?: DeplacerLaPublicationLocale;
  /** Action de replanification d'une publication (date et heure, aussi chez Zernio) : l'aiguillage des entrées `replanifiable` (doublure en test). */
  replanifier?: ReplanifierLaPublication;
  /** Filtres du calendrier (CAL-12) : la grille et les flèches Précédente / Suivante ne parcourent que les entrées gardées. Absent : toutes. */
  criteres?: CriteresFiltre;
  /**
   * Cibles par semaine et par format : la grille passe alors par rangées de cadence (une par format suivi, avec cible, programmé,
   * manque et cases « Manque »). Absentes : une ligne par réseau, rendu d'avant.
   */
  cibles?: CiblesFormat;
  /** Les entrées de la semaine SANS les filtres, réduites par `entreeCompteur` : les compteurs des rangées ne bougent pas quand on filtre. Absentes : `entrees`. */
  entreesSemaine?: readonly EntreeCompteur[];
}

const RAISON = "Déplacée depuis l'aperçu du calendrier";
const PHRASE_PAS_DEPLACABLE_D_ICI = "Cette publication ne peut pas être déplacée d'ici.";

/** Retour d'un dépôt de carte : montré sous la grille (fiche fermée ou non), avec la publication concernée. */
interface RetourDepot {
  texte: string;
  ton: "alerte" | "info";
  titre: string;
}
const JOUR_COURT = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** La semaine en couloirs et son panneau d'aperçu : un clic ouvre, les flèches passent, la date se voit aussitôt. */
export function SemaineAvecApercu({
  entrees,
  semaineDu,
  aujourdhui,
  decaler = decalerEntree as DecalerLeJour,
  deplacerProgramme = deplacerProgrammationAction as DeplacerLaProgrammation,
  deplacerLocale = deplacerPublicationLocaleAction as DeplacerLaPublicationLocale,
  replanifier = replanifierPublicationAction as ReplanifierLaPublication,
  criteres,
  cibles,
  entreesSemaine,
}: ProprietesSemaineAvecApercu): ReactNode {
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [deplacements, setDeplacements] = useState<Readonly<Record<string, { jour: string; heure?: string }>>>({});
  const [retour, setRetour] = useState<{ cle: string; texte: string; ton: "alerte" | "info" } | null>(null);
  const [retourDepot, setRetourDepot] = useState<RetourDepot | null>(null);
  // Les demandes se suivent l'une après l'autre : aucune n'est jetée (un « Annuler » ou un 2e dépôt pendant l'attente passe après).
  const file = useRef<Promise<unknown>>(Promise.resolve());
  const entreesRef = useRef(entrees);
  // Les références sont recopiées après chaque rendu (jamais pendant : règle react-hooks/refs) ; les appels en file les relisent à jour.
  useLayoutEffect(() => {
    entreesRef.current = entrees;
  }, [entrees]);
  const deplacementsRef = useRef<Readonly<Record<string, { jour: string; heure?: string }>>>({});
  useLayoutEffect(() => {
    deplacementsRef.current = deplacements;
  }, [deplacements]);

  // Les jours changés ici s'appliquent par-dessus les données reçues : un nouvel envoi de la page ne les écrase pas.
  const liste = useMemo(() => entrees.reduce<readonly EntreeApercu[]>((acc, e) => (deplacements[e.cle] ? deplacerEntree(acc, e.cle, deplacements[e.cle].jour, deplacements[e.cle].heure) : acc), entrees), [entrees, deplacements]);
  // La liste filtrée : c'est elle que montre la grille et que parcourent les flèches.
  const visibles = useMemo(() => (criteres ? filtrerEntrees(liste, criteres) : liste), [liste, criteres]);
  // Compteurs des rangées : toute la semaine (sans filtres), avec les jours changés ici.
  const pourCompteurs = useMemo(() => (entreesSemaine ?? liste.map(entreeCompteur)).map((e) => (deplacements[e.cle] ? { ...e, jour: deplacements[e.cle].jour } : e)), [entreesSemaine, liste, deplacements]);
  const courante = ouverte ? liste.find((e) => e.cle === ouverte) : undefined;
  // Un réseau hors des quatre du calendrier garde son couloir : rien n'est caché.
  // Les réseaux filtrés disparaissent (aucune rangée vide) ; l'ordre est celui du calendrier.
  const reseaux: IdReseau[] = useMemo(() => ORDRE_RESEAUX.filter((r) => (RESEAUX_CALENDRIER.includes(r) || liste.some((e) => e.reseau === r)) && (!criteres?.reseaux || criteres.reseaux.includes(r))), [liste, criteres]);

  const ouvrir = (carte: EntreeCarte) => {
    if (!liste.some((e) => e.cle === carte.cle)) return;
    setOuverte(carte.cle);
    setRetour(null);
  };
  const aller = (sens: 1 | -1) => {
    if (!ouverte) return;
    // Une entrée ouverte que le filtre masque : on repart du début (ou de la fin) de la liste filtrée.
    const voisine = entreeVoisine(visibles, ouverte, sens) ?? (sens === 1 ? trierEntrees(visibles)[0] : trierEntrees(visibles).at(-1));
    if (voisine) {
      setOuverte(voisine.cle);
      setRetour(null);
    }
  };
  const rangees = useMemo(() => (cibles ? rangeesDeCadence(cibles, pourCompteurs, reseaux) : undefined), [cibles, pourCompteurs, reseaux]);
  const compteParCase = useMemo(() => (rangees ? compteursParCase(rangees, pourCompteurs) : undefined), [rangees, pourCompteurs]);
  const pastilles = useMemo(() => pastillesDesEntrees(visibles), [visibles]);
  const formats = useMemo(() => formatsDesEntrees(visibles), [visibles]);
  /** L'entrée telle qu'elle est À CET INSTANT (jours déjà changés ici compris), pas telle qu'elle était au clic. */
  const entreeAJour = (cle: string): EntreeApercu | undefined => {
    const base = entreesRef.current.find((e) => e.cle === cle);
    const d = deplacementsRef.current[cle];
    return base && d ? deplacerEntree([base], cle, d.jour, d.heure)[0] : base;
  };
  const mettreDeplacement = (suite: (d: Readonly<Record<string, { jour: string; heure?: string }>>) => Readonly<Record<string, { jour: string; heure?: string }>>) => {
    deplacementsRef.current = suite(deplacementsRef.current);
    setDeplacements(suite);
  };
  const enFile = <T,>(f: () => Promise<T>): Promise<T> => {
    const p = file.current.then(f);
    file.current = p.catch(() => undefined);
    return p;
  };

  /**
   * Un changement de date (champ, ou carte déposée). `heure` : celle choisie ; absente, l'heure d'origine est gardée.
   * `retourArriere` : remise d'une carte à sa place (« Annuler »), même action, nouvelle clé de formulaire.
   */
  async function changer(cleEntree: string, jour: string, heureChoisie: string | undefined, origine: "fiche" | "depot"): Promise<boolean> {
    // Relue au départ de l'appel : une demande précédente a pu changer le jour entre-temps.
    const cible = entreeAJour(cleEntree);
    if (!cible || !jourLisible(jour)) return true;
    const resume = (cible.titre || cible.texte || "").trim().slice(0, 60);
    const titre = `${apercuReseau(cible, aujourdhui).nomReseau}${resume ? ` — ${resume}` : ""}`;
    const signaler = (texte: string, ton: "alerte" | "info") => {
      if (origine === "depot") setRetourDepot({ texte, ton, titre });
      else setRetour({ cle: cible.cle, texte, ton });
    };
    const refuser = (texte: string) => {
      signaler(texte, "alerte");
      return false;
    };
    const replanifiable = apercuReseau(cible, aujourdhui).replanifiable;
    const heure = heureLisible(heureChoisie) ?? heureLisible(cible.heure);
    if (jour === cible.jour && (!replanifiable || heure === heureLisible(cible.heure))) return true;
    // Déjà programmée (entrée de créneau, à venir) : sa date se change quand même ; son texte reste verrouillé par ailleurs.
    // Publication LOCALE programmée : même chose, mais le changement reste dans le Studio (aucun appel au diffuseur).
    const locale = estPublicationLocaleDeplacable(cible, aujourdhui);
    const programmee = estProgrammeeDeplacable(cible, aujourdhui);
    if (!replanifiable && !programmee && !locale) {
      const verrou = verrouFiche(cible, aujourdhui);
      if (verrou) return refuser(PHRASES_VERROU[verrou]);
    }
    if (jour < aujourdhui) return refuser("Impossible : ce jour est passé.");
    const cle = lireCleFiche(cible.cle);
    if (replanifiable && !heure) return refuser("Indiquez une heure (HH:MM).");
    const phraseNonDeplacable = cible.type === "video" ? PHRASE_DEPUIS_LA_VIDEO : PHRASE_PAS_DEPLACABLE_D_ICI;
    if (!replanifiable && !locale && (!cle || cle.origine !== "creneau")) return refuser(phraseNonDeplacable);
    const avant = deplacementsRef.current[cible.cle];
    const revenir = () =>
      mettreDeplacement((d) => Object.fromEntries([...Object.entries(d).filter(([k]) => k !== cible.cle), ...(avant ? [[cible.cle, avant]] : [])]));
    mettreDeplacement((d) => ({ ...d, [cible.cle]: { jour, ...(replanifiable && heure ? { heure } : {}) } }));
    setRetour(null);
    if (origine === "depot") setRetourDepot(null);
    // Phrase du jour hors de la grille montrée : la carte n'y sera plus, il faut le dire.
    const autreSemaine = !plageSemaine(semaineDu).jours.includes(jour)
      ? `Déplacée au ${JOUR_COURT.format(new Date(`${jour}T12:00:00Z`))}, dans une autre semaine : elle n'est plus dans cette grille.`
      : null;
    const dire = (r: { ok: true; donnees: { message?: string } } | { ok: false; message: string }): boolean => {
      if (!r.ok) {
        revenir();
        return refuser(r.message);
      }
      const texte = [autreSemaine, r.donnees.message].filter(Boolean).join(" ");
      if (texte) signaler(texte, "info");
      return true;
    };
    try {
      if (replanifiable && heure) {
        // Lot 5 : le service décide du chemin (local, Zernio programmé, brouillon) et ne change rien si Zernio refuse.
        return dire(await replanifier(cible.cle, jour, heure, crypto.randomUUID()));
      } else if (locale) {
        // Publication locale : le service change seulement la date du Studio. Aucun appel au diffuseur, aucun faux succès.
        return dire(await deplacerLocale(cible.cle, jour, crypto.randomUUID()));
      } else if (programmee) {
        // CAL-23 : le Studio la retire chez Zernio puis la recrée au nouveau jour. Aucune écriture locale : le serveur seul décide.
        return dire(await deplacerProgramme(cible.cle, jour, crypto.randomUUID()));
      } else if (cle && cle.origine === "creneau") {
        const r = await decaler({ id: cle.id, nouveauJour: jour, raison: RAISON, cle: crypto.randomUUID() });
        if (!r.ok) {
          revenir();
          return refuser(r.message);
        }
        // Décalage réussi : rien n'est remis en place. Avertissement du serveur repris tel quel, après la phrase « autre semaine » s'il y a lieu.
        const texte = [autreSemaine, r.avertissement].filter(Boolean).join(" ");
        if (texte) signaler(texte, "info");
        return true;
      } else {
        // Inatteignable après la garde ci-dessus ; on rend la carte à son jour plutôt que de laisser un faux déplacement.
        revenir();
        return refuser(phraseNonDeplacable);
      }
    } catch {
      revenir();
      return refuser("Le changement de date n'a pas pu être fait. Réessayez.");
    }
  }

  const changerDate = (jour: string) => (courante ? enFile(() => changer(courante.cle, jour, undefined, "fiche")) : Promise.resolve(true));
  const changerDateHeure = (jour: string, heure: string) => (courante ? enFile(() => changer(courante.cle, jour, heure, "fiche")) : Promise.resolve(true));
  // Carte déposée sur un autre jour : l'heure d'origine est gardée (relue au départ de l'appel). `false` : le serveur a refusé, la grille retire son bandeau.
  const deposer = (carte: EntreeCarte, jour: string) => enFile(() => changer(carte.cle, jour, entreeAJour(carte.cle)?.heure, "depot"));
  // « Annuler » (10 s) : même action vers l'ancien jour, mise à la suite des demandes en cours (jamais jetée).
  const annulerDepot = (carte: EntreeCarte, jourAvant: string) => {
    void enFile(() => changer(carte.cle, jourAvant, entreeAJour(carte.cle)?.heure, "depot"));
  };

  return (
    <>
      <GrilleSemaine semaineDu={semaineDu} aujourdhui={aujourdhui} entrees={visibles} reseaux={reseaux} {...(rangees ? { rangees } : {})} {...(compteParCase ? { compteParCase } : {})} pastilles={pastilles} formats={formats} libellesEtat={LIBELLES_ENVOI} onOuvrirEntree={ouvrir} onDeplacer={deposer} onAnnulerDeplacement={annulerDepot} />
      {retourDepot && (
        <p role={retourDepot.ton === "alerte" ? "alert" : "status"} data-retour-depot className="mt-2 rounded-[10px] bg-surface-1 p-2 text-sm font-bold text-texte">
          <span className="text-texte-doux">{retourDepot.titre} : </span>
          {retourDepot.texte}
        </p>
      )}
      <SectionReels entrees={visibles.filter((e) => e.reel)} jours={plageSemaine(semaineDu).jours} />
      {courante && (
        <ApercuPublication
          entree={courante}
          aujourdhui={aujourdhui}
          onPrecedente={() => aller(-1)}
          onSuivante={() => aller(1)}
          onFermer={() => setOuverte(null)}
          onChangerDate={(j) => void changerDate(j)}
          onChangerDateHeure={(j, h) => changerDateHeure(j, h)}
          message={retour && retour.cle === courante.cle ? retour.texte : null}
          tonMessage={retour?.ton}
        />
      )}
    </>
  );
}
