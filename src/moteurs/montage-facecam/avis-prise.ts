/**
 * « Votre prise » : ce que la piste du visage et le fichier disent d'une mauvaise prise, avec l'instant exact. Module PUR.
 * Aucun constat n'arrête la vidéo. Les temps sont ceux de la PRISE. Les phrases ne montrent ni seuil ni chiffre brut.
 */
import type { Intervalle } from "@/briques/coupes";
import type { Accroche } from "./accroches";
import { mediane, type EchantillonVisage, type PisteVisage } from "@/briques/realisation/piste";
import { GESTES_ARRET, type ConstatPrise } from "@/domaine/facecam-constats";
import { COTE_LONG_MIN, DEBIT_MIN_BITS, SEUILS_AVIS } from "@/domaine/facecam-parcours";

export interface MesuresPrise {
  piste: PisteVisage | null;
  /** Passages gardés par les coupes : ce qui est coupé n'est jamais jugé. */
  gardes: readonly Intervalle[];
  source?: { largeur: number; hauteur: number };
  tailleOctets?: number;
  dureeSec: number;
  /** Pour le journal seulement : ce n'est pas un défaut de la personne. */
  cadenceVariable?: boolean;
  panne: boolean;
}

/** Mesures facultatives d'un échantillon : absentes d'une piste d'un ancien conteneur. */
type Echantillon = EchantillonVisage & { brulePct?: number; nettete?: number };

/** Les échantillons de chaque passage gardé, passage par passage. */
const parGarde = (piste: PisteVisage, gardes: readonly Intervalle[]): Echantillon[][] =>
  gardes.map((g) => piste.echantillons.filter((e) => e.t >= g.debutSec && e.t < g.finSec));

/** Suites sans visage d'au moins `SEUILS_AVIS.trouSec` dans les passages gardés, arrondies à la seconde. */
export function instantsPerdus(piste: PisteVisage, gardes: readonly Intervalle[]): { debutSec: number; finSec: number }[] {
  // Durée couverte par un échantillon : l'écart habituel de la piste.
  const pas = mediane(piste.echantillons.slice(1, 50).map((e, i) => e.t - piste.echantillons[i].t)) || 0;
  const trous: { debutSec: number; finSec: number }[] = [];
  for (const passage of parGarde(piste, gardes)) {
    let debut: number | null = null;
    let dernier = 0;
    const fermer = () => {
      if (debut !== null && dernier + pas - debut >= SEUILS_AVIS.trouSec - 1e-6) trous.push({ debutSec: Math.round(debut), finSec: Math.round(dernier + pas) });
      debut = null;
    };
    for (const e of passage) {
      if (e.confiance > 0) fermer();
      else {
        debut ??= e.t;
        dernier = e.t;
      }
    }
    fermer();
  }
  return trous;
}

const instant = (s: number) => `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")}`;

function phrasePerdu(trous: { debutSec: number; finSec: number }[]): string {
  if (!trous.length) return "On ne voit pas votre visage pendant une bonne partie de la vidéo.";
  const dits = trous.slice(0, SEUILS_AVIS.trousDits).map((t) => `de ${instant(t.debutSec)} à ${instant(t.finSec)}`);
  const reste = trous.length - dits.length;
  const suite = reste > 0 ? `, et ${reste} autre${reste > 1 ? "s" : ""} fois` : "";
  return `On ne voit pas votre visage ${dits.join(", ")}${suite}.`;
}

const PHRASES = {
  "image-trop-claire": "Votre visage est trop éclairé : des détails sont perdus. Éloignez la lampe la prochaine fois.",
  "image-trop-sombre": "Image très sombre : le studio l'éclaircit. La prochaine fois, approchez la lampe.",
  "image-trop-loin": "Vous êtes loin de la caméra : rapprochez-vous la prochaine fois.",
  "image-fichier-reduit": "Ce fichier a été réduit : l'image sera moins nette. Envoyez l'original depuis l'app Fichiers.",
  "image-non-verifiee": "Votre image n'a pas pu être vérifiée.",
} as const;

function fichierReduit(m: MesuresPrise): boolean {
  const source = m.source ?? (m.piste ? { largeur: m.piste.largeurSource, hauteur: m.piste.hauteurSource } : undefined);
  const coteLong = source ? Math.max(source.largeur, source.hauteur) : 0;
  if (coteLong > 0 && coteLong < COTE_LONG_MIN) return true;
  return !!m.tailleOctets && m.dureeSec > 0 && (m.tailleOctets * 8) / m.dureeSec < DEBIT_MIN_BITS;
}

