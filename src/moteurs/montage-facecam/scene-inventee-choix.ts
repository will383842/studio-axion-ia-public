/**
 * LA SCÈNE INVENTÉE (fiche D-16), le juge : ce qui est demandé à Claude et la vérification de sa réponse. PUR : aucun
 * réseau, aucune date, aucun hasard. Personne ne l'appelle encore.
 *
 * Claude ne rend que des NUMÉROS DE MOTS, des noms et des cases : le texte à l'écran et les secondes sont écrits ici.
 */
import { z } from "zod";
import type { DosageMotion } from "@/briques/dosage-motion/types";
import { normaliser } from "@/briques/coupes/texte";
import { versTemps, type BlocAnimation, type MotMonte, type PlaquetteAncree } from "@/domaine/facecam-animation";
import { nombresAffirmes } from "@/domaine/nombres-fr";
import { ICONES_SCENE, MODELE_SCENE, piecesDuGeste, SCENE, schemaScene, type Case, type GesteScene, type PieceScene, type SceneInventee } from "@/domaine/scene-inventee";
import { MODELE_ECRITURE } from "@/fournisseurs/claude/tarifs";
import type { DefinitionRole } from "@/generateur/roles/types";
import { motsInterditsDans } from "../montage-facecam-animee/realisateur/mots";
import { RAISON_MAX } from "./choix-animations";
import { LECTURE_SEC_PAR_MOT } from "./mesures-relecture";

/** Rien à l'écran avant cette seconde. */
const DEBUT_MIN_SEC = 1;
/** Un mot peut paraître ce peu avant d'être dit. */
const AVANCE_SEC = 0.2;
const FAUTES_MAX = 5;
const MESSAGE_MAX = 200;

const entier = z.number().int();
const nom = z.string().min(1).max(12);
const place = z.strictObject({ x: entier, y: entier, l: entier, h: entier });
/** `quand` : le NUMÉRO du mot sur lequel la pièce paraît ou le geste part. */
const commun = { id: nom, case: place, quand: entier, depuis: z.enum(["place", "gauche", "droite", "bas"]), fort: z.boolean().optional() };
const schemaPieceBrute = z.discriminatedUnion("sorte", [
  z.strictObject({ ...commun, sorte: z.enum(["mots", "nombre"]), de: entier, a: entier }),
  z.strictObject({ ...commun, sorte: z.literal("icone"), icone: z.enum(ICONES_SCENE) }),
]);
const schemaGesteBrut = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("deplacer"), quand: entier, piece: nom, vers: z.strictObject({ x: entier, y: entier }) }),
  z.strictObject({ type: z.literal("ranger"), quand: entier, piece: nom, dans: nom }),
  z.strictObject({ type: z.literal("relier"), quand: entier, de: nom, vers: nom }),
  z.strictObject({ type: z.literal("barrer"), quand: entier, piece: nom }),
]);
export const schemaReponseScene = z.strictObject({
  scene: z
    .strictObject({
      mot: entier,
      motFin: entier,
      raison: z.string().min(1).max(RAISON_MAX),
      pieces: z.array(schemaPieceBrute).min(SCENE.pieces[0]).max(SCENE.pieces[1]),
      // Sans geste : jugée S5 (banale), pas illisible.
      gestes: z.array(schemaGesteBrut).max(SCENE.gestes[1]),
    })
    .nullable(),
});
type SceneBrute = NonNullable<z.infer<typeof schemaReponseScene>["scene"]>;

export type FauteScene = { code: "S1" | "S2" | "S3" | "S4" | "S5" | "S6" | "S7" | "S8" | "S9"; message: string };
export interface ContexteScene {
  mots: readonly MotMonte[];
  dureeSec: number;
  niveau: DosageMotion;
  /** Cartes, effets et captures. Les animations n'y sont PAS : elles sont dans `bloc`. */
  occupes: readonly { debutSec: number; finSec: number }[];
  bloc: BlocAnimation;
  /** Identifiants des animations demandées par la personne : jamais remplacées. */
  demandees: readonly string[];
  nomsInterdits: readonly string[];
}
type Verdict = { scene: SceneInventee; plaquette: PlaquetteAncree; remplace?: string } | { rien: true } | { fautes: FauteScene[] };

