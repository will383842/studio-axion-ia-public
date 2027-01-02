/**
 * D-15 : la vidéo finie est relue avant la personne, deux fois au plus. PUR.
 * Claude recopie ce qu'il voit et propose une correction par élément ; LE CODE juge (regardeur commun et mesures).
 * Une correction n'est suivie que si le code a trouvé un défaut sur le même élément. Jamais de troisième passe : ce qui
 * reste fautif à la seconde est retiré.
 */
import type { ControleFormat } from "@/briques/formats-facecam/controle";
import { jugerRegard, normaliser, type InstantRegard, type LectureRegard } from "@/briques/regardeur";
import { PLAFOND_IMAGES_MASQUEES } from "@/briques/regardeur/porte-visage";
import { lireEntreesFacecam } from "@/domaine/facecam";
import { animationFaite } from "./animation";
import { lireRetouches } from "./animation-retouches";
import type { EtatChaine } from "./chaine";
import { placeDe } from "./disposition-carte";
import { mesurer } from "./mesures-relecture";
import { appliquerOperations, lireReglagesMonteur, type EtatMonteur, type PassageMonteur } from "./monteur/appliquer";
import type { OperationFacecam } from "./monteur/operations";

export interface ElementRelu {
  id: string;
  sorte: "carte" | "effet" | "animation";
  debutSec: number;
  finSec: number;
  textes: string[];
  pleinEcran: boolean;
  /** Une capture de la personne : son texte est inconnu, ses phrases ne sont pas contrôlées. */
  capture?: true;
}

/** Les animations ont leurs propres identifiants : « p1 » pourrait aussi être celui d'un passage. */
const PREFIXE_ANIMATION = "anim:";

export interface DefautRelu {
  elementId: string | null;
  defaut: string;
  detail: string;
}

export interface BilanRelecture {
  passes: number;
  /** Images réellement relues, toutes passes confondues. */
  relues: number;
  corriges: number;
  retires: number;
  /** Aucune image relue : pourquoi (« non-revue » : la seconde passe n'a rien relu). */
  raison?: "sans-image" | "sans-reponse" | "non-revue";
  /** Éléments demandés par la personne et retirés : jamais en silence. */
  demandeesRetirees?: number;
}

/** La marque figée au lancement (`entrees.facecamRelecture`). */
export function deuxPassesDemandees(entrees: unknown): boolean {
  return (entrees as { facecamRelecture?: { passes?: unknown } } | undefined)?.facecamRelecture?.passes === 2;
}

/** D-24c : « relis la vidéo » (`entrees.facecamRelecture.demandee`), pour la version qui la porte seulement. */
export function relectureDemandee(entrees: unknown): boolean {
  return (entrees as { facecamRelecture?: { demandee?: unknown } } | undefined)?.facecamRelecture?.demandee === true;
}

export function avecRelectureDemandee(entrees: Record<string, unknown>): Record<string, unknown> {
  return { ...entrees, facecamRelecture: { passes: 2, demandee: true } };
}

/** Toute autre demande ôte la marque (sinon chaque retouche relirait de nouveau) ; rien à ôter : le MÊME objet. */
export function sansRelectureDemandee(entrees: Record<string, unknown>): Record<string, unknown> {
  if (!relectureDemandee(entrees)) return entrees;
  const { demandee: _demandee, ...reste } = entrees.facecamRelecture as Record<string, unknown>;
  void _demandee;
  return { ...entrees, facecamRelecture: reste };
}

const horloge = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** `n` éléments répartis sur toute la liste (jamais les `n` premiers). */
const repartis = <T>(liste: readonly T[], n: number): T[] => (liste.length <= n ? [...liste] : Array.from({ length: Math.max(0, n) }, (_, i) => liste[Math.floor(((i + 0.5) * liste.length) / n)]!));

