/**
 * X-19a : dicter une remarque sans que la voix sorte de chez nous. Le son passe par NOTRE stockage (comme les prises),
 * `studio-aligneur` le transcrit en travail éphémère, puis il est effacé. Ni le son ni le texte ne restent : aucun journal
 * ne porte le texte dit.
 */
import "server-only";
import type { Id } from "@/domaine/types";
import { fournisseurFacecam, type FournisseurFacecam } from "@/fournisseurs/facecam";
import { GLOSSAIRE_FACECAM } from "@/moteurs/montage-facecam/glossaire";
import { depots, ErreurStudio, fournisseur, journaliser } from "./_commun";
import { exigerSession } from "./auth";
import { capaciteDisponible } from "./capacites-conteneurs";
import { lireReglageFacecam } from "./reglages-facecam";

export const DICTEE = Object.freeze({ dureeMaxSec: 60, octetsMax: 900_000, attenteMaxMs: 45_000 });
export type ResultatDictee = { etat: "texte"; texte: string; coupe?: boolean } | { etat: "occupe" } | { etat: "incompris" };

const REMARQUE_MAX = 300;
const ADRESSE_SEC = 120;
const PAUSE_SUIVI_MS = 700;

export interface DepsDictee {
  facecam: FournisseurFacecam;
  capacite: () => Promise<boolean>;
  stockage: {
    urlDepot: (cle: string, mime: string) => Promise<string>;
    urlLecture: (cle: string) => Promise<string>;
    supprimer: (cle: string) => Promise<void>;
  } | null;
  deposer: (url: string, octets: Uint8Array, mime: string) => Promise<void>;
  attendre: (ms: number) => Promise<void>;
  horloge: () => number;
}

async function depsParDefaut(): Promise<DepsDictee> {
  const s = await fournisseur("stockage");
  return {
    facecam: fournisseurFacecam({ reel: true }),
    capacite: async () => (await capaciteDisponible("transcrire.dictee")).etat === "disponible",
    stockage:
      s.urlDepotDuree && s.urlLectureDuree && s.supprimer
        ? {
            urlDepot: (cle, mime) => s.urlDepotDuree!(cle, ADRESSE_SEC, mime),
            urlLecture: (cle) => s.urlLectureDuree!(cle, ADRESSE_SEC),
            supprimer: (cle) => s.supprimer!(cle),
          }
        : null,
    deposer: async (url, octets, mime) => {
      const r = await fetch(url, { method: "PUT", body: Buffer.from(octets), headers: { "content-type": mime }, signal: AbortSignal.timeout(30_000) });
      if (!r.ok) throw new Error(`Dépôt refusé (${r.status}).`);
    },
    attendre: (ms) => new Promise((ok) => setTimeout(ok, ms)),
    horloge: () => Date.now(),
  };
}

/** Réglages allumés, vrai aligneur qui sait faire un travail éphémère, stockage capable d'effacer. */
export async function dicteePossible(deps?: DepsDictee): Promise<boolean> {
  if (!(await lireReglageFacecam<boolean>("facecam.retours")) || !(await lireReglageFacecam<boolean>("facecam.ecranUnique"))) return false;
  const d = deps ?? (await depsParDefaut());
  return d.facecam.mode === "reel" && !!d.stockage && (await d.capacite());
}

/** Le type se lit dans les premiers octets, jamais dans le nom ni dans le type annoncé. */
function typeDuSon(o: Uint8Array): { extension: string; mime: string } | null {
  const texte = (a: number, b: number) => String.fromCharCode(...o.subarray(a, b));
  if (o[0] === 0x1a && o[1] === 0x45 && o[2] === 0xdf && o[3] === 0xa3) return { extension: "webm", mime: "audio/webm" };
  if (texte(4, 8) === "ftyp") return { extension: "mp4", mime: "audio/mp4" };
  if (texte(0, 4) === "OggS") return { extension: "ogg", mime: "audio/ogg" };
  return null;
}

const HESITATION = /^(?:euh+|heu+|hum+|hm+|mm+h*)$/;
const nu = (mot: string) => mot.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** « nous nous », « vous vous » sont du français, pas un mot redit. */
const REDOUBLEMENT_PERMIS = new Set(["nous", "vous"]);