/** Un mot sans la ponctuation qui l'entoure. */
const nu = (mot: string) => mot.replace(/^[\s«»"'([]+|[\s«»"'.,;:!?…)\]]+$/g, "");

/** Les animations du bloc, avec leurs secondes d'aujourd'hui. */
function animations(x: ContexteScene) {
  return x.bloc.plaquettes.flatMap((p) => {
    const [e] = versTemps({ ...x.bloc, plaquettes: [p] }, x.mots);
    return e ? [{ p, debut: e.debut, fin: e.fin }] : [];
  });
}

const recouvre = (a: Case, b: Case) => a.x < b.x + b.l && b.x < a.x + a.l && a.y < b.y + b.h && b.y < a.y + a.h;
const dansLaGrille = (c: Case) => c.x >= 0 && c.y >= 0 && c.l >= 1 && c.h >= 1 && c.x + c.l <= SCENE.colonnes && c.y + c.h <= SCENE.rangees;

/** Le trait droit entre deux cases, au milieu de leur bord commun ; `null` : le lien serait en biais. */
function trait(a: Case, b: Case): Case | null {
  const milieu = (d: number, f: number) => (d + f) / 2;
  const [hx, hy] = [Math.max(a.x, b.x), Math.max(a.y, b.y)];
  const [bx, by] = [Math.min(a.x + a.l, b.x + b.l), Math.min(a.y + a.h, b.y + b.h)];
  const entre = (d1: number, l1: number, d2: number, l2: number) => [Math.min(d1 + l1, d2 + l2), Math.max(d1, d2)];
  if (by > hy) {
    const [d, f] = entre(a.x, a.l, b.x, b.l);
    return { x: d, y: milieu(hy, by), l: f - d, h: 0 };
  }
  if (bx > hx) {
    const [d, f] = entre(a.y, a.h, b.y, b.h);
    return { x: milieu(hx, bx), y: d, l: 0, h: f - d };
  }
  return null;
}

/** Rejoue la scène moment par moment : cases (S3) et liens (S9). `rangees` : moment où chaque pièce rangée disparaît. */
function rejouer(pieces: readonly PieceScene[], gestes: readonly GesteScene[], moments: number) {
  const s3 = new Set<string>();
  const s9 = new Set<string>();
  const rangees = new Map<string, number>();
  const cases = new Map(pieces.map((p) => [p.id, { ...p.case }]));
  const liens: [string, string][] = [];
  const presente = (id: string, t: number) => pieces.some((p) => p.id === id && p.quand <= t) && !rangees.has(id);
  for (let t = 0; t < moments; t++) {
    for (const g of gestes.filter((g) => g.quand === t)) {
      if (!piecesDuGeste(g).every((id) => presente(id, t))) {
        s3.add("un geste vise une pièce absente à ce moment");
        continue;
      }
      if (g.type === "deplacer") Object.assign(cases.get(g.piece)!, g.vers);
      else if (g.type === "relier") liens.push([g.de, g.vers]);
      else if (g.type === "ranger") {
        if (pieces.find((p) => p.id === g.dans)?.sorte !== "icone") s3.add(`« ranger » va dans une icône, pas dans ${g.dans}`);
        else rangees.set(g.piece, t);
      }
    }
    const la = pieces.filter((p) => presente(p.id, t)).map((p) => ({ id: p.id, c: cases.get(p.id)! }));
    la.forEach((a, i) => {
      if (!dansLaGrille(a.c)) s3.add(`pièce ${a.id} hors de la grille`);
      for (const b of la.slice(i + 1)) if (recouvre(a.c, b.c)) s3.add(`pièces ${a.id} et ${b.id} sur la même case`);
    });
    for (const [de, vers] of liens) {
      if (!presente(de, t) || !presente(vers, t)) continue;
      const ligne = trait(cases.get(de)!, cases.get(vers)!);
      if (!ligne) s9.add(`lien en biais entre ${de} et ${vers}`);
      else if (la.some((p) => p.id !== de && p.id !== vers && recouvre(p.c, ligne))) s9.add(`le lien entre ${de} et ${vers} traverse une pièce`);
    }
  }
  return { s3, s9, rangees };
}

function juger(s: SceneBrute, x: ContexteScene): Verdict {
  const fautes: FauteScene[] = [];
  const faute = (code: FauteScene["code"], message: string) => fautes.push({ code, message: message.slice(0, MESSAGE_MAX) });
  const rendre = (): { fautes: FauteScene[] } => ({ fautes: fautes.sort((a, b) => a.code.localeCompare(b.code)).slice(0, FAUTES_MAX) });
  if (x.niveau !== "dynamique") faute("S1", "une scène ne se pose qu'au niveau « Intense »");

  // Les numéros d'abord : sans eux, ni texte ni seconde.
  const dansLePassage = (i: number) => i >= s.mot && i <= s.motFin;
  if (!x.mots[s.mot] || !x.mots[s.motFin] || s.motFin < s.mot) {
    faute("S2", `mot hors de la liste (les mots vont de 0 à ${x.mots.length - 1})`);
    return rendre();
  }
  const momentsMots = [...new Set([...s.pieces, ...s.gestes].map((p) => p.quand))].sort((a, b) => a - b);
  if (momentsMots.some((i) => !dansLePassage(i))) faute("S2", `un « quand » sort du passage (mots ${s.mot} à ${s.motFin})`);
  for (const p of s.pieces) if (p.sorte !== "icone" && !(dansLePassage(p.de) && dansLePassage(p.a) && p.a >= p.de)) faute("S2", `pièce ${p.id} : mots hors du passage`);
  if (fautes.some((f) => f.code === "S2")) return rendre();
  if (momentsMots.length < SCENE.temps[0] || momentsMots.length > SCENE.temps[1]) faute("S1", `il faut de ${SCENE.temps[0]} à ${SCENE.temps[1]} moments différents`);

  const textes = s.pieces.map((p) =>
    p.sorte === "icone"
      ? ""
      : x.mots
          .slice(p.de, p.a + 1)
          .map((m) => nu(m.mot))
          .filter(Boolean)
          .join(" "),
  );
  const pieces: PieceScene[] = s.pieces.map((p, k) => {
    const base = { id: p.id, case: p.case, quand: momentsMots.indexOf(p.quand), depuis: p.depuis, ...(p.fort ? { fort: true as const } : {}) };
    return p.sorte === "icone" ? { ...base, sorte: p.sorte, icone: p.icone } : { ...base, sorte: p.sorte, texte: textes[k] };
  });
  const gestes: GesteScene[] = s.gestes.map((g) => ({ ...g, quand: momentsMots.indexOf(g.quand) }));
  const noms = new Set(pieces.map((p) => p.id));
  if (noms.size !== pieces.length || pieces.filter((p) => p.fort).length > 1 || gestes.some((g) => piecesDuGeste(g).some((n) => !noms.has(n)) || new Set(piecesDuGeste(g)).size !== piecesDuGeste(g).length)) {
    faute("S1", "noms de pièces en double ou inconnus, ou plus d'une pièce « fort »");
    return rendre();
  }

  const debut = x.mots[s.mot].debutSec;
  const fin = x.mots[s.motFin].finSec;
  const instants = momentsMots.map((i) => x.mots[i].debutSec);
  const { s3, s9, rangees } = rejouer(pieces, gestes, momentsMots.length);

  s.pieces.forEach((p, k) => {
    if (p.sorte === "icone") return;
    const texte = textes[k];
    const nb = texte.split(" ").length;
    if (!texte || p.a - p.de + 1 > SCENE.motsParPiece || texte.length > SCENE.signesParPiece) faute("S2", `pièce ${p.id} : ${SCENE.motsParPiece} mots et ${SCENE.signesParPiece} signes au plus`);
    if (p.sorte === "nombre" && !nombresAffirmes(texte).length) faute("S2", `pièce ${p.id} : « nombre » sans nombre dit`);
    const vu = (rangees.has(p.id) ? instants[rangees.get(p.id)!] : fin) - x.mots[p.quand].debutSec;
    const voulu = Math.max(SCENE.poseMinSec, LECTURE_SEC_PAR_MOT * nb);
    if (vu < voulu - 1e-9) faute("S4", `pièce ${p.id} : il faut ${voulu.toFixed(1)} s pour la lire`);
    if (x.mots[p.quand].debutSec < x.mots[p.a].debutSec - AVANCE_SEC - 1e-9) faute("S8", `pièce ${p.id} : montrée avant que son dernier mot soit dit`);
  });

  for (const m of s3) faute("S3", m);
  if (!gestes.length) faute("S5", "aucun geste : un modèle de la maison suffit");
  if (new Set(pieces.map((p) => p.sorte)).size < 2) faute("S5", "une seule sorte de pièce : un modèle de la maison suffit");

  if (debut < DEBUT_MIN_SEC) faute("S6", `la scène commence avant ${DEBUT_MIN_SEC} s`);
  if (fin > x.dureeSec + 1e-9) faute("S6", "la scène finit après la vidéo");
  if (x.occupes.some((o) => debut < o.finSec && fin > o.debutSec)) faute("S6", "ce passage est déjà pris par une carte, un effet ou une capture");
  const touchees = animations(x).filter((a) => debut < a.fin && fin > a.debut);
  if (touchees.some((a) => x.demandees.includes(a.p.id))) faute("S6", "ce passage porte une animation demandée par la personne");
  else if (touchees.length > 1) faute("S6", "ce passage touche deux animations");

  const montre = [...textes, s.raison].map((t) => ` ${t.split(/\s+/).map(normaliser).join(" ")} `);
  // Chaque mot de plus de deux lettres, et le nom entier quand il n'en a que deux (« Li »).
  const noms7 = x.nomsInterdits.flatMap((n) => {
    const mots = n.trim().split(/\s+/).map(normaliser);
    return mots.filter((m) => m.length > 2 || (mots.length === 1 && m.length === 2));
  });
  if (noms7.some((n) => montre.some((t) => t.includes(` ${n} `)))) faute("S7", "un nom de personne ne s'affiche pas");
  // Les textes sont aussi lus à la suite : une expression interdite peut être coupée en deux pièces.
  const interdits = motsInterditsDans([textes.filter(Boolean).join(" "), s.raison].join(" "));
  if (interdits.length) faute("S7", `mot interdit à l'écran : ${interdits.join(", ")}`);

  const duree = fin - debut;
  if (duree < SCENE.dureeSec[0] - 1e-9 || duree > SCENE.dureeSec[1] + 1e-9) faute("S9", `la scène dure ${duree.toFixed(1)} s : il faut de ${SCENE.dureeSec[0]} à ${SCENE.dureeSec[1]} s`);
  if (gestes.some((g) => fin - instants[g.quand] < SCENE.poseMinSec - 1e-9)) faute("S9", `le dernier geste part à moins de ${SCENE.poseMinSec} s de la sortie`);
  for (const m of s9) faute("S9", m);

  const lue = schemaScene.safeParse({ version: 1, pieces, gestes });
  // Ce qu'aucune règle ci-dessus n'a nommé reste refusé par la forme.
  if (!lue.success && !fautes.length) faute("S1", "scène hors des bornes");
  if (fautes.length || !lue.success) return rendre();

  const prises = new Set(x.bloc.plaquettes.map((p) => p.id));
  let n = 1;
  while (prises.has(`p${n}`)) n++;
  const plaquette: PlaquetteAncree = {
    id: `p${n}`,
    modele: MODELE_SCENE,
    motDebut: s.mot,
    motFin: s.motFin,
    decalageDebutSec: 0,
    decalageFinSec: 0,
    ancres: momentsMots.map((mot, rang) => ({ champ: "instants", rang, ancre: { mot, decalageSec: 0 } })),
    contenu: { instants, scene: lue.data },
    raison: s.raison.trim(),
  };
  return { scene: lue.data, plaquette, ...(touchees[0] ? { remplace: touchees[0].p.id } : {}) };
}

/** La scène et sa plaquette, « rien à inventer », ou les fautes (cinq au plus). Ne lève jamais. */
export function jugerScene(brut: unknown, x: ContexteScene): Verdict {
  const lu = schemaReponseScene.safeParse(brut);
  if (!lu.success) {
    const ou = lu.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "réponse"} : ${i.code}`);
    return { fautes: [{ code: "S1", message: `réponse illisible (${ou.join(" ; ")})`.slice(0, MESSAGE_MAX) }] };
  }
  return lu.data.scene ? juger(lu.data.scene, x) : { rien: true };
}

const numeroter = (phrase: string) => phrase.split(" ").map((m, i) => `${i}:${m}`).join(" ");

const EXEMPLES: { phrase: string; reponse: z.infer<typeof schemaReponseScene> }[] = [
  {
    phrase: "Chaque matin les devis les factures et les relances rejoignent un seul dossier bien rangé pour vous",
    reponse: {
      scene: {
        mot: 2,
        motFin: 13,
        raison: "Trois papiers se rangent dans un seul dossier.",
        pieces: [
          { id: "a", sorte: "mots", de: 3, a: 3, case: { x: 0, y: 0, l: 2, h: 1 }, quand: 3, depuis: "gauche" },
          { id: "b", sorte: "mots", de: 5, a: 5, case: { x: 2, y: 0, l: 2, h: 1 }, quand: 5, depuis: "place" },
          { id: "c", sorte: "mots", de: 8, a: 8, case: { x: 4, y: 0, l: 2, h: 1 }, quand: 8, depuis: "droite" },
          { id: "d", sorte: "icone", icone: "doc", case: { x: 2, y: 2, l: 2, h: 2 }, quand: 3, depuis: "bas" },
        ],
        gestes: [
          { type: "ranger", quand: 11, piece: "a", dans: "d" },
          { type: "ranger", quand: 11, piece: "b", dans: "d" },
          { type: "ranger", quand: 11, piece: "c", dans: "d" },
        ],
      },
    },
  },
  {
    phrase: "Avant on disait plus tard et maintenant on dit tout de suite à chaque demande reçue",
    reponse: {
      scene: {
        mot: 2,
        motFin: 13,
        raison: "« plus tard » est barré, « tout de suite » prend sa place.",
        pieces: [
          { id: "a", sorte: "mots", de: 3, a: 4, case: { x: 1, y: 0, l: 4, h: 1 }, quand: 4, depuis: "place" },
          { id: "b", sorte: "mots", de: 9, a: 11, case: { x: 1, y: 2, l: 4, h: 1 }, quand: 11, depuis: "bas", fort: true },
          { id: "c", sorte: "icone", icone: "horloge", case: { x: 0, y: 1, l: 1, h: 1 }, quand: 4, depuis: "gauche" },
        ],
        gestes: [{ type: "barrer", quand: 6, piece: "a" }],
      },
    },
  },
  { phrase: "Bonjour à tous et merci d'être là pour cette nouvelle vidéo", reponse: { scene: null } },
];

/** La MÊME d'une vidéo à l'autre : rien de la vidéo n'y entre. */
export function consigneScene(): string {
  return [
    "Tu proposes AU PLUS une petite scène dessinée pour une vidéo où une personne parle face à la caméra : une idée DITE que des modèles tout faits (chiffre, liste, comparaison, outil, preuve) ne montrent pas bien.",
    'Le plus souvent la bonne réponse est {"scene":null}. Ne remplis jamais pour remplir.',
    "Tu ne rends ni code ni texte : des NUMÉROS DE MOTS, des icônes et des cases. Les textes affichés sont recopiés des mots dits.",
    "",
    `Grille : ${SCENE.colonnes} colonnes (x de 0 à ${SCENE.colonnes - 1}) sur ${SCENE.rangees} rangées (y de 0 à ${SCENE.rangees - 1}). Une case : {"x","y","l","h"}. Deux pièces ne se recouvrent jamais, même après un geste.`,
    `Pièces (${SCENE.pieces[0]} à ${SCENE.pieces[1]}, au moins deux sortes différentes) : {"id","sorte","case","quand","depuis"}, "depuis" parmi place, gauche, droite, bas.`,
    `- "mots" ou "nombre" : ajoute "de" et "a", premier et dernier mot affiché (${SCENE.motsParPiece} mots et ${SCENE.signesParPiece} signes au plus). "nombre" seulement pour un nombre dit. "fort": true sur une pièce au plus.`,
    `- "icone" : ajoute "icone" parmi ${ICONES_SCENE.join(", ")}.`,
    `Gestes (${SCENE.gestes[0]} à ${SCENE.gestes[1]}) : {"type":"deplacer","quand","piece","vers":{"x","y"}} ; {"type":"ranger","quand","piece","dans"} (dans une icône) ; {"type":"relier","quand","de","vers"} (trait droit, jamais en biais ni à travers une pièce) ; {"type":"barrer","quand","piece"}.`,
    `« quand » est le numéro du mot sur lequel la pièce paraît ou le geste part : de ${SCENE.temps[0]} à ${SCENE.temps[1]} numéros différents, tous entre « mot » et « motFin ». Un texte ne paraît pas avant que son mot « a » soit dit.`,
    `Durée : la scène va du mot « mot » au mot « motFin », de ${SCENE.dureeSec[0]} à ${SCENE.dureeSec[1]} s, après la première seconde. Un texte reste au moins ${SCENE.poseMinSec} s ; le dernier geste part au moins ${SCENE.poseMinSec} s avant la fin.`,
    `« raison » : une phrase courte en français simple, ${RAISON_MAX} caractères au plus.`,
    "Évite les passages déjà pris. Ne touche pas à une animation demandée ; une autre peut être remplacée, jamais deux.",
    "Interdits : zoom progressif, orbite, calques qui éclatent, étapes numérotées, nom de personne.",
    'Réponds par le JSON seul : {"scene":{"mot","motFin","raison","pieces","gestes"}} ou {"scene":null}.',
    "",
    "Exemples :",
    ...EXEMPLES.map((e) => `Mots : ${numeroter(e.phrase)}\nRéponse : ${JSON.stringify(e.reponse)}`),
  ].join("\n");
}

/** Des numéros, des mots et des passages pris : ni image, ni son, ni nom de vidéo. */
export function messageScene(x: ContexteScene, fautes?: readonly FauteScene[]): string {
  const numeros = (debut: number, fin: number) => {
    const dedans = x.mots.flatMap((m, i) => (m.debutSec < fin && m.finSec > debut ? [i] : []));
    return dedans.length ? `${dedans[0]} à ${dedans.at(-1)}` : "";
  };
  const pris = x.occupes.map((o) => numeros(o.debutSec, o.finSec)).filter(Boolean);
  const choisies = animations(x).map((a) => `- ${a.p.modele}, mots ${numeros(a.debut, a.fin)}${x.demandees.includes(a.p.id) ? " (demandée : ne pas toucher)" : ""}`);
  const debit = x.dureeSec > 0 ? (x.mots.length / x.dureeSec).toFixed(1) : "0";
  return [
    `Débit : environ ${debit} mots par seconde.`,
    ...(pris.length ? [`Passages déjà pris (numéros de mots) : ${pris.join(", ")}.`] : []),
    ...(choisies.length ? ["Animations déjà choisies :", ...choisies] : []),
    "Mots :",
    x.mots.map((m, i) => `${i}:${m.mot}`).join(" "),
    ...(fautes?.length ? ["Ta réponse précédente a ces fautes :", ...fautes.map((f) => `- ${f.code} ${f.message}`), "Rends la réponse corrigée, en JSON seul."] : []),
  ].join("\n");
}

export function roleScene(): DefinitionRole {
  return {
    id: "scene-inventee-facecam",
    version: 1,
    consigne: consigneScene(),
    schema: schemaReponseScene,
    modele: MODELE_ECRITURE,
    effort: "low",
    maxTokens: 6000,
    delaiTotalMs: 300_000,
    sansPhrasesFixes: true,
    // Sans Claude relié : aucune scène.
    simuler: () => ({ scene: null }),
  };
}