/** Les constats d'image, dans leur ordre d'écriture ; le geste « autre vidéo » sur le premier seulement. */
export function constatsImage(m: MesuresPrise): ConstatPrise[] {
  const constats: { id: string; message: string }[] = [];
  const dire = (id: keyof typeof PHRASES) => constats.push({ id, message: PHRASES[id] });
  const gardes = m.piste && !m.panne ? parGarde(m.piste, m.gardes).flat() : [];
  const vus = gardes.filter((e) => e.confiance > 0);
  if (m.piste && gardes.length) {
    const trous = instantsPerdus(m.piste, m.gardes);
    if (trous.length || (100 * vus.length) / gardes.length < SEUILS_AVIS.visagePct) constats.push({ id: "image-visage-perdu", message: phrasePerdu(trous) });
    const brules = vus.flatMap((e) => (typeof e.brulePct === "number" ? [e.brulePct] : []));
    if (brules.length && mediane(brules) > SEUILS_AVIS.brulePct) dire("image-trop-claire");
    if (m.piste.luminanceVisage !== undefined && m.piste.luminanceVisage < SEUILS_AVIS.luminanceMin) dire("image-trop-sombre");
    if (vus.length && mediane(vus.map((e) => e.boite[3])) * 100 < SEUILS_AVIS.hauteurVisagePct) dire("image-trop-loin");
  }
  if (fichierReduit(m)) dire("image-fichier-reduit");
  if (!gardes.length) dire("image-non-verifiee");
  return constats.map((c, i) => ({ ...c, source: "image", gestes: i === 0 ? [GESTES_ARRET.autreVideo] : [] }));
}

/* ------------------------------------------------------------------ */
/* Dans la chaîne : accroche                                           */
/* ------------------------------------------------------------------ */

declare module "./chaine" {
  interface EtatChaine {
    constatsPrise?: ConstatPrise[];
    avisPrise?: { fait?: true; attentes?: number };
  }
  interface DependancesChaine {
    /** `null` : réglage `facecam.avisPrise` éteint. */
    avisPrise?: () => Promise<{ tailleOctets?: number } | null>;
  }
}

/** Tours d'essai (au plus) quand la piste du visage ne se lit pas. */
const ATTENTE_PISTE_TOURS = 6;

/** `apresCoupes` : agit une fois, quand l'analyse du visage est réglée ; ne fait jamais attendre la vidéo. */
export const avisPrise: Accroche = async ({ etat, commande, deps }) => {
  const visages = etat.travaux.visages;
  if (!deps.avisPrise || etat.avisPrise?.fait || !etat.coupes || (visages?.statut !== "termine" && visages?.statut !== "echec")) return "continuer";
  try {
    const prise = commande.prises?.find((p) => p.partie === "version") ?? commande.prises?.[0];
    const reglage = await deps.avisPrise();
    if (!reglage) return "continuer";
    const r = visages.resultat as { pisteVisageCle?: string; largeurSource?: number; hauteurSource?: number } | undefined;
    let piste: PisteVisage | null = null;
    if (visages.statut === "termine" && r?.pisteVisageCle) {
      piste = ((await deps.lireJsonGz?.(r.pisteVisageCle).catch(() => null)) as PisteVisage | null | undefined) ?? null;
      const attentes = (etat.avisPrise?.attentes ?? 0) + 1;
      if (!piste && attentes <= ATTENTE_PISTE_TOURS) {
        etat.avisPrise = { attentes };
        return "continuer";
      }
    }
    const constats = constatsImage({
      piste,
      panne: !piste,
      gardes: etat.coupes.gardes,
      dureeSec: prise?.dureeSec ?? etat.coupes.dureeSourceSec,
      ...(r?.largeurSource && r.hauteurSource ? { source: { largeur: r.largeurSource, hauteur: r.hauteurSource } } : {}),
      ...(reglage.tailleOctets ? { tailleOctets: reglage.tailleOctets } : {}),
    });
    // Les constats des autres mesures (couleurs, son) restent.
    etat.constatsPrise = [...(etat.constatsPrise ?? []).filter((c) => !c.id.startsWith("image-")), ...constats];
    etat.avisPrise = { fait: true };
  } catch (e) {
    console.warn("[facecam] avis sur la prise impossible :", e instanceof Error ? e.message : e);
  }
  return "continuer";
};
