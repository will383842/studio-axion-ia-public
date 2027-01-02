"use client";

/**
 * « ENVOYER MA VIDÉO DE : <titre> » (plan facecam v4, § C.3, B.13 et B.27 ; lot D). Pensé pour l'iPhone, 390 px.
 * 2 touchers : « Choisir ma vidéo » (photothèque ou Fichiers), puis l'envoi part tout seul. Automatique :
 * - contrôle du fichier AVANT l'envoi (vidéo réduite par iOS → « renvoyez-la depuis l'app Fichiers », trop courte) ;
 * - coup d'œil aux 3 premières secondes (image très sombre), sans bloquer ;
 * - écran maintenu allumé pendant l'envoi (Wake Lock), repris quand on revient sur l'onglet ;
 * - reprise : une coupure met l'envoi en pause (« Envoi en pause à 63 % — Reprendre ») ; il repart où il s'est arrêté,
 *   même après fermeture (envoi multipart existant), et l'accueil le rappelle ;
 * - case facultative « Une demande pour le monteur ? », au clavier ou au micro maison ;
 * - lot E2 (raccord du lot E) : « Depuis mon Google Drive », même chemin de dépôt (copie par morceaux vers R2), puis
 *   la même réception que l'iPhone.
 * Puis le montage part tout seul et l'écran mène à l'attente.
 * Reprise après l'envoi (D-18) : le fichier arrivé est noté sur l'appareil ; une réception coupée ne le renvoie jamais.
 * Refus du serveur (X-10) : ni « pause » ni renvoi. Avis avant l'envoi (C-10, C-13) : réglages éteints par défaut.
 */
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { recevoirVideoFacecamAction } from "@/app/(studio)/envoyer/actions";
import { SelecteurDrive } from "@/components/google-drive/SelecteurDrive";
import { ajouterTexte, DicteeMaison, useEtatChat } from "@/components/facecam/dictee-maison";
import { Bouton } from "@/components/ui/Bouton";
import { Icone } from "@/components/ui/Icone";
import { notifier } from "@/components/ui/Toast";
import { ZoneTexte } from "@/components/ui/ZoneTexte";
import { AVIS_DOLBY_5, AVIS_IMAGE_PLATE, AVIS_LOG } from "@/domaine/avant-de-filmer";
import { avisDesEtiquettes, lireEtiquettes, type AvisPriseImage } from "@/domaine/etiquettes-video";
import { EtatFacecam, LIBELLES_ETAT_FACECAM } from "@/domaine/facecam";
import { analyserDebut, controlerFichier, type ControleFichier, type MetaVideo } from "@/domaine/facecam-parcours";
import { envoyerFichier } from "@/lib/envoi-multipart";
import { cn } from "@/lib/cn";
import type { VueEnvoi } from "@/services/envoi-facecam";

/** X-27b : fichier plus gros que ce que le serveur peut monter maintenant. Un conseil : l'envoi n'est jamais empêché. */
export function conseilPlace(taille: number, placeMontageOctets: number | undefined): string | undefined {
  if (placeMontageOctets === undefined || taille <= placeMontageOctets) return undefined;
  return "Le serveur manque de place en ce moment : votre vidéo sera reçue, mais son montage devra peut-être attendre.";
}

/** Envoi en pause, rappelé sur l'accueil (« Envoi en pause à 63 % — Reprendre »). */
export const CLE_ENVOI_EN_PAUSE = "studio.facecam.envoi-en-pause";
export interface EnvoiEnPause {
  varianteId: string;
  titre: string;
  pourcentage: number;
  le: string;
}

function noterPause(p: EnvoiEnPause | null) {
  try {
    if (p) localStorage.setItem(CLE_ENVOI_EN_PAUSE, JSON.stringify(p));
    else localStorage.removeItem(CLE_ENVOI_EN_PAUSE);
  } catch {
    // Navigation privée : pas de rappel sur l'accueil, l'envoi reprend quand même.
  }
}

