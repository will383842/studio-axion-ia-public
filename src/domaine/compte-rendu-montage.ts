/**
 * Compte rendu d'un montage face caméra (fiche X-20) : ce qui a été coupé, ce qui a été ajouté, ce qui n'a pas pu être
 * fait. PUR, importable côté client et serveur. « Ajouté » se lit dans ce que la version livrée retient (`elements`),
 * jamais dans la commande. Ce qui n'a pas été mesuré est dit « non mesuré », jamais « 0 ».
 */
import type { DosageMotion } from "@/briques/dosage-motion/types";
import type { DensitePlans } from "@/briques/realisation/mots-forts";
import { lireReglagesMonteur } from "@/moteurs/montage-facecam/monteur/appliquer";
import { horloge, resumerCoupes } from "@/moteurs/montage-facecam/monteur/temps";
import { lireEntreesFacecam } from "./facecam";
import { ecartsDeRythme } from "./rythme-montage";

export type SorteElement = "carte" | "animation" | "capture" | "effet" | "bruitage" | "sous-titres" | "logo";
export interface ElementLivre {
  sorte: SorteElement;
  id: string;
  debutSec: number;
  finSec?: number;
  etat: "pose" | "rate";
}

export interface CompteRendu {
  coupe: { nombre: number; gagneSec: number; avantSec: number; apresSec: number; details: string[]; aVerifier: number } | null;
  ajoute: { sorte: SorteElement; libelle: string; instantsSec: number[] }[];
  pasPuFaire: { quoi: string; pourquoi: string; instantSec?: number; reessayer?: string }[];
  inconnu: string[];
  /** D-15 : ce que le studio a contrôlé avant de livrer. Absent : rien à dire. */
  notes?: string[];
  cout: string | null;
  phrase: string;
  /** X-35 : ce qui se remarquera à l'image. Jamais un blocage. */
  aSurveiller: { quoi: string; instantSec: number }[];
}

export interface EntreeCompteRendu {
  entrees: Record<string, unknown>;
  projet: Record<string, unknown> | undefined;
  effetsRates: readonly string[];
  phraseCout: string | null;
  /** X-25b : les images d'Internet de la vidéo, pour citer la source de celles qui sont montrées. */
  images?: readonly { id: string; source: string; auteur?: string }[];
  /** X-35 : les choix FIGÉS de la version. Absent : le contrôle du rythme est éteint. */
  rythme?: { niveau: DosageMotion; densite: DensitePlans | null; unSeulPlan: boolean };
}
export type LigneCompteRendu = (x: EntreeCompteRendu) => Partial<Pick<CompteRendu, "ajoute" | "pasPuFaire" | "inconnu" | "aSurveiller" | "notes">>;

const NOMS: Record<SorteElement, { un: string; plusieurs: string; seul: string; rate: string }> = {
  carte: { un: "carte", plusieurs: "cartes", seul: "Une carte", rate: "Une animation n'a pas pu être rendue : la vidéo est livrée sans elle." },
  animation: { un: "animation", plusieurs: "animations", seul: "Une animation", rate: "Cette animation n'a pas été posée." },
  capture: { un: "capture", plusieurs: "captures", seul: "Une capture", rate: "Cette capture n'a pas été posée." },
  effet: { un: "effet", plusieurs: "effets", seul: "Un effet", rate: "Un effet n'a pas pu être fait : la vidéo est livrée sans lui." },
  bruitage: { un: "bruitage", plusieurs: "bruitages", seul: "Un bruitage", rate: "Ce bruitage n'a pas été posé." },
  "sous-titres": { un: "jeu de sous-titres", plusieurs: "jeux de sous-titres", seul: "Les sous-titres", rate: "Les sous-titres n'ont pas été posés." },
  logo: { un: "logo", plusieurs: "logos", seul: "Un logo", rate: "Ce logo n'a pas été posé." },
};
const arrondi = (s: number) => Math.round(s * 10) / 10;
const SANS_PHRASE = "Cet élément n'a pas pu être fabriqué.";

