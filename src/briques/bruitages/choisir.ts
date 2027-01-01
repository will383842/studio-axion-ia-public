/**
 * Choix des bruitages des animations face caméra (D-11). PUR : aucune date, aucun hasard.
 * Les sons sont posés au mixage, qui mesure la voix et chaque son : jamais par les animations elles-mêmes.
 * Rien n'est branché ici : la chaîne appellera `choisirBruitages` quand les animations seront là.
 */
import type { DosageMotion } from "@/briques/dosage-motion/types";
import type { BruitagePlace } from "@/briques/intensite/types";
import type { DeclencheurBruitage } from "@/domaine/types";
import type { Intervalle } from "@/moteurs/montage-facecam/monteur/temps";
import { ficheV4 } from "@/moteurs/montage-facecam-animee/realisateur/catalogue-v4";
import { PALETTE, sonValide, type SonPalette } from "./palette";

/** Au réglage 0. */
export const SOUS_VOIX_DB = 18;
export const ECART_MIN_SEC = 3;
const MARGE_CHIFFRE_SEC = 0.15;

/** -6 à +6 ; hors bornes ou illisible : 0, soit 18 dB sous la voix. */
export function gainBruitage(volume: number): number {
  const v = Number.isFinite(volume) && volume >= -6 && volume <= 6 ? volume : 0;
  return -(SOUS_VOIX_DB - v);
}

type Role = SonPalette["role"];

const DECLENCHEURS: Record<Role, DeclencheurBruitage> = {
  clic: "chiffre", coche: "chiffre", frappe: "chiffre", souffle: "illustration-forte", goutte: "impact", grave: "impact", feutre: "document", ding: "telephone",
};

/** Rôle et priorité (le plus petit d'abord) d'un modèle du catalogue ; null : modèle inconnu, aucun son. */
function roleDuModele(modele: string): { role: Role; rang: number } | null {
  const f = ficheV4(modele);
  if (!f || !("famille" in f)) return null;
  const plein = f.slot === "plein-cadre";
  const rang = f.famille === "chiffre" ? 0 : f.famille === "liste" ? 1 : ["carte", "preuve", "fenetre"].includes(f.famille) ? 2 : f.famille === "coup-de-poing" ? 4 : 3;
  const role: Role = plein ? "grave" : (["frappe", "coche", "souffle", "clic", "grave"] as const)[rang]!;
  return { role, rang };
}

export function choisirBruitages(x: {
  plaquettes: readonly { id: string; modele: string; debutSec: number; poseSec: number }[];
  chiffresDits: readonly Intervalle[];
  niveau: DosageMotion;
  /** Maximum de bruitages par minute du niveau (budgets d'animation, D-05) : donné par l'appelant, jamais recopié ici. */
  parMinute: number;
  dureeSec: number;
  volume: number;
  palette?: readonly SonPalette[];
}): { places: BruitagePlace[]; retires: number } {
  // « Posé » et « Aucune » restent muets, même allumés.
  if (x.niveau === "aucun" || x.niveau === "sobre" || !(x.parMinute > 0) || !(x.dureeSec > 0)) return { places: [], retires: 0 };
  const sons = (x.palette ?? PALETTE).filter((s) => s.cle && sonValide(s));
  const max = Math.max(x.dureeSec >= 10 ? 1 : 0, Math.round((x.parMinute * x.dureeSec) / 60));

  const candidats = x.plaquettes
    .flatMap((p) => {
      const r = roleDuModele(p.modele);
      const duRole = r ? sons.filter((s) => s.role === r.role) : [];
      if (!r || !duRole.length || !Number.isFinite(p.poseSec) || p.poseSec < 0) return [];
      // La plus longue variante décide : le choix du fichier vient après.
      const dureeSec = Math.max(...duRole.map((s) => s.dureeSec));
      return p.poseSec + dureeSec < x.dureeSec ? [{ ...p, ...r, duRole, dureeSec }] : [];
    })
    .sort((a, b) => a.rang - b.rang || a.poseSec - b.poseSec);

  const places: BruitagePlace[] = [];
  let retires = 0;
  for (const c of candidats) {
    const couvreUnChiffre = x.chiffresDits.some((i) => c.poseSec < i.finSec + MARGE_CHIFFRE_SEC && c.poseSec + c.dureeSec > i.debutSec - MARGE_CHIFFRE_SEC);
    // `places` reste dans l'ordre du temps : jamais deux fois de suite le même fichier, avant comme après.
    const apres = places.findIndex((p) => p.debutSec > c.poseSec);
    const rang = apres < 0 ? places.length : apres;
    const s = c.duRole.find((v) => v.id !== places[rang - 1]?.elementId && v.id !== places[rang]?.elementId);
    if (!s || couvreUnChiffre || places.length >= max || places.some((p) => Math.abs(p.debutSec - c.poseSec) < ECART_MIN_SEC)) retires++;
    else places.splice(rang, 0, { elementId: s.id, declencheur: DECLENCHEURS[s.role], debutSec: c.poseSec, dureeSec: s.dureeSec, gainDb: gainBruitage(x.volume), planId: c.id });
  }
  return { places, retires };
}