/** 12 instants au plus : début, fin, un par élément (pleins écrans d'abord), le reste aux raccords. */
export function instantsRelus(x: { elements: readonly ElementRelu[]; raccordsSec: readonly number[]; dureeSec: number; seulement?: readonly string[] }): InstantRegard[] {
  const d = Math.max(0.2, x.dureeSec);
  const dans = (t: number) => +Math.min(Math.max(0, t), d - 0.04).toFixed(3);
  const instant = (t: number, sorte: InstantRegard["sorte"], e?: ElementRelu): Omit<InstantRegard, "nom"> => ({
    instantSec: dans(t),
    partieId: e?.id ?? null,
    sorte,
    legende: `${sorte === "debut" ? "Début" : sorte === "fin" ? "Fin" : e ? "Élément" : "Raccord"} à ${horloge(dans(t))}`,
    texteAttendu: e?.sorte === "carte" && e.textes.length > 0,
    motsDits: [],
  });
  const tries = [...x.elements].sort((a, b) => a.debutSec - b.debutSec);
  const au = (e: ElementRelu, part: number) => instant(e.debutSec + (e.finSec - e.debutSec) * part, "partie", e);
  let choisis: Omit<InstantRegard, "nom">[];
  if (x.seulement) {
    choisis = tries.filter((e) => x.seulement!.includes(e.id)).flatMap((e) => [au(e, 1 / 3), au(e, 2 / 3)]).slice(0, PLAFOND_IMAGES_MASQUEES);
  } else {
    const places = PLAFOND_IMAGES_MASQUEES - 2;
    const pleins = repartis(tries.filter((e) => e.pleinEcran), places);
    const autres = repartis(tries.filter((e) => !e.pleinEcran), places - pleins.length);
    const raccords = repartis(x.raccordsSec.filter((t) => t > 0.1 && t < d - 0.1), places - pleins.length - autres.length);
    choisis = [instant(0.5, "debut"), ...[...pleins, ...autres].map((e) => au(e, 0.5)), ...raccords.map((t) => instant(t + 0.08, "partie")), instant(d - 0.04, "fin")];
  }
  return choisis.sort((a, b) => a.instantSec - b.instantSec).map((i, n) => ({ nom: `i${String(n + 1).padStart(2, "0")}`, ...i }));
}

/** Les textes lus à un instant où aucun élément n'est à l'écran : ils sont dans le décor. */
function textesHors(x: { instants: readonly InstantRegard[]; lecture: LectureRegard | null; elements?: readonly ElementRelu[] }, elementId: string): string[] {
  const aLEcran = (t: number) => (x.elements ?? []).some((y) => t >= y.debutSec - 1e-3 && t <= y.finSec + 1e-3);
  const hors = new Set(x.instants.filter((i) => i.partieId !== elementId && !(x.elements ? aLEcran(i.instantSec) : i.partieId !== null)).map((i) => i.nom));
  return (x.lecture?.images ?? []).filter((i) => hors.has(i.nom)).flatMap((i) => i.textes.map((t) => normaliser(t.texte)));
}

export function juger(x: {
  instants: readonly InstantRegard[];
  lecture: LectureRegard | null;
  mesures: ReturnType<typeof mesurer>;
  textesPermis: readonly string[];
  elements?: readonly ElementRelu[];
  /** Textes déjà reconnus comme du décor à la passe d'avant. */
  decor?: readonly string[];
}): { defauts: DefautRelu[]; fautifs: string[]; relues: number; decor: string[] } {
  const verdict = x.lecture ? jugerRegard({ instants: [...x.instants], lecture: x.lecture, textesPermis: [...x.textesPermis] }) : null;
  const illisibles = verdict?.defauts.filter((d) => d.code === "illisible").length ?? 0;
  // Une image illisible ou non rendue n'est la preuve d'aucun défaut.
  const decor = new Set(x.decor ?? []);
  const duDecor = (d: { code: string; nom: string; partieId: string | null; detail: string }): boolean => {
    const coupure = d.code === "texte-coupe" || d.code === "hors-cadre";
    if ((d.code !== "phrase-non-choisie" && !coupure) || d.partieId === null) return false;
    const lu = x.lecture!.images.find((i) => i.nom === d.nom)!.textes.find((t) => d.detail.endsWith(`« ${t.texte} »`));
    const texte = lu ? normaliser(lu.texte) : "";
    // Un texte de l'élément visé, coupé ou débordant, est le nôtre : jamais du décor. Un mot seulement dit ne compte pas.
    const vises = x.elements?.find((y) => y.id === d.partieId)?.textes;
    const siens = vises ? [vises.join(" "), ...vises] : x.textesPermis;
    if (coupure && siens.some((p) => ` ${normaliser(p.replace(/\*/g, ""))} `.includes(` ${texte} `))) return false;
    if (!texte || !(decor.has(texte) || textesHors(x, d.partieId).some((h) => ` ${h} `.includes(` ${texte} `)))) return false;
    decor.add(texte);
    return true;
  };
  const captures = new Set(x.elements?.filter((e) => e.capture).map((e) => e.id));
  const deCapture = (d: { code: string; partieId: string | null }) => d.partieId !== null && captures.has(d.partieId) && (d.code === "phrase-non-choisie" || d.code === "texte-coupe" || d.code === "hors-cadre");
  const vus = (verdict?.defauts ?? []).filter((d) => d.code !== "non-relue" && d.code !== "illisible" && !deCapture(d) && !duDecor(d)).map((d): DefautRelu => ({ elementId: d.partieId, defaut: d.code, detail: d.detail }));
  const defauts = [...vus, ...x.mesures.map((m): DefautRelu => ({ elementId: m.elementId, defaut: m.defaut, detail: "Mesuré par le studio." }))];
  const fautifs = [...new Set(defauts.filter((d) => d.elementId !== null && d.defaut !== "lecture-trop-courte").map((d) => d.elementId!))];
  return { defauts, fautifs, relues: (verdict?.relues ?? 0) - illisibles, decor: [...decor] };
}

