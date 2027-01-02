/**
 * La chaîne vidéo (lot B) vue par le moteur : statut de chaque étape déclarée (les 4 étapes parlantes du lot A) et
 * résultat de fabrication. PUR.
 */
import type { CommandeFabrication, EtapeTravail } from "@/domaine/types";
import { MENTION_PLAFOND_FACECAM } from "@/domaine/facecam";
import { ZERO } from "@/lib/montants";
import type { ElementLivre } from "@/domaine/compte-rendu-montage";
import { effetDuPassage, lireReglagesMonteur } from "./monteur";
import { lireEntreesFacecam } from "@/domaine/facecam";
import type { ResultatFabrication } from "../types";
import { aLaFin } from "./fin-de-marque";
import { alertesAvecBilan, cochesDuBilan, niveauDuBilan } from "./controle-fin";
import { priseVersMonteeGardes } from "./cartes-video";
import { livraisonChaine, VERSION_CHAINE_FACECAM, type CleTravailChaine, type EtatChaine } from "./chaine";
import { entreesAvecLivraison } from "./raccords";
import { repriseDeLaChaine, signatureMontage, type SignatureMontage } from "./retouche";

/**
 * Lot G : entrées face caméra de la version FINIE (`facecam` + `facecamMonteur`) : celles de la commande, remplacées
 * par ce que le monteur a posé à la fabrication puis par la correction de la relecture, et la livraison (clés R2, coupes
 * du studio). Le service les range sur la version ET sur la vidéo : la retouche suivante repart d'elles.
 */
export function entreesFinales(commande: Pick<CommandeFabrication, "entrees">, etat: EtatChaine): { facecam: Record<string, unknown>; facecamMonteur?: Record<string, unknown> } {
  const base = { ...(commande.entrees ?? {}), ...(etat.monteur?.entrees ?? {}), ...(etat.relecture?.entrees ?? {}) } as Record<string, unknown>;
  const avec = entreesAvecLivraison(base, livraisonChaine(etat).facecam);
  return { facecam: avec.facecam as Record<string, unknown>, ...(avec.facecamMonteur ? { facecamMonteur: avec.facecamMonteur as Record<string, unknown> } : {}) };
}

/** Peau et mur mesurés par la passe image, après retouche (Lab) ; absents : pas de passe. */
export function lookMesure(etat: EtatChaine): { peauLab: number[]; murLab?: number[] } | undefined {
  const m = (etat.travaux.passe?.resultat as { mesures?: { peauLab?: unknown; murLab?: unknown } } | undefined)?.mesures;
  const lab = (x: unknown): x is number[] => Array.isArray(x) && x.length === 3 && x.every((v) => typeof v === "number");
  return lab(m?.peauLab) ? { peauLab: m.peauLab, ...(lab(m.murLab) ? { murLab: m.murLab } : {}) } : undefined;
}

type Statut = EtapeTravail["statut"];

function statutTravail(etat: EtatChaine, cle: CleTravailChaine): { statut: Statut; progression: number } {
  const t = etat.travaux[cle];
  if (!t) return { statut: "en_attente", progression: 0 };
  if (t.statut === "termine") return { statut: "terminee", progression: 100 };
  if (t.statut === "echec") return t.erreur?.reessayable ? { statut: "en_cours", progression: 1 } : { statut: "echec", progression: 50 };
  return { statut: "en_cours", progression: Math.max(1, Math.min(99, t.progression ?? 1)) };
}

