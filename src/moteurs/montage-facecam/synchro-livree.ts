/**
 * RACCORDS et SYNCHRO de la vidéo finie (B-17, `coupes.controleRaccords`, éteint).
 *
 * Les défauts de son qui restent (`raccords`, rendus par `/son` quand `coupes.controleRaccords` est allumé) sont notés
 * sur la coupe voisine, qui devient « probable » sans changer de bornes. Rien n'arrête la vidéo.
 */
import { versPrise } from "@/briques/coupes";
import type { Accroche } from "./accroches";
import { apresSoumission, aSoumettre, prochaineSoumission } from "./reprise";
import { empreinte } from "./retouche";

export const SYNCHRO_MAX_MS = 40;
const INSTANTS_DITS = 3;
/** Au-delà, la coupe n'est pas la cause du défaut. */
const COUPE_LOIN_SEC = 0.5;

export interface RaccordEnDefaut {
  /** Temps du montage. */
  instantSec: number;
  defauts: string[];
}

/** Ce qu'une ligne du bilan dira. */
export interface Constat {
  etat: "reussi" | "averti" | "non-fait";
  message: string;
}

const raccordsLisibles = (brut: unknown): RaccordEnDefaut[] | undefined =>
  Array.isArray(brut) ? (brut as RaccordEnDefaut[]).filter((r) => Number.isFinite(r?.instantSec) && Array.isArray(r.defauts)) : undefined;

export const noterRaccords: Accroche = async ({ etat }) => {
  const coupes = etat.coupes;
  const raccords = raccordsLisibles(etat.travaux.son?.resultat?.raccords);
  if (!coupes || !raccords?.length) return "continuer";
  // Appliquée : la coupe dont le milieu n'est dans aucun passage gardé (une coupe rétablie n'a pas de raccord).
  const appliquees = coupes.liste.filter((c) => !coupes.gardes.some((g) => g.debutSec < (c.debutSec + c.finSec) / 2 && (c.debutSec + c.finSec) / 2 < g.finSec));
  const liste = [...coupes.liste];
  for (const r of raccords) {
    const t = versPrise(r.instantSec, coupes.gardes);
    const distance = (c: { debutSec: number; finSec: number }) => Math.max(c.debutSec - t, t - c.finSec, 0);
    const proche = appliquees.reduce<(typeof appliquees)[number] | undefined>((m, c) => (!m || distance(c) < distance(m) ? c : m), undefined);
    if (!proche || distance(proche) > COUPE_LOIN_SEC) continue;
    const k = coupes.liste.indexOf(proche);
    const raisons = new Set([...(liste[k].raisons ?? []), ...r.defauts.map((d) => `raccord-${d}`)]);
    liste[k] = { ...liste[k], niveau: "probable", raisons: [...raisons] };
  }
  etat.coupes = { ...coupes, liste };
  return "continuer";
};

const instantDit = (sec: number) => `${Math.floor(sec / 60)} min ${String(Math.floor(sec % 60)).padStart(2, "0")}`;

/** `null` : contrôle éteint ou aligneur trop ancien, donc aucune ligne. */
export function jugerRaccords(brut: unknown): Constat | null {
  const raccords = raccordsLisibles(brut);
  if (!raccords) return null;
  if (!raccords.length) return { etat: "reussi", message: "Raccords du son : vérifiés." };
  const dits = raccords.slice(0, INSTANTS_DITS).map((r) => instantDit(r.instantSec));
  const instants = dits.length > 1 ? `${dits.slice(0, -1).join(", ")} et ${dits.at(-1)}` : dits[0];
  const n = raccords.length;
  return { etat: "averti", message: `${n} raccord${n > 1 ? "s" : ""} du son à écouter : vers ${instants}.` };
}

/** `ms` > 0 : la voix arrive après l'image. Sans mesure, jamais « tout va bien ». */
export function jugerSynchro(synchro: { ms?: number } | null | undefined): Constat {
  const ms = synchro?.ms;
  if (typeof ms !== "number" || !Number.isFinite(ms)) return { etat: "non-fait", message: "Lèvres et voix : non mesurées." };
  if (Math.abs(ms) <= SYNCHRO_MAX_MS) return { etat: "reussi", message: "Lèvres et voix : justes." };
  return { etat: "averti", message: `La voix arrive ${Math.round(Math.abs(ms))} ms ${ms > 0 ? "après" : "avant"} l'image.` };
}

const ATTENTE_SYNCHRO_MS = 10 * 60_000;

/**
 * Accroche `avantControle`, après la réécoute : la synchro du fichier LIVRÉ est mesurée (9:16). Deux échecs ou 10 min :
 * la vidéo sort, « non mesurée ». Éteint, ou sans habillage (la piste montée est déjà mesurée) : rien.
 */
export const mesurerSynchro: Accroche = async ({ etat, commande, deps, ctx }) => {
  const source = etat.habillage?.sortie?.fichierCle;
  if (!etat.controleRaccords || !source || !etat.plans) return "continuer";
  const maintenant = deps.maintenant?.() ?? Date.now();
  // Relecture, second tour : la sortie a changé, la mesure est refaite.
  if (etat.synchroLivree?.source !== source) {
    delete etat.travaux["synchro-livree"];
    etat.synchroLivree = { source, debut: new Date(maintenant).toISOString() };
  }
  // Import à l'appel : `chaine.ts` importe les accroches, un import statique ferait une boucle.
  const { ESSAIS_MAX, identifiant, priseDe } = await import("./chaine");
  const suivi = etat.travaux["synchro-livree"];
  const attendu = suivi?.statut === "soumis" || aSoumettre(suivi, ESSAIS_MAX - 1);
  const prise = priseDe(commande);
  if (!attendu || !prise || maintenant - Date.parse(etat.synchroLivree.debut) > ATTENTE_SYNCHRO_MS) return "continuer";
  if (suivi?.statut === "soumis") return "attendre";
  const lire = async (cle: string) => (deps.facecam.mode === "simulation" || !deps.urlLecture ? `https://simulation.invalid/${cle}` : deps.urlLecture(cle));
  const s = prochaineSoumission(suivi, (essais) => identifiant(ctx.travailId, "synchro-livree", essais, etat.tour ?? 0) + `-${empreinte(source).slice(0, 8)}`);
  const rendu = await deps.facecam.soumettre("image", {
    idTravail: s.id,
    source: await lire(source),
    depots: {},
    parametres: {
      etape: "synchro-livree",
      prise: await lire(prise.cle),
      plans: etat.plans.map((p) => ({ debutSec: p.debutSec, finSec: p.finSec, priseDebutSec: p.priseDebutSec, priseFinSec: p.priseFinSec })),
      imagesParSec: etat.cadence ?? 25,
    },
  });
  etat.travaux["synchro-livree"] = apresSoumission(s, suivi, rendu, maintenant);
  return "attendre";
};