export function suiteDeLaPasse(x: { passe: 1 | 2; fautifs: readonly string[]; corrections: readonly OperationFacecam[] }): { type: "fini" } | { type: "corriger"; operations: OperationFacecam[]; aRevoir: string[] } | { type: "retirer"; ids: string[] } {
  if (!x.fautifs.length) return { type: "fini" };
  if (x.passe === 2) return { type: "retirer", ids: [...x.fautifs] };
  const aRevoir: string[] = [];
  const operations = x.fautifs.map((id): OperationFacecam => {
    const proposee = x.corrections.find((op) => (op.type === "modifierCarte" || op.type === "retirer") && op.passageId === id);
    if (!proposee || proposee.type === "retirer") return { type: "retirer", passageId: id };
    aRevoir.push(id);
    return proposee;
  });
  return { type: "corriger", operations, aRevoir };
}

/** Applique une opération par élément fautif ; une correction inapplicable devient un retrait. */
export function appliquerCorrections(
  entrees: Record<string, unknown>,
  operations: readonly OperationFacecam[],
  ctx: { autos: ReadonlySet<string>; dureePriseSec: number; nouvelId: (p: string) => string },
): { entrees: Record<string, unknown>; corriges: string[]; retires: string[] } {
  let etat: EtatMonteur = { facecam: lireEntreesFacecam(entrees), reglages: lireReglagesMonteur(entrees) };
  const corriges: string[] = [];
  const retires: string[] = [];
  const appliquer = (op: OperationFacecam): boolean => {
    try {
      const r = appliquerOperations(etat, [op], { mots: [], dureePriseSec: ctx.dureePriseSec, origine: "auto", nouvelId: ctx.nouvelId });
      if (r.appliquees.length) etat = r.etat;
      return r.appliquees.length > 0;
    } catch {
      return false;
    }
  };
  const animations: string[] = [];
  for (const op of operations) {
    if (op.type !== "modifierCarte" && op.type !== "retirer") continue;
    const id = op.passageId;
    if (id.startsWith(PREFIXE_ANIMATION)) {
      // Une animation ne se corrige pas, elle se retire : par la retouche d'animation, sans rappeler le choix.
      animations.push(id.slice(PREFIXE_ANIMATION.length));
      retires.push(id);
    } else if (ctx.autos.has(id)) {
      // Carte automatique : posée par l'habillage, elle se retire par son identifiant stable.
      etat = { ...etat, reglages: { ...etat.reglages, cartesAutoRetirees: [...new Set([...(etat.reglages.cartesAutoRetirees ?? []), id])] } };
      retires.push(id);
    } else if (op.type === "modifierCarte" && appliquer(op)) corriges.push(id);
    else if (appliquer({ type: "retirer", passageId: id })) retires.push(id);
  }
  const dejaDites = Array.isArray(entrees.facecamAnimationRetouches) ? entrees.facecamAnimationRetouches : [];
  const retouches = animations.length ? { facecamAnimationRetouches: [...dejaDites, ...animations.map((id) => ({ type: "retirer", id }))] } : {};
  return { entrees: { ...entrees, facecam: etat.facecam, facecamMonteur: etat.reglages, ...retouches }, corriges, retires };
}