/** Statut de chaque étape déclarée, d'après l'état de la chaîne. Une brique sautée compte comme faite (livrée sans elle). */
export function etapesSelonChaine(etapes: EtapeTravail[], etat: EtatChaine): EtapeTravail[] {
  const fait = { statut: "terminee" as Statut, progression: 100 };
  const enCours = (p: number) => ({ statut: "en_cours" as Statut, progression: p });
  const sautee = (cle: CleTravailChaine) => etat.travaux[cle]?.statut === "echec" && !etat.travaux[cle]?.erreur?.reessayable;
  const montage = statutTravail(etat, "cadrage");
  // Lot C (raccord du lot E) : sous-titres et cartes, puis la vidéo finale, suivent l'habillage quand il est branché.
  const hab = etat.habillage;
  const cartesFaites = hab ? hab.cartes.filter((x) => x.statut !== "soumise").length / Math.max(1, hab.cartes.length) : 0;
  const compo = hab?.composition?.["9:16"];
  const progressionCompo = compo?.phase === "faite" ? 100 : (compo as { progression?: number } | undefined)?.progression ?? 0;
  const animation = etat.animation?.statut;
  const parCle: Record<string, { statut: Statut; progression: number }> = {
    // A-10a : sans animation compte comme fait (la vidéo est livrée sans elle).
    animations: animation === "fait" || animation === "sans" ? fait : animation ? enCours(50) : { statut: "en_attente", progression: 0 },
    // Aucune vidéo reçue : l'échec « transcrire » se voit sur la première étape (sinon le travail resterait « en cours »).
    reception: etat.echec?.brique === "transcrire" ? { statut: "echec", progression: 50 } : fait,
    // A-11c : tant que le recalcul est à faire, les coupes gardées ne sont pas le résultat.
    coupes: etat.recalcul?.statut === "a-faire" ? enCours(statutTravail(etat, "transcrire").progression) : etat.coupes ? fait : statutTravail(etat, "transcrire").statut === "en_attente" ? { statut: "en_attente", progression: 0 } : enCours(statutTravail(etat, "transcrire").progression),
    son: etat.echec?.brique === "son" ? { statut: "echec", progression: 50 } : statutTravail(etat, "son"),
    etalonnage: sautee("passe") || etat.travaux.passe?.statut === "termine" ? fait : etat.travaux.passe ? statutTravail(etat, "passe") : etat.travaux.visages ? enCours(Math.round(statutTravail(etat, "visages").progression / 3)) : { statut: "en_attente", progression: 0 },
    montage: etat.echec?.brique === "cadrage" ? { statut: "echec", progression: 50 } : montage,
    // Lot C (sous-titres, cartes, composition finale) : sans habillage branché, faits avec le montage.
    "sous-titres": etat.fini || hab?.composition ? fait : hab ? enCours(Math.max(1, Math.round(cartesFaites * 99))) : { statut: "en_attente", progression: 0 },
    decor: etat.decor ? fait : etat.travaux.passe?.statut === "termine" ? enCours(1) : { statut: "en_attente", progression: 0 },
    // 10/10 : export refusé par le garde-fou des couleurs (jamais livré).
    export: etat.echec?.brique === "export" ? { statut: "echec", progression: 99 } : etat.fini ? fait : hab?.composition ? enCours(Math.max(1, Math.min(99, progressionCompo))) : { statut: "en_attente", progression: 0 },
    controle: etat.fini ? fait : { statut: "en_attente", progression: 0 },
    // B-16 : non faite ou faite, l'étape est close ; jamais en échec.
    reecoute: etat.fini || (etat.reecoute && etat.reecoute.statut !== "en-cours") ? fait : etat.reecoute ? enCours(statutTravail(etat, "reecoute").progression || 1) : { statut: "en_attente", progression: 0 },
  };
  return etapes.map((e) => {
    if (e.statut === "ignoree") return e;
    const s = parCle[e.cle];
    if (!s) return e;
    const erreur =
      s.statut === "echec"
        ? { code: "FACECAM_ECHEC", reessayable: etat.echec?.reessayable ?? true, messagePourWill: (e.cle === "export" && etat.echec?.brique === "export") || (e.cle === "reception" && etat.echec?.brique === "transcrire") ? etat.echec!.message : `${e.nom} n'a pas abouti. Vous pouvez réessayer.`, detailTechnique: etat.echec?.message ?? `Échec de l'étape « ${e.cle} ».` }
        : undefined;
    return { ...e, statut: s.statut, progression: s.progression, erreur, ...(s.statut === "terminee" ? { coutReel: ZERO } : {}) };
  });
}

