import { z } from "zod";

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
