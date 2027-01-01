"use client";

/**
 * Aperçu de la publication sur place (RC-36) : un clic sur une carte de la semaine ouvre ce panneau à droite, sans
 * quitter le calendrier. Il montre le rendu du réseau (texte, visuel ou lecteur vidéo, hashtags, premier commentaire),
 * le format, la date et l'heure de Paris, l'état et la campagne d'origine. Les flèches passent à la suivante ; la date
 * changée ici se voit aussitôt dans la grille. Rien n'est publié d'ici : le décalage est l'action de L4-06.
 * Disposition, mots et couleurs : la maquette validée (docs/maquettes/calendrier/calendrier-du-studio.html).
 */
import Link from "next/link";
import { useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { Icone } from "@/components/ui/Icone";
import { cn } from "@/lib/cn";
import { adresseVueJour, plageSemaine } from "@/lib/calendrier-plages";
import { PHRASES_REPLANIFICATION, controlerDate, instantVise } from "@/domaine/calendrier/replanification";
import { ORDRE_RESEAUX, RESEAUX_CALENDRIER } from "./BarreFiltres";
import { PastilleFormat } from "./PastilleFormat";
import { nombreVisuels } from "./formats-visuels";
import { MonogrammeReseau, dureeLisible, estBrouillonDiffuseur, trierEntrees, heureLisible, jourLisible, reseauConnu, styleReseau, type EntreeCarte } from "./CarteEntreeCalendrier";
import { GrilleSemaine } from "./GrilleSemaine";
import { adressePlanDuJour, estProposee } from "./entrees-proposees";
import { useChangerDate, type DecalerLeJour, type DeplacerLaProgrammation, type DeplacerLaPublicationLocale, type ReplanifierLaPublication } from "./useChangerDate";
import { DupliquerEntree } from "./DupliquerEntree";
import { lireCleFiche, verrouFiche } from "./FicheEntree";
import { EditerTexteEntree } from "./EditerTexteEntree";
import { LIBELLES_ENVOI, PHRASE_SUPPRESSION_NON_ABOUTIE, PHRASE_LECTURE_SEULE_DIFFUSEUR, adresseDiffuseurSure, apercuReseau, entreeVoisine, extraireHashtags, libelleFormatVisuel, type EntreeApercu } from "./apercu-reseau";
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
import { compteursParCase, entreeCompteur, formatAfficheDeEntree, formatsDesEntrees, pastillesDesEntrees, rangeesDeCadence, type CompteRangee, type EntreeCompteur } from "./rangees-calendrier";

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

/** Ce que « Retirer… » ouvre : chaque geste dit lui-même ce qu'il fait et demande une confirmation. */
const PHRASE_CHOIX_RETRAIT = "Choisissez ce que vous voulez faire de cette publication. Chaque choix explique ce qui change et vous demande de confirmer : rien n'est fait avant.";

const CHAMP_DE_SAISIE = new Set(["INPUT", "TEXTAREA", "SELECT"]);
const BOUTON = "min-h-11 lg:min-h-[38px] rounded-[10px] border border-trait-fort bg-surface-2 px-3 py-1.5 text-sm font-bold text-texte hover:bg-surface-3";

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

  const peutSupprimer = lireCleFiche(entree.cle)?.origine === "publication" && !["publie", "retire_diffuseur", "essai"].includes(entree.etat);
  const aGestesDeRetrait = retirable || retirableRapatriee || peutSupprimer || retirableChezDiffuseur || retirableCarteCreneau;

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
      {a.media.ratio && <p data-format-visuel className="mt-1 text-xs text-texte-faible">{libelleFormatVisuel(a.media.ratio)}</p>}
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

      {/* TC1 : une entrée de créneau pas encore partie se corrige ici (texte et premier commentaire) ; le reste garde la lecture seule. */}
      {!chez && lireCleFiche(entree.cle)?.origine === "creneau" && verrouFiche(entree, aujourdhui) === null ? (
        <EditerTexteEntree key={`${entree.cle}|${entree.texte ?? ""}|${entree.premierCommentaire ?? ""}`} cle={entree.cle} reseau={entree.reseau} texte={entree.texte ?? ""} premierCommentaire={entree.premierCommentaire} story={entree.story === true} />
      ) : (
        !chez && (
          <div className="mt-3 text-sm">
            <p className="font-bold text-texte">Premier commentaire</p>
            <p className="text-texte-doux">{a.premierCommentaire ?? a.phrasePremierCommentaire}</p>
          </div>
        )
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
          {/* D7 : une rapatriée replanifiable (programmée par le Studio) se déplace d'ici ; sinon lecture seule. */}
          {a.replanifiable && onChangerDateHeure ? (
            <ChampsDateHeure key={`${entree.cle}|${entree.jour}|${entree.heure ?? ""}`} jour={entree.jour} heure={heureLisible(entree.heure) ?? ""} aujourdhui={aujourdhui} onEnregistrer={onChangerDateHeure} />
          ) : (
            <p data-lecture-seule>{PHRASE_LECTURE_SEULE_DIFFUSEUR}</p>
          )}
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
      {!chez && reseauConnu(entree.reseau) && jourLisible(entree.jour) && lireCleFiche(entree.cle) && <DupliquerEntree key={entree.cle} cle={entree.cle} reseau={entree.reseau as IdReseau} jour={entree.jour} />}
      {aGestesDeRetrait && (
        <details data-retirer className="mt-6 border-t border-trait pt-3">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center rounded-[10px] border border-trait-fort bg-surface-2 px-3 py-1.5 text-sm font-bold text-texte hover:bg-surface-3 lg:min-h-[38px]">Retirer…</summary>
          <p className="mt-2 text-sm text-texte-doux">{PHRASE_CHOIX_RETRAIT}</p>
        {retirable && <RetirerDuCalendrier key={entree.cle} cle={entree.cle} />}
        {retirableRapatriee && <RetirerRapatriee key={entree.cle} publicationId={lireCleFiche(entree.cle)!.id} brouillon={estBrouillonDiffuseur(entree.etat) || !!entree.brouillonRepris} introuvable={entree.etat === "a_verifier"} />}
        {peutSupprimer && (
          <SupprimerEntree key={entree.cle} publicationId={lireCleFiche(entree.cle)!.id} raisonDesaccord={entree.etat === "a_verifier" ? "le diffuseur ne retrouve plus ce post, ou n'a pas confirmé sa suppression. Vérifiez-le chez le diffuseur." : entree.erreurSuppression ? PHRASE_SUPPRESSION_NON_ABOUTIE : undefined} />
        )}
        {(retirableChezDiffuseur || retirableCarteCreneau) && <RetirerProgrammation key={entree.cle} cle={entree.cle} />}
        </details>
      )}
    </aside>
    </TiroirAccessible>
  );
}

/* ------------------------------------------------------------------ */

export type { DecalerLeJour, DeplacerLaProgrammation, DeplacerLaPublicationLocale, ReplanifierLaPublication } from "./useChangerDate";

export interface ProprietesSemaineAvecApercu {
  /** D5 : comptes LinkedIn et Facebook de la semaine (sous-groupes de la grille). Absent : rangées d'avant. */
  comptes?: readonly CompteRangee[];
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
  /**
   * Filtres déjà écrits dans l'adresse (« &reseaux=… »), une chaîne : seule forme utilisable depuis la page serveur.
   * Fournie : le titre de chaque jour ouvre la vue Jour et le « + » d'un jour à venir y ajoute une publication (`&ajout=<réseau>`).
   * Absente : ni lien de jour ni « + ».
   */
  suiteJour?: string;
  /** Créneaux « Proposée » (cartes en pointillé, déjà filtrés) : montrés dans la grille, jamais des publications (ni aperçu, ni glisser) ; un clic ouvre « Plan du jour ». */
  proposees?: readonly EntreeCarte[];
}


/** La semaine en couloirs et son panneau d'aperçu : un clic ouvre, les flèches passent, la date se voit aussitôt. */
export function SemaineAvecApercu({
  comptes,
  entrees,
  semaineDu,
  aujourdhui,
  decaler,
  deplacerProgramme,
  deplacerLocale,
  replanifier,
  criteres,
  cibles,
  entreesSemaine,
  suiteJour,
  proposees = [],
}: ProprietesSemaineAvecApercu): ReactNode {
  const [ouverte, setOuverte] = useState<string | null>(null);
  // Le changement de date (champ, carte déposée, annulation) est partagé avec l'agenda : voir useChangerDate.ts.
  const { liste, deplacements, retour, retourDepot, changerDate, changerDateHeure, deposer, annulerDepot, effacerRetour } = useChangerDate({ entrees, aujourdhui, semaineDu, actions: { ...(decaler ? { decaler } : {}), ...(deplacerProgramme ? { deplacerProgramme } : {}), ...(deplacerLocale ? { deplacerLocale } : {}), ...(replanifier ? { replanifier } : {}) } });
  // La liste filtrée : c'est elle que montre la grille et que parcourent les flèches.
  const visibles = useMemo(() => (criteres ? filtrerEntrees(liste, criteres) : liste), [liste, criteres]);
  // Compteurs des rangées : toute la semaine (sans filtres), avec les jours changés ici.
  const pourCompteurs = useMemo(() => (entreesSemaine ?? liste.map(entreeCompteur)).map((e) => (deplacements[e.cle] ? { ...e, jour: deplacements[e.cle].jour } : e)), [entreesSemaine, liste, deplacements]);
  const courante = ouverte ? liste.find((e) => e.cle === ouverte) : undefined;
  // Un réseau hors des quatre du calendrier garde son couloir : rien n'est caché.
  // Les réseaux filtrés disparaissent (aucune rangée vide) ; l'ordre est celui du calendrier.
  const reseaux: IdReseau[] = useMemo(() => ORDRE_RESEAUX.filter((r) => (RESEAUX_CALENDRIER.includes(r) || liste.some((e) => e.reseau === r) || proposees.some((e) => e.reseau === r)) && (!criteres?.reseaux || criteres.reseaux.includes(r))), [liste, criteres, proposees]);

  const ouvrir = (carte: EntreeCarte) => {
    if (!liste.some((e) => e.cle === carte.cle)) return;
    setOuverte(carte.cle);
    effacerRetour();
  };
  const aller = (sens: 1 | -1) => {
    if (!ouverte) return;
    // Une entrée ouverte que le filtre masque : on repart du début (ou de la fin) de la liste filtrée.
    const voisine = entreeVoisine(visibles, ouverte, sens) ?? (sens === 1 ? trierEntrees(visibles)[0] : trierEntrees(visibles).at(-1));
    if (voisine) {
      setOuverte(voisine.cle);
      effacerRetour();
    }
  };
  const rangees = useMemo(() => (cibles ? rangeesDeCadence(cibles, pourCompteurs, reseaux, comptes) : undefined), [cibles, pourCompteurs, reseaux, comptes]);
  const compteParCase = useMemo(() => (rangees ? compteursParCase(rangees, pourCompteurs) : undefined), [rangees, pourCompteurs]);
  const pastilles = useMemo(() => pastillesDesEntrees(visibles), [visibles]);
  const formats = useMemo(() => formatsDesEntrees(visibles), [visibles]);

  return (
    <>
      <GrilleSemaine {...(suiteJour !== undefined ? { lienJour: (j: string) => adresseVueJour(j, suiteJour), lienAjout: (j: string, r: IdReseau, c?: string) => `${adresseVueJour(j, suiteJour)}&ajout=${r}${c ? `&compte=${encodeURIComponent(c)}` : ""}` } : {})} semaineDu={semaineDu} aujourdhui={aujourdhui} entrees={proposees.length ? [...visibles, ...proposees] : visibles} {...(proposees.length ? { lienEntree: (e: EntreeCarte) => (estProposee(e) ? adressePlanDuJour(e.jour, suiteJour ?? "") : undefined) } : {})} reseaux={reseaux} {...(rangees ? { rangees } : {})} {...(compteParCase ? { compteParCase } : {})} pastilles={pastilles} formats={formats} libellesEtat={LIBELLES_ENVOI} onOuvrirEntree={ouvrir} onDeplacer={deposer} onAnnulerDeplacement={annulerDepot} />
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
          onChangerDate={(j) => void changerDate(courante.cle, j)}
          onChangerDateHeure={(j, h) => changerDateHeure(courante.cle, j, h)}
          message={retour && retour.cle === courante.cle ? retour.texte : null}
          tonMessage={retour?.ton}
        />
      )}
    </>
  );
}