/** Les éléments de la vidéo finie (9:16), sous l'identifiant qui permet de les retirer. */
export function elementsDeLaChaine(etat: EtatChaine, entrees: Record<string, unknown>): { elements: ElementRelu[]; autos: Set<string>; demandes: Set<string> } {
  const hab = etat.habillage;
  const autos = new Set<string>();
  const passages = lireEntreesFacecam(entrees).passages as PassageMonteur[];
  const demandes = new Set(passages.filter((p) => p.origine === "demande").map((p) => p.id));
  const parCle = new Map([...(hab?.cartes ?? []), ...(hab?.effets ?? [])].map((x) => [x.demande.sortie.cle, x.id]));
  const elements = new Map<string, ElementRelu>();
  const poser = (carteCle: string, debutSec: number, finSec: number, pleinEcran: boolean) => {
    const id = parCle.get(carteCle) ?? carteCle;
    const auto = hab?.cartesAutoFiche?.vues.find((v) => v.id === id);
    if (auto) {
      autos.add(auto.idStable);
      if (auto.deplacee || auto.texteChange) demandes.add(auto.idStable);
    }
    const effet = hab?.effets?.some((x) => x.id === id);
    const textes = auto?.textes ?? etat.monteur?.cartes.find((x) => x.id === id)?.textes ?? [];
    const cle = auto?.idStable ?? id;
    elements.set(cle, { id: cle, sorte: effet ? "effet" : "carte", debutSec, finSec, textes, pleinEcran });
  };
  const sup = hab?.base.supplements;
  for (const x of sup?.ecransPartages ?? []) poser(x.carteCle, x.debutSec, x.finSec, false);
  for (const x of sup?.cartesPleinEcran ?? []) poser(x.carteCle, x.debutSec, x.finSec, true);
  for (const x of hab?.base.supplementsMiseEnPage?.misesEnPage ?? []) poser(x.carteCle, x.debutSec, x.finSec, false);
  for (const p of etat.monteur?.effets ?? []) {
    if (!elements.has(p.id) && p.finSec > p.debutSec) elements.set(p.id, { id: p.id, sorte: "effet", debutSec: p.debutSec, finSec: p.finSec, textes: [], pleinEcran: false });
  }
  const animation = animationFaite(etat);
  const ajoutees = new Set(lireRetouches(entrees).flatMap((r) => (r.type === "ajouter" ? [r.plaquette.id] : [])));
  // Les poses portent le nom du MODÈLE, dans l'ordre du bloc : chacune retrouve sa plaquette dans cet ordre.
  let rang = 0;
  for (const pose of animation?.posees ?? []) {
    const plaquettes = animation!.bloc?.plaquettes ?? [];
    const i = plaquettes.findIndex((x, k) => k >= rang && x.modele === pose.id);
    if (i < 0) continue;
    rang = i + 1;
    const p = plaquettes[i]!;
    const id = `${PREFIXE_ANIMATION}${p.id}`;
    if (ajoutees.has(p.id)) demandes.add(id);
    const textes: string[] = [];
    const lire = (v: unknown): void => {
      if (typeof v === "string") textes.push(v);
      else if (typeof v === "number") textes.push(String(v));
      else if (v && typeof v === "object") Object.values(v).forEach(lire);
    };
    lire(p.contenu);
    elements.set(id, { id, sorte: "animation", debutSec: pose.debut, finSec: pose.fin, textes, pleinEcran: placeDe(p.modele) === "plein-ecran", ...(pose.id === "capture-inclinee" ? { capture: true as const } : {}) });
  }
  return { elements: [...elements.values()], autos, demandes };
}

/** Tout ce que le studio a choisi d'afficher : sous-titres, textes des cartes et des éléments posés. */
function textesPermis(etat: EtatChaine, entrees: Record<string, unknown>, elements: readonly ElementRelu[]): string[] {
  const textes: string[] = [];
  const lire = (v: unknown): void => {
    if (typeof v === "string") textes.push(v.replace(/\*/g, ""));
    else if (typeof v === "number") textes.push(String(v));
    else if (v && typeof v === "object") Object.values(v).forEach(lire);
  };
  const hab = etat.habillage;
  lire([hab?.cartes.map((x) => x.demande.parametres), hab?.effets, hab?.base.supplements, hab?.base.supplementsMiseEnPage, lireEntreesFacecam(entrees).passages]);
  for (const s of hab?.base.segments ?? []) textes.push(s.mots.map((m) => m.mot).join(" "));
  for (const e of elements) textes.push(e.textes.join(" ").replace(/\*/g, ""), ...e.textes.map((t) => t.replace(/\*/g, "")));
  return textes;
}

export type RelectureChaine = NonNullable<EtatChaine["relecture"]>;

