/**
 * MESURE DE LA VIDÉO FINIE (D-15b) : fond noir, clignotements, clarté du fond sous le texte. Le calcul est PUR ; seule
 * `mesurerFinie` lance FFmpeg. Aucun import de `remotion` ni de `sharp`.
 *
 * « Clarté » = niveau de gris (0 = noir, 1 = blanc) d'une case d'une grille de 576 cases par image. Les chiffres sont
 * provisoires, tous dans `REGLES_FINIE`.
 */
import { spawn } from "node:child_process";

export const REGLES_FINIE = Object.freeze({
  /** Écart qui compte pour un changement de clarté. */
  ecartClarte: 0.1,
  /** Clignotement : PLUS de ce nombre d'allers et retours en une seconde (WCAG 2.3.1)… */
  allersRetoursMax: 3,
  /** … sur cette part de l'image au moins. */
  partImage: 0.25,
  /** Image noire : cette part des cases sous ce seuil, pendant cette durée au moins. */
  noirPart: 0.98,
  noirClarte: 0.04,
  noirDureeSec: 0.2,
  passagesRendusMax: 5,
  fondsMax: 24,
  delaiMs: 5 * 60_000,
});

const CASES = 18 * 32;

export interface Passage {
  debutSec: number;
  finSec: number;
}
export interface Image {
  t: number;
  clartes: readonly number[];
}
export interface Zone {
  t: number;
  x: number;
  y: number;
  largeur: number;
  hauteur: number;
}

const arrondi = (x: number) => Math.round(x * 100) / 100;

/** Ajoute un passage, réuni au précédent s'ils se touchent. */
function reunir(liste: Passage[], p: Passage): void {
  const dernier = liste.at(-1);
  if (dernier && p.debutSec <= dernier.finSec) dernier.finSec = Math.max(dernier.finSec, p.finSec);
  else liste.push({ ...p });
}

/** Suit les images une à une : on ne garde que la dernière seconde de changements, jamais le film. */
export function suiviImages() {
  /** Par case : dernier extrême, sens (1 monte, -1 descend, 0 inconnu), instants des changements de la dernière seconde. */
  const cases: { extreme: number; sens: -1 | 0 | 1; changements: number[] }[] = [];
  const clignote: Passage[] = [];
  const noirs: Passage[] = [];
  let debutNoir: number | null = null;
  let finNoir = 0;
  let precedent = 0;
  let pas = 0;

  const fermerNoir = () => {
    if (debutNoir !== null && finNoir - debutNoir >= REGLES_FINIE.noirDureeSec - 1e-6) noirs.push({ debutSec: arrondi(debutNoir), finSec: arrondi(finNoir) });
    debutNoir = null;
  };

  return {
    ajouter({ t, clartes }: Image): void {
      if (t > precedent) pas = t - precedent;
      precedent = t;

      let sombres = 0;
      let battent = 0;
      let debut = t;
      let fin = 0;
      for (let i = 0; i < clartes.length; i++) {
        const v = clartes[i]!;
        if (v < REGLES_FINIE.noirClarte) sombres++;
        const c = (cases[i] ??= { extreme: v, sens: 0, changements: [] });
        const ecart = v - c.extreme;
        // Dans le même sens, l'extrême avance ; en sens contraire, un écart suffisant est un changement.
        if ((c.sens === 1 && ecart > 0) || (c.sens === -1 && ecart < 0)) c.extreme = v;
        else if (Math.abs(ecart) >= REGLES_FINIE.ecartClarte - 1e-9) {
          c.sens = ecart > 0 ? 1 : -1;
          c.extreme = v;
          c.changements.push(t);
        }
        while (c.changements.length && c.changements[0]! <= t - 1 + 1e-6) c.changements.shift();
        // Un aller et retour = deux changements : une coupe franche n'en fait qu'un.
        if (Math.floor(c.changements.length / 2) > REGLES_FINIE.allersRetoursMax) {
          battent++;
          debut = Math.min(debut, c.changements[0]!);
          // Le passage finit au dernier changement, pas quand la fenêtre d'une seconde se vide.
          fin = Math.max(fin, c.changements.at(-1)!);
        }
      }
      if (battent >= clartes.length * REGLES_FINIE.partImage) reunir(clignote, { debutSec: arrondi(debut), finSec: arrondi(fin + pas) });

      if (sombres >= clartes.length * REGLES_FINIE.noirPart) {
        debutNoir ??= t;
        // La première image n'a pas encore de pas : la suivante le donne.
        finNoir = t + pas;
      } else fermerNoir();
    },
    /** Nombre de changements gardés (pour vérifier que la mémoire reste bornée). */
    gardes: () => cases.reduce((n, c) => n + c.changements.length, 0),
    fin(): { clignotements: Passage[]; noirs: Passage[] } {
      fermerNoir();
      return { clignotements: clignote, noirs };
    },
  };
}

