/**
 * LA SCÈNE INVENTÉE (fiche D-16), la forme : des mots, des icônes et des cases sur une grille, que NOTRE dessin lit.
 * Aucun code n'est reçu ni exécuté. PUR : n'importe ni `plan.ts` ni `facecam-animation.ts`. Personne ne l'appelle encore.
 */
import { z } from "zod";

export const MODELE_SCENE = "scene-inventee";
export const SCENE = Object.freeze({
  colonnes: 6,
  rangees: 4,
  pieces: [2, 6] as const,
  temps: [2, 6] as const,
  gestes: [1, 3] as const,
  motsParPiece: 3,
  signesParPiece: 24,
  dureeSec: [3, 7] as const,
  poseMinSec: 1.2,
});
export const ICONES_SCENE = ["coche", "personne", "horloge", "mail", "fleche", "envoi", "filtre", "stylo", "avion", "calendrier", "coeur", "etoile", "bulle", "eclair", "doc", "appel"] as const;
export type IconeScene = (typeof ICONES_SCENE)[number];

/** Entiers, grille 6 × 4. */
export interface Case {
  x: number;
  y: number;
  l: number;
  h: number;
}
export type PieceScene = { id: string; case: Case; quand: number; depuis: "place" | "gauche" | "droite" | "bas"; fort?: true } & ({ sorte: "mots" | "nombre"; texte: string } | { sorte: "icone"; icone: IconeScene });
export type GesteScene = { quand: number } & (
  | { type: "deplacer"; piece: string; vers: { x: number; y: number } }
  | { type: "ranger"; piece: string; dans: string }
  | { type: "relier"; de: string; vers: string }
  | { type: "barrer"; piece: string }
);
/** `quand` : rang dans les `instants` de la plaquette. */
export interface SceneInventee {
  version: 1;
  pieces: PieceScene[];
  gestes: GesteScene[];
}
export interface AccordScene {
  le: string;
  empreinte: string;
}

const colonne = z.number().int().min(0).max(SCENE.colonnes - 1);
const rangee = z.number().int().min(0).max(SCENE.rangees - 1);
const quand = z.number().int().min(0).max(SCENE.temps[1] - 1);
const nom = z.string().min(1).max(12);

const schemaCase = z
  .strictObject({ x: colonne, y: rangee, l: z.number().int().min(1).max(SCENE.colonnes), h: z.number().int().min(1).max(SCENE.rangees) })
  .refine((c) => c.x + c.l <= SCENE.colonnes && c.y + c.h <= SCENE.rangees);

const commun = { id: nom, case: schemaCase, quand, depuis: z.enum(["place", "gauche", "droite", "bas"]), fort: z.literal(true).optional() };
const texte = z
  .string()
  .min(1)
  .max(SCENE.signesParPiece)
  .refine((t) => t.trim().split(/\s+/).length <= SCENE.motsParPiece);
const schemaPiece = z.discriminatedUnion("sorte", [
  z.strictObject({ ...commun, sorte: z.enum(["mots", "nombre"]), texte }),
  z.strictObject({ ...commun, sorte: z.literal("icone"), icone: z.enum(ICONES_SCENE) }),
]);
const schemaGeste = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("deplacer"), quand, piece: nom, vers: z.strictObject({ x: colonne, y: rangee }) }),
  z.strictObject({ type: z.literal("ranger"), quand, piece: nom, dans: nom }),
  z.strictObject({ type: z.literal("relier"), quand, de: nom, vers: nom }),
  z.strictObject({ type: z.literal("barrer"), quand, piece: nom }),
]);

/** Les noms de pièces cités par un geste. */
export const piecesDuGeste = (g: GesteScene): string[] => (g.type === "relier" ? [g.de, g.vers] : g.type === "ranger" ? [g.piece, g.dans] : [g.piece]);

export const schemaScene: z.ZodType<SceneInventee> = z
  .strictObject({
    version: z.literal(1),
    pieces: z.array(schemaPiece).min(SCENE.pieces[0]).max(SCENE.pieces[1]),
    gestes: z.array(schemaGeste).min(SCENE.gestes[0]).max(SCENE.gestes[1]),
  })
  .refine((s) => {
    const noms = new Set(s.pieces.map((p) => p.id));
    return noms.size === s.pieces.length && s.pieces.filter((p) => p.fort).length <= 1 && s.gestes.every((g) => piecesDuGeste(g).every((n) => noms.has(n)) && new Set(piecesDuGeste(g)).size === piecesDuGeste(g).length);
  });

export const schemaAccordScene: z.ZodType<AccordScene> = z.strictObject({ le: z.string().min(1).max(40), empreinte: z.string().min(1).max(4000) });

const trie = (x: unknown): unknown =>
  Array.isArray(x) ? x.map(trie) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => [k, trie(v)])) : x;

/** JSON aux clés triées : la même scène donne toujours le même texte. */
export function empreinteScene(s: SceneInventee): string {
  return JSON.stringify(trie(s));
}

/** LA PORTE DU « OUI » : la scène, si elle est valide et que l'accord est celui de CETTE scène ; sinon `null`. Ne lève jamais. */
export function sceneAcceptee(contenu: { scene?: unknown; accord?: unknown }): SceneInventee | null {
  const scene = schemaScene.safeParse(contenu?.scene);
  const accord = schemaAccordScene.safeParse(contenu?.accord);
  return scene.success && accord.success && accord.data.empreinte === empreinteScene(scene.data) ? scene.data : null;
}