/** Les instants de la passe à venir (la seconde : seulement les éléments corrigés). */
export function preparerPasse(etat: EtatChaine, entrees: Record<string, unknown>, raccordsSec: readonly number[], dureeSec: number): RelectureChaine {
  const passe = etat.relecture?.statut === "faite" ? 2 : 1;
  const { elements } = elementsDeLaChaine(etat, entrees);
  const regard = instantsRelus({ elements, raccordsSec, dureeSec, ...(passe === 2 ? { seulement: etat.relecture?.aRevoir ?? [] } : {}) });
  return { ...(etat.relecture ?? {}), statut: "images", passe, regard };
}

/**
 * La passe est jugée : rend la relecture à garder et, s'il faut refaire l'habillage, les entrées corrigées.
 * `reponse` absente (pas d'image, réglage « aucune », panne, crédit épuisé) : les mesures seules.
 */
export function conclurePasse(x: {
  etat: EtatChaine;
  entrees: Record<string, unknown>;
  format: ControleFormat | null;
  dureePriseSec: number;
  nouvelId: (p: string) => string;
}): { relecture: RelectureChaine; entrees?: Record<string, unknown> } {
  const avant = x.etat.relecture!;
  const passe = avant.passe ?? 1;
  const reponse = avant.reponse;
  const { elements, autos, demandes } = elementsDeLaChaine(x.etat, x.entrees);
  const mesures = mesurer({ elements, visageCache: x.etat.visageCache ?? [], format: x.format, finie: x.etat.habillage?.sortie?.mesures });
  const j = juger({ instants: avant.regard ?? [], lecture: reponse?.lecture ?? null, mesures, textesPermis: textesPermis(x.etat, x.entrees, elements), elements, ...(avant.decor ? { decor: avant.decor } : {}) });
  const retirables = new Set(elements.map((e) => e.id));
  // Visage couvert, clignotement, image noire (D-15b) : retrait direct.
  const retraitDirect = new Set(mesures.filter((m) => m.defaut === "visage-couvert" || m.defaut === "clignote" || m.defaut === "noir").map((m) => m.elementId));
  const suite = suiteDeLaPasse({
    passe,
    fautifs: j.fautifs.filter((id) => retirables.has(id)),
    // Aucune correction n'est suivie pour ces éléments.
    corrections: (reponse?.corrections ?? []).filter((op) => !("passageId" in op && retraitDirect.has(op.passageId))),
  });
  const operations = suite.type === "corriger" ? suite.operations : suite.type === "retirer" ? suite.ids.map((id): OperationFacecam => ({ type: "retirer", passageId: id })) : [];
  const r = operations.length ? appliquerCorrections(x.entrees, operations, { autos, dureePriseSec: x.dureePriseSec, nouvelId: x.nouvelId }) : null;
  const change = !!r && r.corriges.length + r.retires.length > 0;
  const b = avant.bilan;
  const relues = (b?.relues ?? 0) + j.relues;
  const corriges = (b?.corriges ?? 0) + (r?.corriges.length ?? 0);
  const retires = (b?.retires ?? 0) + (r?.retires.length ?? 0);
  const demandeesRetirees = (b?.demandeesRetirees ?? 0) + (r?.retires.filter((id) => demandes.has(id)).length ?? 0);
  const aRevoir = change && suite.type === "corriger" ? suite.aRevoir.filter((id) => r.corriges.includes(id)) : [];
  const phrase = [corriges ? `${corriges} élément(s) corrigé(s)` : "", retires ? `${retires} élément(s) retiré(s)` : ""].filter(Boolean).join(", ");
  return {
    relecture: {
      statut: "faite",
      passe,
      aRevoir,
      bilan: {
        passes: passe,
        relues,
        corriges,
        retires,
        ...(passe === 2 && !j.relues
          ? { raison: "non-revue" as const }
          : relues
            ? {}
            : { raison: reponse && !reponse.sansImage ? ("sans-reponse" as const) : ("sans-image" as const) }),
        ...(demandeesRetirees ? { demandeesRetirees } : {}),
      },
      defauts: [...(avant.defauts ?? []), ...j.defauts],
      ...(j.decor.length ? { decor: j.decor } : {}),
      correction: phrase ? `Après relecture : ${phrase}` : null,
      ...(change ? { entrees: r.entrees } : avant.entrees ? { entrees: avant.entrees } : {}),
    },
    ...(change ? { entrees: r.entrees } : {}),
  };
}