/** D-18 : fichier arrivé dont la réception n'a pas abouti. « Reprendre » refait la réception seule. */
const cleRecue = (varianteId: string) => `studio.facecam.recue:${varianteId}`;
const VIE_TRACE_MS = 7 * 86_400_000;
interface Recue {
  fichierId: string;
  dureeSec: number;
  demande: string;
  le: string;
}

function lireTrace(varianteId: string): Recue | null {
  try {
    const t = JSON.parse(localStorage.getItem(cleRecue(varianteId)) ?? "null") as Recue | null;
    if (!t || typeof t.fichierId !== "string") return null;
    if (Date.now() - Date.parse(t.le) <= VIE_TRACE_MS) return t;
    localStorage.removeItem(cleRecue(varianteId));
  } catch {
    // Stockage fermé ou illisible : pas de trace gardée d'une visite à l'autre.
  }
  return null;
}

function noterTrace(varianteId: string, t: Recue | null) {
  try {
    if (t) localStorage.setItem(cleRecue(varianteId), JSON.stringify(t));
    else localStorage.removeItem(cleRecue(varianteId));
  } catch {
    // Navigation privée : la trace reste en mémoire le temps de la page.
  }
}

type Etape =
  | { nom: "choix" }
  | { nom: "refus"; controle: ControleFichier }
  | { nom: "avis"; avis: string }
  | { nom: "envoi" }
  | { nom: "pause"; message: string; arrivee?: true }
  | { nom: "refuse"; message: string; fichierId: string; dureeSec: number }
  | { nom: "montage" };

/** C-10 : le temps accordé à la lecture des étiquettes dans le navigateur ; au-delà, pas d'avis. */
const DELAI_ETIQUETTES_MS = 3000;

async function avisDuFichier(f: File, image: Image | undefined): Promise<AvisPriseImage> {
  const lecture = lireEtiquettes(async (debut, longueur) => new Uint8Array(await f.slice(debut, debut + longueur).arrayBuffer()), f.size);
  let minuterie: ReturnType<typeof setTimeout> | undefined;
  const delai = new Promise<null>((ok) => (minuterie = setTimeout(() => ok(null), DELAI_ETIQUETTES_MS)));
  try {
    return avisDesEtiquettes(await Promise.race([lecture, delai]), image);
  } finally {
    clearTimeout(minuterie);
  }
}

/** Écart type de la luminance et saturation moyenne (0 à 1) d'une image RGBA. */
interface Image {
  contraste: number;
  saturation: number;
}
function mesurerImage(px: Uint8ClampedArray): Image {
  const n = px.length / 4;
  let somme = 0;
  let carres = 0;
  let saturation = 0;
  for (let i = 0; i < px.length; i += 4) {
    const y = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
    somme += y;
    carres += y * y;
    const max = Math.max(px[i], px[i + 1], px[i + 2]);
    saturation += max ? (max - Math.min(px[i], px[i + 1], px[i + 2])) / max : 0;
  }
  return { contraste: Math.sqrt(Math.max(0, carres / n - (somme / n) ** 2)), saturation: saturation / n };
}

