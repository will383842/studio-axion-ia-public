import { z } from "zod";
import type { StyleVerrouille } from "../facecam-style";

export const schemaCoupes = z.strictObject({
  aligneur: z.enum(["actuel", "libre", "sans"]),
  /** Liste fermée : « small » seul aujourd'hui. */
  miseEnTexte: z.enum(["small"]),
  fauxPositifs: z.boolean(),
  coupeAuCreux: z.boolean(),
  rythmeCoupes: z.enum(["actuel", "serre", "naturel", "pose"]),
  reprisesAvecTexte: z.boolean(),
  niveauxDeConfiance: z.boolean(),
  reprisesClaude: z.boolean(),
  reecoute: z.boolean(),
  controleRaccords: z.boolean(),
});

export const COUPES_NEUTRES: z.infer<typeof schemaCoupes> = {
  aligneur: "actuel",
  // `MODELE_WHISPER` (`studio-aligneur/aligneur/transcrire.py`).
  miseEnTexte: "small",
  rythmeCoupes: "actuel",
  // Fonctions à venir : éteintes.
  fauxPositifs: false,
  coupeAuCreux: false,
  reprisesAvecTexte: false,
  niveauxDeConfiance: false,
  reprisesClaude: false,
  reecoute: false,
  controleRaccords: false,
};

/** Lecture tolérante d'une partie du style : champ absent ou inconnu → valeur neutre. Ne lève jamais, rend une copie. */
export function lirePartie<P extends object>(champs: Record<keyof P, z.ZodType>, neutre: P, brut: unknown): P {
  const lu = (brut ?? {}) as Partial<Record<keyof P, unknown>>;
  return Object.fromEntries((Object.keys(champs) as (keyof P)[]).map((cle) => {
    const r = champs[cle].safeParse(lu[cle]);
    return [cle, r.success ? r.data : neutre[cle]];
  })) as P;
}

export function lire(partie: unknown): StyleVerrouille["coupes"] {
  return lirePartie<StyleVerrouille["coupes"]>(schemaCoupes.shape, COUPES_NEUTRES, partie);
}

/**
 * Forme commune des empreintes de partie : JSON à clés triées (à toute profondeur), champs absents omis ; partie absente
 * ou vide : rien. Aucune valeur par défaut posée.
 */
export function jsonStable(partie: object | undefined): string | undefined {
  const texte = JSON.stringify(partie, (_cle, v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
  return texte === "{}" ? undefined : texte;
}

export function empreinte(partie: StyleVerrouille["coupes"] | undefined): string | undefined {
  return jsonStable(partie);
}