function suivre(images: readonly Image[]) {
  const s = suiviImages();
  for (const i of images) s.ajouter(i);
  return s.fin();
}

export function clignotements(images: readonly Image[]): Passage[] {
  return suivre(images).clignotements;
}

export function passagesNoirs(images: readonly Image[]): Passage[] {
  return suivre(images).noirs;
}

/** Des NOMBRES à plat, comme toutes les mesures d'un export. */
export function mesuresFinies(x: { clignotements: readonly Passage[]; noirs: readonly Passage[]; fonds: readonly (number | undefined)[] }): Record<string, number> {
  const sortie: Record<string, number> = { clignotements: x.clignotements.length, noirs: x.noirs.length };
  const ecrire = (nom: string, liste: readonly Passage[]) =>
    liste.slice(0, REGLES_FINIE.passagesRendusMax).forEach((p, i) => {
      sortie[`${nom}${i + 1}Debut`] = p.debutSec;
      sortie[`${nom}${i + 1}Fin`] = p.finSec;
    });
  ecrire("clignotement", x.clignotements);
  ecrire("noir", x.noirs);
  // Un fond non lu laisse son numéro vide : les suivants gardent le leur.
  x.fonds.forEach((clarte, i) => {
    if (clarte !== undefined) sortie[`fondTexte${i + 1}`] = arrondi(clarte);
  });
  return sortie;
}

/** Lance FFmpeg et donne sa sortie par morceaux ; rend son journal. Lève sur panne, arrêt ou code d'erreur. */
function lancer(ffmpeg: string, args: string[], signal: AbortSignal, surSortie: (d: Buffer) => void, sansSortie = false): Promise<string> {
  return new Promise((ok, ko) => {
    const p = spawn(ffmpeg, args, { signal, windowsHide: true });
    let journal = "";
    p.stdout.on("data", surSortie);
    p.stderr.on("data", (d: Buffer) => (journal = (journal + d.toString()).slice(-20_000)));
    p.on("error", ko);
    // Lecture seule de l'en-tête (`-i` sans sortie) : FFmpeg sort en erreur, le journal suffit.
    p.on("close", (code) => (code === 0 || sansSortie ? ok(journal) : ko(new Error(`mesure de la vidéo finie : FFmpeg a rendu ${code}`))));
  });
}

/** Clarté en pleine étendue : le noir vaut 0, quelle que soit l'étendue du fichier. */
const GRIS = "out_range=full,format=gray";

export async function mesurerFinie(o: { ffmpeg: string; fichier: string; master: string; zones: readonly Zone[]; signal?: AbortSignal }): Promise<Record<string, number>> {
  const depart = Date.now();
  const delai = AbortSignal.timeout(REGLES_FINIE.delaiMs);
  const signal = o.signal ? AbortSignal.any([o.signal, delai]) : delai;
  signal.throwIfAborted();

  const entete = await lancer(o.ffmpeg, ["-hide_banner", "-nostdin", "-i", o.fichier], signal, () => {}, true);
  const fps = Number(entete.match(/([\d.]+) fps/)?.[1]);
  if (!(fps > 0)) throw new Error("mesure de la vidéo finie : cadence illisible");

  const suivi = suiviImages();
  let reste = Buffer.alloc(0);
  let n = 0;
  await lancer(o.ffmpeg, ["-v", "error", "-nostdin", "-i", o.fichier, "-an", "-vf", `scale=18:32:flags=area:${GRIS}`, "-f", "rawvideo", "pipe:1"], signal, (d) => {
    const octets = reste.length ? Buffer.concat([reste, d]) : d;
    let i = 0;
    for (; i + CASES <= octets.length; i += CASES) suivi.ajouter({ t: n++ / fps, clartes: Array.from(octets.subarray(i, i + CASES), (v) => v / 255) });
    reste = Buffer.from(octets.subarray(i));
  });
  if (!n) throw new Error("mesure de la vidéo finie : aucune image lue");

  // Fonds lus sur le master, AVANT le texte.
  const fonds: (number | undefined)[] = [];
  for (const z of o.zones.slice(0, REGLES_FINIE.fondsMax)) {
    let valeur: number | undefined;
    await lancer(o.ffmpeg, ["-v", "error", "-nostdin", "-ss", Math.max(0, z.t).toFixed(3), "-i", o.master, "-frames:v", "1", "-an", "-vf", `crop=iw*${z.largeur}:ih*${z.hauteur}:iw*${z.x}:ih*${z.y},scale=1:1:flags=area:${GRIS}`, "-f", "rawvideo", "pipe:1"], signal, (d) => (valeur ??= d[0]));
    // Aucune image à cet instant (fin du master) : ce seul fond est omis.
    fonds.push(valeur === undefined ? undefined : valeur / 255);
  }
  return { ...mesuresFinies({ ...suivi.fin(), fonds }), mesureFinieMs: Date.now() - depart };
}