/** Une remarque, pas un montage : sans les « euh », les mots redits collés ni les bruits entre crochets. */
export function nettoyerDictee(mots: readonly { mot: string }[]): string {
  const gardes: string[] = [];
  for (const { mot } of mots) {
    const brut = mot.trim();
    const cle = nu(brut);
    if (!brut || /^[[(*].*[\])*]$/.test(brut) || HESITATION.test(cle)) continue;
    if (cle && !REDOUBLEMENT_PERMIS.has(cle) && nu(gardes.at(-1) ?? "") === cle) gardes.pop();
    gardes.push(brut);
  }
  const texte = gardes.reduce((t, m) => (!t || /^['’-]/.test(m) || /['’]$/.test(t) ? t + m : `${t} ${m}`), "");
  return nu(texte) ? texte : "";
}

function couper(texte: string): ResultatDictee {
  if (texte.length <= REMARQUE_MAX) return { etat: "texte", texte };
  const debut = texte.slice(0, REMARQUE_MAX + 1);
  const fin = debut.lastIndexOf(" ");
  return { etat: "texte", texte: debut.slice(0, fin > 0 ? fin : REMARQUE_MAX).trimEnd(), coupe: true };
}

/** Une dictée à la fois : le studio n'a qu'un compte. */
let enCours = false;

async function effacer(stockage: NonNullable<DepsDictee["stockage"]>, cle: string): Promise<void> {
  for (let essai = 0; essai < 3; essai++) {
    try {
      return await stockage.supprimer(cle);
    } catch {
      // Réessai immédiat.
    }
  }
  await journaliser("dictee", `Son de dictée non effacé : ${cle}`).catch(() => undefined);
}

async function attendreTexte(d: DepsDictee, id: string, source: string): Promise<ResultatDictee> {
  const debut = d.horloge();
  let fini = false;
  try {
    let etat = await d.facecam.soumettre("transcrire", { idTravail: id, source, parametres: { ephemere: true, rang: 0, dureeMaxSec: DICTEE.dureeMaxSec, glossaire: GLOSSAIRE_FACECAM } });
    for (;;) {
      if (etat.statut === "termine") {
        fini = true;
        const texte = nettoyerDictee(etat.resultat && "mots" in etat.resultat ? (etat.resultat.mots ?? []) : []);
        return texte ? couper(texte) : { etat: "incompris" };
      }
      if (etat.statut === "echec" && !etat.erreur.injoignable) {
        fini = true;
        return { etat: "incompris" };
      }
      if (d.horloge() - debut >= DICTEE.attenteMaxMs) return { etat: "occupe" };
      await d.attendre(PAUSE_SUIVI_MS);
      etat = await d.facecam.suivre("transcrire", id);
    }
  } finally {
    if (!fini) await d.facecam.annuler?.("transcrire", id).catch(() => undefined);
  }
}

export async function transcrireRemarque(videoId: Id | null, son: Blob, dureeSec: number, deps?: DepsDictee): Promise<ResultatDictee> {
  await exigerSession();
  const d = deps ?? (await depsParDefaut());
  if (!(await dicteePossible(d))) throw new ErreurStudio("DICTEE_ABSENTE", "La dictée n'est pas disponible.");
  if (videoId && !(await depots().videos.obtenir(videoId))) throw new ErreurStudio("VIDEO_INTROUVABLE", "Vidéo introuvable.");
  if (!(dureeSec > 0) || Math.floor(dureeSec) > DICTEE.dureeMaxSec) throw new ErreurStudio("DICTEE_LONGUE", "La dictée dure une minute au plus.");
  if (son.size > DICTEE.octetsMax) throw new ErreurStudio("DICTEE_LOURDE", "L'enregistrement est trop lourd : parlez moins longtemps.");
  const octets = new Uint8Array(await son.arrayBuffer());
  const type = typeDuSon(octets);
  if (!type) throw new ErreurStudio("DICTEE_TYPE", "Ce fichier n'est pas un enregistrement sonore reconnu.");
  if (enCours) return { etat: "occupe" };
  enCours = true;
  const id = `dictee-${crypto.randomUUID()}`;
  const cle = `facecam/dictees/${id}.${type.extension}`;
  const stockage = d.stockage!;
  try {
    await d.deposer(await stockage.urlDepot(cle, type.mime), octets, type.mime);
    return await attendreTexte(d, id, await stockage.urlLecture(cle));
  } finally {
    // Réussite, échec ou arrêt : le son est effacé.
    await effacer(stockage, cle);
    enCours = false;
  }
}