const objet = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const nombreFini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** `null` : la version ne retient pas ses éléments (version d'avant). */
function elementsDe(x: EntreeCompteRendu): ElementLivre[] | null {
  const liste = x.projet?.elements;
  if (!Array.isArray(liste)) return null;
  return liste.filter((e): e is ElementLivre => !!objet(e) && (e as ElementLivre).sorte in NOMS && nombreFini((e as ElementLivre).debutSec));
}

const entreesDe = (x: EntreeCompteRendu) => objet(x.projet?.entrees) ?? x.entrees;

function grouper(elements: readonly { sorte: SorteElement; debutSec: number }[]): CompteRendu["ajoute"] {
  return (Object.keys(NOMS) as SorteElement[]).flatMap((sorte) => {
    const instantsSec = elements.filter((e) => e.sorte === sorte).map((e) => e.debutSec).sort((a, b) => a - b);
    const n = instantsSec.length;
    return n ? [{ sorte, libelle: `${n} ${n > 1 ? NOMS[sorte].plusieurs : NOMS[sorte].un}`, instantsSec }] : [];
  });
}

const ligneAjoutes: LigneCompteRendu = (x) => ({ ajoute: grouper((elementsDe(x) ?? []).filter((e) => e.etat === "pose")) });

/** Version d'avant : seules les cartes automatiques se disent. */
const ligneAncienne: LigneCompteRendu = (x) => {
  if (elementsDe(x)) return {};
  const auto = Array.isArray(x.projet?.cartesAuto) ? x.projet.cartesAuto.map(objet).filter((c) => c?.etat === "posee" && nombreFini(c.debutSec)) : null;
  return {
    ajoute: grouper((auto ?? []).map((c) => ({ sorte: "carte" as const, debutSec: c!.debutSec as number }))),
    inconnu: [`${auto ? "Cartes demandées" : "Cartes"}, effets, bruitages et animations : non mesuré pour cette version.`],
  };
};

const ligneRates: LigneCompteRendu = (x) => ({
  pasPuFaire: (elementsDe(x) ?? [])
    .filter((e) => e.etat === "rate" && !x.effetsRates.includes(e.id))
    .sort((a, b) => a.debutSec - b.debutSec)
    .map((e) => ({ quoi: NOMS[e.sorte].seul, pourquoi: NOMS[e.sorte].rate, instantSec: e.debutSec })),
});

/** Les pannes dites par la chaîne ; celles dont l'élément est déjà nommé ne sont pas redites. */
const ligneSauts: LigneCompteRendu = (x) => {
  const nommees = new Set((elementsDe(x) ?? []).filter((e) => e.etat === "rate").map((e) => e.sorte));
  const sauts = Array.isArray(x.projet?.sauts) ? x.projet.sauts.map(objet) : [];
  // Un effet raté puis effacé ne compte plus : il ne doit pas faire taire la panne d'un autre.
  const rateDit = sauts.some((s) => s?.brique === "Un effet réaliste") && x.effetsRates.length > 0 && lireEntreesFacecam(entreesDe(x)).passages.some((p) => x.effetsRates.includes(p.id));
  return {
    pasPuFaire: sauts.flatMap((s) => {
      if (typeof s?.brique !== "string" || typeof s.message !== "string") return [];
      if ((s.brique === "Une carte" && nommees.has("carte")) || ((s.brique === "Un effet spécial" || s.brique === "Un effet réaliste") && nommees.has("effet")) || (s.brique === "Un effet réaliste" && rateDit)) return [];
      // Un code sans phrase reste au journal.
      const phrase = /\s/.test(s.message.trim());
      if (!phrase) console.warn("[studio] compte rendu : panne sans phrase", s.message);
      return [{ quoi: s.brique, pourquoi: phrase ? s.message : SANS_PHRASE }];
    }),
  };
};

/** Effets réalistes ratés encore présents dans la version : chacun se réessaie depuis sa ligne. */
const ligneEffetsRealistes: LigneCompteRendu = (x) => {
  const passages = lireEntreesFacecam(entreesDe(x)).passages;
  return {
    pasPuFaire: x.effetsRates.flatMap((id) => {
      const p = passages.find((y) => y.id === id);
      return p ? [{ quoi: NOMS.effet.seul, pourquoi: "Cet effet n'a pas abouti.", instantSec: p.debutSec, reessayer: id }] : [];
    }),
  };
};

const RYTHME_INCONNU = "Rythme : non mesuré pour cette version.";

const ligneRythme: LigneCompteRendu = (x) => {
  if (!x.rythme) return {};
  const elements = elementsDe(x);
  const ecarts = ecartsDeRythme({
    plans: x.projet?.plans as Parameters<typeof ecartsDeRythme>[0]["plans"],
    gardes: (objet(x.projet?.coupes)?.gardes ?? []) as { debutSec: number; finSec: number }[],
    elements: elements ?? [],
    ...x.rythme,
  });
  if (!ecarts) return { inconnu: [RYTHME_INCONNU] };
  return {
    aSurveiller: ecarts.map((e) => {
      const sorte = elements!.find((y) => y.id === e.id)?.sorte ?? "carte";
      const secondes = String(arrondi(e.finSec - e.debutSec)).replace(".", ",");
      const quoi = e.sorte === "trop-court" ? `${NOMS[sorte].seul} ne reste que ${secondes} s : difficile à lire.` : `Rien ne change à l'image de ${horloge(e.debutSec)} à ${horloge(e.finSec)}.`;
      return { quoi, instantSec: e.debutSec };
    }),
  };
};

/** D-12 : les logos réellement montrés ; un outil cité dont le logo attend une réponse est dit. */
const ligneLogos: LigneCompteRendu = (x) => {
  const logos = objet(x.projet?.logos);
  if (!logos) return {};
  const montres = (Array.isArray(logos.montres) ? logos.montres : []).map(objet).filter((l) => typeof l?.nom === "string" && nombreFini(l.debutSec));
  const attente = (Array.isArray(logos.aValider) ? logos.aValider : []).filter((n): n is string => typeof n === "string");
  const n = montres.length;
  return {
    ajoute: n ? [{ sorte: "logo", libelle: `${n} ${n > 1 ? "logos montrés" : "logo montré"} : ${montres.map((l) => l!.nom).join(", ")}.`, instantsSec: montres.map((l) => l!.debutSec as number) }] : [],
    pasPuFaire: attente.map((nom) => ({ quoi: `Logo de ${nom}`, pourquoi: "À valider." })),
  };
};

/** D-15 : la relecture en deux passes dit ce qu'elle a fait. Une passe ou aucune : rien. */
const ligneRelecture: LigneCompteRendu = (x) => {
  const r = objet(x.projet?.relecture);
  if (!r || !nombreFini(r.passes)) return {};
  if (r.raison === "sans-reponse") return { notes: ["Non relue : Claude n'a pas répondu."] };
  const nombre = (v: unknown, nom: string, fait: string) => (nombreFini(v) && v > 0 ? [`${v} ${nom}${v > 1 ? "s" : ""} ${fait}${v > 1 ? "s" : ""}`] : []);
  const faits = [...nombre(r.corriges, "défaut", "corrigé"), ...nombre(r.retires, "élément", "retiré")].join(", ");
  if (r.raison === "sans-image") return { notes: [`Mesurée par le studio, pas regardée en image.${faits ? ` ${faits}.` : ""}`] };
  const rien = Array.isArray(r.defauts) && r.defauts.length ? "aucune correction faite" : "aucun défaut";
  const d = nombreFini(r.demandeesRetirees) && r.demandeesRetirees > 0 ? r.demandeesRetirees : 0;
  const demandees = d ? `, dont ${d} que vous aviez demandé${d > 1 ? "s" : ""}` : "";
  return { notes: [`Relue avant vous : ${faits || rien}${demandees}.${r.raison === "non-revue" ? " La dernière correction n'a pas été relue." : ""}`] };
};

const BANQUES: Record<string, string> = { pexels: "Pexels", pixabay: "Pixabay" };

/** X-25b : la source de chaque image d'Internet montrée, comptée d'après les cartes posées, pas d'après les oui. */
const ligneImagesInternet: LigneCompteRendu = (x) => {
  if (!x.images?.length) return {};
  const posees = new Set((elementsDe(x) ?? []).filter((e) => e.etat === "pose").map((e) => e.id));
  const montrees = new Set(
    lireEntreesFacecam(entreesDe(x)).passages.flatMap((p) => {
      const capture = (p as { expliquer?: { captureId?: string } }).expliquer?.captureId;
      return capture && posees.has(p.id) ? [capture] : [];
    }),
  );
  const notes = x.images.filter((i) => montrees.has(i.id)).map((i) => `Image d'Internet : ${BANQUES[i.source] ?? i.source}${i.auteur ? `, par ${i.auteur}` : ""}.`);
  return notes.length ? { notes } : {};
};

/** Une fonction par ligne : les fiches suivantes en ajoutent une chacune. */
export const LIGNES_COMPTE_RENDU: readonly LigneCompteRendu[] = [
  ligneAjoutes,
  ligneAncienne,
  ligneEffetsRealistes,
  ligneRates,
  ligneSauts,
  ligneRythme,
  ligneLogos,
  ligneRelecture,
  ligneImagesInternet,
];

function coupeDe(x: EntreeCompteRendu): CompteRendu["coupe"] {
  const entrees = entreesDe(x);
  if (!Array.isArray(objet(objet(entrees.facecam)?.coupes)?.auto)) return null;
  const facecam = lireEntreesFacecam(entrees);
  const demandees = lireReglagesMonteur(entrees).coupesDemandees;
  const source = (objet(objet(x.projet?.reprise)?.coupes)?.dureeSourceSec ?? null) as number | null;
  const gardes = (objet(x.projet?.coupes)?.gardes ?? []) as { finSec: number }[];
  // Sans durée de la prise : le dernier instant connu.
  const prise = nombreFini(source) ? source : Math.max(0, ...gardes.map((g) => g.finSec), ...facecam.coupes.auto.map((c) => c.finSec), ...demandees.map((c) => c.finSec));
  const r = resumerCoupes(facecam, prise, demandees);
  const avantSec = arrondi(r.avantSec);
  const apresSec = arrondi(r.apresSec);
  return { nombre: r.nombre, avantSec, apresSec, gagneSec: arrondi(avantSec - apresSec), details: r.details, aVerifier: facecam.coupes.doutes?.length ?? 0 };
}

function phraseDe(cr: Omit<CompteRendu, "phrase">): string {
  const morceaux: string[] = [];
  const c = cr.coupe;
  if (c) {
    const gagne = Math.round(c.gagneSec);
    morceaux.push(c.nombre ? `${c.nombre} ${c.nombre > 1 ? "passages coupés" : "passage coupé"}${gagne ? ` (${gagne} s gagnées)` : ""}` : "aucun passage coupé");
  }
  const ajoutes = cr.ajoute.reduce((n, a) => n + a.instantsSec.length, 0);
  if (ajoutes) morceaux.push(`${ajoutes} ${ajoutes > 1 ? "éléments ajoutés" : "élément ajouté"}`);
  else if (!cr.inconnu.length) morceaux.push("aucun élément ajouté");
  const rates = cr.pasPuFaire.length;
  if (rates) morceaux.push(`${rates} ${rates > 1 ? "non faits" : "non fait"}`);
  const phrase = morceaux.join(", ") || "compte rendu en partie";
  return `${phrase[0].toUpperCase()}${phrase.slice(1)}.`;
}

export function compteRenduMontage(x: EntreeCompteRendu): CompteRendu {
  const ajoute: CompteRendu["ajoute"] = [];
  const pasPuFaire: CompteRendu["pasPuFaire"] = [];
  const inconnu: string[] = [];
  const aSurveiller: CompteRendu["aSurveiller"] = [];
  const notes: string[] = [];
  const panne = (e: unknown) => {
    console.warn("[studio] compte rendu : ligne en panne :", e instanceof Error ? e.message : e);
    inconnu.push("Une partie du compte rendu n'a pas pu être lue.");
  };
  for (const ligne of LIGNES_COMPTE_RENDU) {
    try {
      const r = ligne(x);
      ajoute.push(...(r.ajoute ?? []));
      pasPuFaire.push(...(r.pasPuFaire ?? []));
      inconnu.push(...(r.inconnu ?? []));
      aSurveiller.push(...(r.aSurveiller ?? []));
      notes.push(...(r.notes ?? []));
    } catch (e) {
      panne(e);
    }
  }
  let coupe: CompteRendu["coupe"] = null;
  try {
    coupe = coupeDe(x);
  } catch (e) {
    panne(e);
  }
  const uniques = <T,>(l: T[]) => [...new Map(l.map((v) => [JSON.stringify(v), v])).values()];
  const cr = { coupe, ajoute, pasPuFaire: uniques(pasPuFaire), inconnu: uniques(inconnu), cout: x.phraseCout, aSurveiller, ...(notes.length ? { notes } : {}) };
  // Le rythme non mesuré ne change pas le résumé.
  return { ...cr, phrase: phraseDe({ ...cr, inconnu: cr.inconnu.filter((i) => i !== RYTHME_INCONNU) }) };
}