/** Écran maintenu allumé tant que `actif` (repris au retour sur l'onglet : iOS le relâche en arrière-plan). */
function useEcranAllume(actif: boolean) {
  useEffect(() => {
    if (!actif || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    let verrou: WakeLockSentinel | null = null;
    let fini = false;
    const prendre = async () => {
      try {
        if (document.visibilityState === "visible" && !fini) verrou = await navigator.wakeLock.request("screen");
      } catch {
        // Refusé (batterie faible) : l'envoi continue, le message « Gardez l'écran allumé » reste affiché.
      }
    };
    void prendre();
    document.addEventListener("visibilitychange", prendre);
    return () => {
      fini = true;
      document.removeEventListener("visibilitychange", prendre);
      void verrou?.release().catch(() => undefined);
    };
  }, [actif]);
}

/** Dimensions, durée et luminance des premières secondes, lues dans le navigateur (rien n'est envoyé pour cela). */
async function lireVideo(fichier: File): Promise<{ meta: MetaVideo; luminanceDebut?: number; image?: Image }> {
  const url = URL.createObjectURL(fichier);
  try {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.src = url;
    await new Promise<void>((ok, ko) => {
      video.onloadedmetadata = () => ok();
      video.onerror = () => ko(new Error("illisible"));
      setTimeout(() => ko(new Error("delai")), 8000);
    });
    const meta: MetaVideo = { largeur: video.videoWidth, hauteur: video.videoHeight, dureeSec: Number.isFinite(video.duration) ? video.duration : 0, taille: fichier.size, mime: fichier.type };
    let luminanceDebut: number | undefined;
    let image: Image | undefined;
    try {
      video.currentTime = Math.min(2, meta.dureeSec / 2);
      await new Promise<void>((ok, ko) => {
        video.onseeked = () => ok();
        setTimeout(() => ko(new Error("delai")), 4000);
      });
      const toile = document.createElement("canvas");
      toile.width = 64;
      toile.height = 36;
      const ctx = toile.getContext("2d", { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(video, 0, 0, 64, 36);
        const px = ctx.getImageData(0, 0, 64, 36).data;
        let somme = 0;
        for (let i = 0; i < px.length; i += 4) somme += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
        luminanceDebut = somme / (px.length / 4);
        image = mesurerImage(px);
      }
    } catch {
      // Image du début illisible ici (codec) : le studio l'analysera à la réception.
    }
    return { meta, luminanceDebut, image };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** `reglages` (D-20a) : les choix faits avant l'envoi, lus au moment de la réception ; `undefined` : aucun. */
export function EnvoiIphone({ vue, prefixeVideo = "/videos/", reglages }: { vue: VueEnvoi; prefixeVideo?: string; reglages?: () => unknown }) {
  const router = useRouter();
  const [etape, setEtape] = useState<Etape>({ nom: "choix" });
  const [pourcentage, setPourcentage] = useState(0);
  const [demande, setDemande] = useState("");
  const [conseils, setConseils] = useState<string[]>([]);
  const [drive, setDrive] = useState(false);
  const fichier = useRef<File | null>(null);
  const duree = useRef(0);
  const entree = useRef<HTMLInputElement>(null);
  const champ = useRef<HTMLTextAreaElement>(null);
  const demandeCourante = useRef("");
  const avisEnAttente = useRef<string | null>(null);
  const pourcentageCourant = useRef(0);
  useEffect(() => {
    demandeCourante.current = demande;
    pourcentageCourant.current = pourcentage;
  }, [demande, pourcentage]);
  // X-19a : le micro maison seulement ; la voix ne part jamais au service du navigateur.
  const { dictee } = useEtatChat();
  useEcranAllume(etape.nom === "envoi");

  /** La trace en mémoire double celle de l'appareil (navigation privée). */
  const recue = useRef<Recue | null>(null);
  const noterRecue = useCallback(
    (t: Recue | null) => {
      recue.current = t;
      noterTrace(vue.varianteId, t);
    },
    [vue.varianteId],
  );

  const enPause = useCallback(
    (e: unknown) => {
      const message = e instanceof Error && e.name !== "AbortError" ? e.message : "La connexion a coupé.";
      noterPause({ varianteId: vue.varianteId, titre: vue.titre, pourcentage: pourcentageCourant.current, le: new Date().toISOString() });
      setEtape({ nom: "pause", message });
    },
    [vue.titre, vue.varianteId],
  );

  /** Le fichier est sur le serveur : seule la réception reste à faire. La trace est écrite AVANT (l'action peut lever). */
  const recevoir = useCallback(
    async (fichierId: string, dureeSec: number, texte: string) => {
      noterRecue({ fichierId, dureeSec, demande: texte, le: new Date().toISOString() });
      noterPause(null);
      setEtape({ nom: "montage" });
      const choisis = reglages?.();
      const r = await recevoirVideoFacecamAction(vue.varianteId, fichierId, dureeSec, texte, ...(choisis === undefined ? [] : [choisis]));
      if (!r.ok) {
        setEtape({ nom: "refuse", message: r.message, fichierId, dureeSec });
        return;
      }
      noterRecue(null);
      if (r.donnees.avis) notifier.info("Avis sur votre prise", r.donnees.avis);
      if (r.donnees.enAttente) notifier.info("Vidéo bien reçue", r.donnees.enAttente);
      router.push(prefixeVideo + r.donnees.videoId);
    },
    [router, prefixeVideo, vue.varianteId, noterRecue, reglages],
  );

  const envoyer = useCallback(async () => {
    const trace = recue.current ?? lireTrace(vue.varianteId);
    const f = fichier.current;
    if (!trace && !f) return;
    try {
      if (trace) {
        await recevoir(trace.fichierId, trace.dureeSec, demandeCourante.current);
        return;
      }
      setEtape({ nom: "envoi" });
      const { fichierId } = await envoyerFichier(f!, { typeEntite: "rush", entiteId: vue.varianteId }, { onProgression: setPourcentage });
      await recevoir(fichierId, duree.current, demandeCourante.current);
    } catch (e) {
      enPause(e);
    }
  }, [recevoir, enPause, vue.varianteId]);

  /** Copie depuis le Drive terminée (fichier déjà sur R2) : même réception que l'envoi depuis l'iPhone. */
  const depuisDrive = useCallback(
    async ({ fichierId, dureeSec }: { fichierId: string; dureeSec: number }) => {
      setPourcentage(100);
      try {
        await recevoir(fichierId, dureeSec, demandeCourante.current);
      } catch (e) {
        enPause(e);
      }
    },
    [recevoir, enPause],
  );

  // Page rechargée après un envoi dont la réception n'a pas abouti : on le dit, sans rien renvoyer.
  useEffect(() => {
    const t = lireTrace(vue.varianteId);
    if (!t) return;
    recue.current = t;
    demandeCourante.current = t.demande;
    /* eslint-disable react-hooks/set-state-in-effect -- lu sur l'appareil, connu seulement après le premier rendu */
    setDemande(t.demande);
    setPourcentage(100);
    setEtape({ nom: "pause", message: "Votre vidéo est déjà arrivée. Touchez Reprendre pour lancer le montage.", arrivee: true });
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [vue.varianteId]);

  // La connexion revient pendant une pause : l'envoi repart seul (le fichier est encore en mémoire).
  useEffect(() => {
    if (etape.nom !== "pause") return;
    const reprendre = () => fichier.current && void envoyer();
    window.addEventListener("online", reprendre);
    return () => window.removeEventListener("online", reprendre);
  }, [etape.nom, envoyer]);

  async function choisi(f: File | undefined) {
    if (!f) return;
    // Un autre fichier choisi : l'ancien, déjà arrivé, ne partira pas à sa place.
    noterRecue(null);
    setPourcentage(0);
    fichier.current = f;
    let controle: ControleFichier = { ok: true, bloquant: false, conseils: [] };
    let notes: string[] = [];
    let image: Image | undefined;
    try {
      const lu = await lireVideo(f);
      const { meta, luminanceDebut } = lu;
      image = lu.image;
      duree.current = meta.dureeSec;
      controle = controlerFichier(meta);
      notes = [...controle.conseils, ...(luminanceDebut !== undefined ? analyserDebut({ visageTrouvePct: 100, luminanceVisage: luminanceDebut }).map((a) => a.message) : [])];
    } catch {
      // Métadonnées illisibles dans le navigateur (rare) : le studio contrôlera le fichier à la réception.
      duree.current = 0;
    }
    // C-10 : réglage éteint = aucune lecture de plus.
    const avis = vue.avisLog ? await avisDuFichier(f, image) : null;
    if (avis === "image-plate") notes.push(AVIS_IMAGE_PLATE);
    avisEnAttente.current = avis === "log" ? AVIS_LOG : avis === "dolby-5" ? AVIS_DOLBY_5 : null;
    const place = conseilPlace(f.size, vue.placeMontageOctets);
    setConseils(place ? [...notes, place] : notes);
    if (controle.bloquant) {
      // C-13 : réglage allumé, le fichier est gardé pour « Continuer quand même ».
      if (!vue.avisPrise) fichier.current = null;
      setEtape({ nom: "refus", controle });
      return;
    }
    lancer();
  }

  /** Un avis C-10 se montre avant l'envoi ; sinon l'envoi part tout seul. */
  function lancer() {
    if (avisEnAttente.current) setEtape({ nom: "avis", avis: avisEnAttente.current });
    else void envoyer();
  }

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-8rem)] max-w-md flex-col">
      <header className="mb-6">
        <p className="text-sm font-semibold text-texte-faible">Envoyer ma vidéo de :</p>
        <h1 className="font-titre text-2xl leading-tight text-texte">{vue.titre}</h1>
        {vue.dejaRecue && <p className="mt-1 text-sm text-texte-faible">Une vidéo est déjà reçue : celle-ci s&apos;ajoutera comme nouvelle prise.</p>}
      </header>

      <input ref={entree} type="file" accept="video/*" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void choisi(e.target.files?.[0])} />

      {etape.nom === "choix" && (
        <div className="flex flex-1 flex-col justify-center">
          <button
            type="button"
            onClick={() => entree.current?.click()}
            className="group relative isolate grid aspect-square w-full place-items-center overflow-hidden rounded-carte border border-trait bg-surface-1 transition-transform active:scale-[0.99]"
          >
            <div aria-hidden className="absolute inset-0 -z-10 lueur-forte opacity-70" />
            <span className="flex flex-col items-center gap-4">
              <span className="grid size-20 place-items-center rounded-full bg-orange text-sur-orange shadow-orange">
                <Icone nom="video" size={34} />
              </span>
              <span className="text-xl font-semibold text-texte">Choisir ma vidéo</span>
              <span className="px-6 text-center text-[15px] text-texte-doux">Dans la photothèque, la dernière vidéo filmée. L&apos;envoi part tout seul.</span>
            </span>
          </button>
          <Bouton taille="lg" variante="secondaire" pleineLargeur icone="telecharger" className="mt-4" onClick={() => setDrive(true)}>
            Depuis mon Google Drive
          </Bouton>
        </div>
      )}

      <SelecteurDrive
        ouverte={drive}
        onOuverteChange={setDrive}
        cible={{ typeEntite: "rush", entiteId: vue.varianteId }}
        onPret={depuisDrive}
        onIphone={() => {
          setDrive(false);
          entree.current?.click();
        }}
      />

      {etape.nom === "refus" && (
        <div className="flex flex-1 flex-col justify-center gap-4">
          <div className="rounded-carte border border-ambre/40 bg-ambre-doux p-4">
            <p className="flex items-start gap-2 text-[17px] font-semibold text-texte">
              <Icone nom="attention" size={20} className="mt-0.5 shrink-0 text-ambre" />
              {etape.controle.message}
            </p>
            {etape.controle.etat === EtatFacecam.FichierReduitIos && (
              <ol className="mt-3 list-decimal space-y-1 pl-6 text-[15px] text-texte-doux">
                <li>Dans Photos, touchez la vidéo, puis Partager.</li>
                <li>Choisissez « Enregistrer dans Fichiers ».</li>
                <li>Revenez ici et choisissez-la dans « Parcourir ».</li>
              </ol>
            )}
          </div>
          <Bouton taille="xl" pleineLargeur icone="video" onClick={() => entree.current?.click()}>
            {etape.controle.etat === EtatFacecam.FichierReduitIos ? LIBELLES_ETAT_FACECAM[EtatFacecam.FichierReduitIos].geste : "Choisir une autre vidéo"}
          </Bouton>
          {vue.avisPrise && (
            <Bouton taille="lg" variante="secondaire" pleineLargeur onClick={lancer}>
              Continuer quand même
            </Bouton>
          )}
        </div>
      )}

      {etape.nom === "avis" && (
        <div className="flex flex-1 flex-col justify-center gap-4">
          <p className="flex items-start gap-2 rounded-carte border border-ambre/40 bg-ambre-doux p-4 text-[17px] font-semibold text-texte" role="status">
            <Icone nom="attention" size={20} className="mt-0.5 shrink-0 text-ambre" />
            {etape.avis}
          </p>
          <Bouton taille="xl" pleineLargeur icone="video" onClick={() => entree.current?.click()}>
            Choisir une autre vidéo
          </Bouton>
          <Bouton taille="lg" variante="secondaire" pleineLargeur onClick={() => void envoyer()}>
            Envoyer quand même
          </Bouton>
        </div>
      )}

      {etape.nom === "refuse" && (
        <div className="flex flex-1 flex-col justify-center gap-4">
          <div className="rounded-carte border border-ambre/40 bg-ambre-doux p-4" role="alert">
            <p className="text-[17px] font-semibold text-texte">Votre vidéo n&apos;a pas été acceptée</p>
            <p className="mt-2 text-[15px] text-texte-doux">{etape.message}</p>
          </div>
          <Bouton taille="xl" pleineLargeur icone="reessayer" onClick={() => void recevoir(etape.fichierId, etape.dureeSec, demandeCourante.current).catch(enPause)}>
            Réessayer
          </Bouton>
          <Bouton
            taille="lg"
            variante="secondaire"
            pleineLargeur
            icone="video"
            onClick={() => {
              noterRecue(null);
              entree.current?.click();
            }}
          >
            Choisir une autre vidéo
          </Bouton>
        </div>
      )}

      {(etape.nom === "envoi" || etape.nom === "pause" || etape.nom === "montage") && (
        <div className="flex flex-1 flex-col gap-5">
          <div className="rounded-carte border border-trait bg-surface-1 p-5" aria-live="polite">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-[17px] font-semibold text-texte">
                {etape.nom === "envoi" ? "Envoi en cours" : etape.nom === "pause" ? `Envoi en pause à ${pourcentage} %` : "Vidéo reçue"}
              </p>
              <p className="font-titre text-2xl tabular-nums text-texte">{pourcentage} %</p>
            </div>
            <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={pourcentage} aria-valuemin={0} aria-valuemax={100} aria-label="Envoi">
              <div className={cn("h-full rounded-full transition-[width] duration-500 ease-studio", etape.nom === "pause" ? "bg-ambre" : "bg-orange")} style={{ width: `${pourcentage}%` }} />
            </div>
            <p className="mt-3 text-[15px] text-texte-doux">
              {etape.nom === "envoi" && LIBELLES_ETAT_FACECAM[EtatFacecam.EnvoiEnCours].libelle}
              {etape.nom === "pause" && (etape.arrivee ? etape.message : `${etape.message} L'envoi reprendra où il s'est arrêté.`)}
              {etape.nom === "montage" && "Le montage démarre…"}
            </p>
            {etape.nom === "pause" && /session/i.test(etape.message) && typeof location !== "undefined" && (
              // Nouvel onglet : le fichier choisi reste en mémoire dans celui-ci.
              <a className="mt-3 inline-flex min-h-11 items-center font-semibold text-orange-vif underline" href={`/connexion?suite=${encodeURIComponent(location.pathname + location.search)}`} target="_blank" rel="noopener">
                Me reconnecter
              </a>
            )}
            {etape.nom === "pause" && (
              <Bouton taille="lg" pleineLargeur icone="reessayer" className="mt-4" onClick={() => (fichier.current || recue.current ? void envoyer() : entree.current?.click())}>
                Reprendre
              </Bouton>
            )}
          </div>

          {conseils.length > 0 && (
            <ul className="space-y-2">
              {conseils.map((c) => (
                <li key={c} className="flex items-start gap-2 rounded-2xl border border-trait bg-surface-1 px-4 py-3 text-[15px] text-texte-doux">
                  <Icone nom="info" size={16} className="mt-0.5 shrink-0 text-orange-vif" />
                  {c}
                </li>
              ))}
            </ul>
          )}

          {etape.nom !== "montage" && (
            <div>
              <div className="flex items-end gap-3">
                <ZoneTexte
                  ref={champ}
                  libelle="Une demande pour le monteur ? (facultatif)"
                  rows={2}
                  value={demande}
                  onChange={(e) => setDemande(e.target.value)}
                  placeholder="Ex. : un générique à la fin"
                  longueurMax={1000}
                  className="flex-1"
                />
              </div>
              {dictee && <DicteeMaison onTexte={(t) => setDemande((d) => ajouterTexte(d, t))} />}
              <p className="mt-1 text-sm text-texte-faible">Elle partira avec la vidéo.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