/** A-11c : un recalcul qui n'a pas abouti laisse les anciennes coupes : la reprise garde leur empreinte, pas la neuve. */
function signatureRangee(signature: SignatureMontage, recalcul: EtatChaine["recalcul"]): SignatureMontage {
  if (!recalcul || recalcul.statut === "fait" || !signature.style) return signature;
  const style = { ...signature.style };
  if (recalcul.empreinteAvant) style.coupes = recalcul.empreinteAvant;
  else delete style.coupes;
  return { ...signature, style };
}

const ELEMENTS_MAX = 200;

/**
 * X-20 : ce que la version livrée retient de ses éléments, pour le compte rendu : sorte, identifiant, instant du montage,
 * posé ou raté. Jamais un texte ni une adresse.
 */
function elementsLivres(etat: EtatChaine, entrees: Record<string, unknown>): ElementLivre[] {
  const elements: ElementLivre[] = [];
  const ajouter = (sorte: ElementLivre["sorte"], id: string, debutSec: number, finSec: number | undefined, pose: boolean) =>
    elements.push({ sorte, id, debutSec: +debutSec.toFixed(3), ...(finSec !== undefined ? { finSec: +finSec.toFixed(3) } : {}), etat: pose ? "pose" : "rate" });
  const hab = etat.habillage;
  const livre = !!hab?.sortie && !hab.abandonne;

  // Cartes : celles du monteur et les cartes automatiques à poser ; demandée et absente du rendu = ratée.
  const demandees = [...(etat.monteur?.cartes ?? []), ...(hab?.cartesAutoFiche?.vues.filter((v) => v.etat === "posee") ?? [])];
  for (const c of demandees) ajouter("carte", c.id, c.debutSec, c.finSec, livre && hab!.cartes.some((x) => x.id === c.id && x.statut === "faite"));

  const effets = hab?.effets ?? [];
  for (const x of effets) ajouter("effet", x.id, x.debutSec, x.finSec, livre && x.statut === "faite");

  // Effets réalistes par IA : instant du passage, sinon celui de l'effet dans la prise, ramené au montage.
  const passages = lireEntreesFacecam(entrees).passages;
  for (const r of etat.effetsRealistes?.resultats ?? []) {
    // Option payante non confirmée : rien n'a raté.
    if (r.statut === "non-lance" && r.raison === "non-confirme") continue;
    const p = passages.find((x) => x.id === r.id || effetDuPassage(x)?.id === r.id);
    const debut = p?.debutSec ?? (r.statut === "reussi" ? priseVersMonteeGardes(r.morceau.debutSec, etat.coupes?.gardes ?? []) : undefined);
    if (debut !== undefined) ajouter("effet", p?.id ?? r.id, debut, p?.finSec, r.statut === "reussi");
  }

  // Bruitages : ceux envoyés au mixage ; ceux demandés au monteur qui n'y sont pas.
  const mixes = (livre && hab!.base.bruitages) || [];
  for (const b of mixes) ajouter("bruitage", b.planId ?? b.elementId, b.debutSec, b.debutSec + b.dureeSec, true);
  for (const b of lireReglagesMonteur(entrees).son.bruitages) if (!mixes.some((x) => x.planId === b.id)) ajouter("bruitage", b.id, b.monteeSec, undefined, false);

  // Pièces du plan de scènes : celles envoyées au rendu (X-42 : interdites aux extraits), puis les retirées.
  for (const s of hab?.base.supplements?.planScenes?.scenes ?? []) ajouter("animation", s.id, s.debutMs / 1000, s.finMs / 1000, livre);
  for (const r of etat.planScenesRetirees ?? []) {
    const s = etat.planScenes?.plan?.scenes.find((x) => x.id === r.id);
    if (s) ajouter("animation", r.id, s.debutMs / 1000, s.finMs / 1000, false);
  }
  return elements.slice(0, ELEMENTS_MAX);
}

/** Résultat de fabrication de la chaîne finie : la piste montée 9:16 et les données du face caméra (clés R2). */
export function resultatChaine(commande: CommandeFabrication, etat: EtatChaine, simple: boolean): ResultatFabrication {
  const l = livraisonChaine(etat);
  // Habillage fait (lot C) : la vidéo finale composée (sous-titres, cartes, export 8 bits) remplace la piste montée.
  const habille = etat.habillage?.sortie;
  // D-15 : un élément demandé par la personne et retiré à la relecture est toujours dit.
  const bilanRelu = etat.relecture?.bilan;
  const demandees = bilanRelu?.demandeesRetirees ? [{ code: "defaut-visuel" as const, gravite: "attention" as const, message: `Élément que vous aviez demandé, retiré après relecture (${bilanRelu.demandeesRetirees}) : il restait un défaut à l'image.` }] : [];
  const posees = [...l.alertes, ...demandees, ...(habille?.alertes ?? []), ...(simple ? [{ code: "montant" as const, gravite: "info" as const, message: MENTION_PLAFOND_FACECAM }] : [])];
  // A-13 : avec un bilan, les coches et le niveau viennent des mesures ; sans lui, rien ne change.
  const bilan = etat.controleFin;
  const alertes = bilan ? alertesAvecBilan(bilan, "9:16", posees) : posees;
  const bloquantes = alertes.filter((a) => a.gravite === "bloquant").length;
  const note = Math.max(40, (simple ? 80 : 88) - 10 * bloquantes - 3 * (alertes.length - bloquantes));
  // GV-ST-10 : la source des mots colorés est dite dans le rapport (info) ; ajoutée APRÈS la note, qui ne change pas.
  const motsImportants = habille ? etat.habillage?.motsImportants : undefined;
  const alertesVues = motsImportants
    ? [
        ...alertes,
        {
          code: "defaut-visuel" as const,
          gravite: "info" as const,
          message:
            motsImportants.source === "script"
              ? "Mots mis en valeur dans les sous-titres : ceux désignés dans le script."
              : motsImportants.emphase?.length
                ? "Mots mis en valeur dans les sous-titres : mots forts de la transcription (aucun mot désigné dans le script n'a été dit)."
                : "Mots mis en valeur dans les sous-titres : mots forts de la transcription (le script n'en désigne aucun).",
        },
      ]
    : alertes;
  const montageCle = l.montageCle ?? "";
  const entrees = entreesFinales(commande, etat);
  return {
    sorties: [
      {
        ratio: "9:16",
        fichierCle: habille?.fichierCle ?? montageCle,
        vignetteCle: habille?.vignetteCle ?? (etat.travaux.cadrage?.resultat as { vignetteCle?: string } | undefined)?.vignetteCle ?? "",
        resolution: "1080x1920",
        // X-17 : avec la fin de marque, la vidéo livrée est plus longue que la piste montée.
        dureeSec: habille && aLaFin(etat.habillage!.base) ? etat.habillage!.base.dureeSec : l.dureeSec,
        taille: 0,
        rapportQualite: {
          note,
          verifie: { image: true, son: true, sousTitres: !!habille && !!commande.briques["sous-titres"], mentionIA: !!commande.briques["mention-ia"], droits: false, ...(bilan ? cochesDuBilan(bilan, "9:16") : {}) },
          alertes: alertesVues,
          niveauSonoreLufs: (bilan && niveauDuBilan(bilan, "9:16")) ?? Number((etat.travaux.cadrage?.resultat as { controles?: { niveauLufs?: number } } | undefined)?.controles?.niveauLufs ?? -14),
        },
      },
    ],
    noteQualite: { globale: note, alertes: alertesVues },
    // 11/10 : la vidéo SANS texte (sous-titres, cartes) est gardée comme piste : les miniatures en sont tirées (image propre).
    ...(habille?.masterCle ? { pistes: [{ type: "master-sans-texte" as const, fournisseur: "studio-rendu", fichierCle: habille.masterCle, ratio: "9:16" as const, cout: ZERO }] } : {}),
    // Lot G : les sous-titres réellement posés (onglet Sous-titres : corriger un mot puis « Appliquer à la vidéo »).
    ...(habille && etat.habillage?.base.segments.length ? { sousTitres: etat.habillage.base.segments } : {}),
    lignesReelles: [{ etape: "Montage face caméra", fournisseur: "studio", unite: "forfait", quantite: 1, prixUnitaire: ZERO, total: ZERO, nature: "reel" }],
    projetMontage: {
      moteur: "montage-facecam",
      chaine: VERSION_CHAINE_FACECAM,
      version: simple ? "simple" : l.version,
      montageCle,
      ...(l.motsMontesCle ? { motsMontesCle: l.motsMontesCle } : {}),
      facecam: l.facecam,
      coupes: etat.coupes ? { mode: etat.coupes.mode, texteNonRetrouve: etat.coupes.texteNonRetrouve, resume: etat.coupes.resume, gardes: etat.coupes.gardes } : undefined,
      plans: etat.plans,
      sauts: etat.sauts,
      ...(habille ? { habillage: { sortieCle: habille.fichierCle, ...(habille.masterCle ? { masterCle: habille.masterCle } : {}), cartes: etat.habillage!.cartes.filter((x) => x.statut === "faite").map((x) => x.demande.sortie.cle) } } : {}),
      // 10/10 : les cartes automatiques de cette version (fiche « Cartes et effets » : toutes les cartes, auto comprises).
      ...(habille && etat.habillage?.cartesAutoFiche ? { cartesAuto: etat.habillage.cartesAutoFiche.vues } : {}),
      ...(etat.decor && etat.decor.statut !== "ignore" ? { decor: { statut: etat.decor.statut, message: etat.decor.message } } : {}),
      // V6 P0 n° 4 : peau et mur mesurés par la passe image (référence du look si Will a gardé cette version).
      ...(lookMesure(etat) ? { lookMesure: lookMesure(etat) } : {}),
      // D-12 : logos posés et logos en attente (compte rendu) ; réglage éteint : clé absente.
      ...(habille && etat.habillage?.logos ? { logos: etat.habillage.logos } : {}),
      // Numéro du style verrouillé figé dans la commande.
      ...(commande.styles?.styleVerrouille ? { styleNumero: commande.styles.styleVerrouille.numero } : {}),
      // Lot G : entrées de la version finie et reprise (clés R2, petits résultats) pour les retouches suivantes.
      entrees,
      elements: elementsLivres(etat, entrees.facecamMonteur ? entrees : { ...commande.entrees, ...entrees }),
      reprise: repriseDeLaChaine(etat, signatureRangee(signatureMontage(entrees, commande.styles?.styleVerrouille), etat.recalcul), l.dureeSec),
      ...(bilan ? { controleFin: bilan } : {}),
      ...(etat.relecture
        ? { relecture: { defauts: etat.relecture.defauts ?? [], correction: etat.relecture.correction ?? null, ...(bilanRelu ? { passes: bilanRelu.passes, relues: bilanRelu.relues, corriges: bilanRelu.corriges, retires: bilanRelu.retires, ...(bilanRelu.demandeesRetirees ? { demandeesRetirees: bilanRelu.demandeesRetirees } : {}), ...(bilanRelu.raison ? { raison: bilanRelu.raison } : {}) } : {}) } }
        : {}),
    },
  };
}
