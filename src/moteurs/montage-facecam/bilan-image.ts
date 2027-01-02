/**
 * C-17 : LE CONTRÔLE DE L'IMAGE au bilan de fin. PUR.
 * L'enveloppe du fournisseur face caméra demande les mesures au cadrage (9:16 et autres formats) ; les lignes les lisent
 * dans `cadrage.resultat.controles.bilanImage`. Absent (éteint, aligneur ancien) : aucune ligne. Rien ne bloque jamais.
 */
import { DIMENSIONS_FACECAM, type RatioFacecam } from "@/briques/formats-facecam/ratios";
import { couleurPeau, couleurPerte, couleurPresence, ecartE00, type CouleurImage } from "@/domaine/controle-image";
import type { StyleVerrouille } from "@/domaine/facecam-style";
import type { PisteVisage } from "@/briques/realisation";
import type { FournisseurFacecam } from "@/fournisseurs/facecam/client";
import type { EtatChaine, EtatHabillage } from "./chaine";
import type { EtatControle, LigneControle } from "./controle-fin";
import { controleVertical, mesurer } from "./mesures-relecture";
import { elementsDeLaChaine } from "./relecture-deux-passes";

type Passage = { debutSec: number; finSec: number };

export interface MesuresBilanImage {
  nettete?: { pertePct: number; pireSec: number; images: number; instants?: { sec: number; pertePct: number }[] } | null;
  presence?: { pct: number; pireSec: number; absences?: Passage[]; dureeSec?: number } | null;
  /** Teint visé du style, ajouté au retour de la mesure. */
  peauCible?: { L: number; a: number; b: number };
}

export function facecamAvecBilanImage(f: FournisseurFacecam, allume: () => Promise<boolean>, capable: () => Promise<boolean>, cible: StyleVerrouille["visage"]["peauCible"] = null): FournisseurFacecam {
  return {
    // Le reste du fournisseur (« Arrêter » compris) est gardé tel quel.
    ...f,
    async soumettre(route, demande) {
      // Tout doute : la demande part telle quelle.
      if (route !== "image" || demande.parametres?.etape !== "cadrage" || !(await allume().catch(() => false)) || !(await capable().catch(() => false))) return f.soumettre(route, demande);
      return f.soumettre(route, { ...demande, parametres: { ...demande.parametres, bilanImage: true } });
    },
    async suivre(route, idTravail) {
      const r = await f.suivre(route, idTravail);
      if (!cible || r.statut !== "termine") return r;
      const controles = (r.resultat as { controles?: { bilanImage?: MesuresBilanImage } } | undefined)?.controles;
      if (!controles?.bilanImage) return r;
      return { ...r, resultat: { ...r.resultat, controles: { ...controles, bilanImage: { ...controles.bilanImage, peauCible: { L: cible.L, a: cible.a, b: cible.b } } } } };
    },
  };
}

const ETATS: Record<CouleurImage, EtatControle> = { vert: "reussi", orange: "averti", rouge: "rate", "non-verifie": "non-fait" };
const horloge = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Passages où une carte couvre l'image : le visage n'y est ni attendu ni jugé. */
function couverts(base: EtatHabillage["base"] | undefined): Passage[] {
  return [...(base?.supplements?.cartesPleinEcran ?? []), ...(base?.supplementsMiseEnPage?.misesEnPage ?? [])];
}

function nettete(m: MesuresBilanImage["nettete"], caches: Passage[]): { pertePct: number; pireSec: number } | null {
  if (!m?.instants) return m ?? null;
  const vus = m.instants.filter((i) => !caches.some((c) => i.sec >= c.debutSec && i.sec < c.finSec));
  if (vus.length === m.instants.length) return m;
  if (vus.length < 3) return null;
  const tri = vus.map((i) => i.pertePct).sort((a, b) => a - b);
  const milieu = Math.floor(tri.length / 2);
  return { pertePct: tri.length % 2 ? tri[milieu] : (tri[milieu - 1] + tri[milieu]) / 2, pireSec: vus.reduce((a, b) => (b.pertePct > a.pertePct ? b : a)).sec };
}

const recouvrement = (a: Passage, liste: Passage[]) => liste.reduce((s, c) => s + Math.max(0, Math.min(a.finSec, c.finSec) - Math.max(a.debutSec, c.debutSec)), 0);

function presence(m: MesuresBilanImage["presence"], caches: Passage[]): { pct: number; pireSec: number } | null {
  if (!m?.absences || !m.dureeSec || !caches.length) return m ?? null;
  const duree = m.dureeSec - recouvrement({ debutSec: 0, finSec: m.dureeSec }, caches);
  if (duree <= 0) return null;
  const vues = m.absences.map((a) => ({ debutSec: a.debutSec, reste: a.finSec - a.debutSec - recouvrement(a, caches) })).filter((a) => a.reste > 1e-3);
  const absent = vues.reduce((s, a) => s + a.reste, 0);
  return { pct: Math.round((1000 * (duree - absent)) / duree) / 10, pireSec: vues.length ? vues.reduce((a, b) => (b.reste > a.reste ? b : a)).debutSec : 0 };
}

/** Un élément posé sur le visage (relevé gardé par la chaîne) ou les sous-titres dessus (`releverSousTitres`). */
function texteSurLeVisage(etat: EtatChaine): LigneControle | null {
  const sousTitres = etat.sousTitresSurVisage ?? [];
  if (!etat.visageCache?.length && !sousTitres.length) return null;
  const defauts = mesurer({ elements: elementsDeLaChaine(etat, {}).elements, visageCache: etat.visageCache ?? [], format: null }).filter((d) => d.defaut === "visage-couvert");
  // Le message parle de l'élément : le moment montré est le sien, les sous-titres seulement à défaut.
  const instants = (defauts.length ? defauts.map((d) => d.instantSec) : sousTitres).filter((t) => t > 0);
  // Élément relevé : la même phrase que l'alerte de la chaîne, elle n'est dite qu'une fois.
  const message = defauts.length ? "Un élément cache votre visage." : "Les sous-titres passent sur votre visage.";
  return { cle: "texte-visage", ratio: "9:16", etat: "rate", message, fichierLu: "piste-montee", mesure: defauts.length + sousTitres.length, ...(instants.length ? { instantSec: Math.min(...instants) } : {}) };
}

/**
 * La piste du visage relue pour les sous-titres du 9:16 (`controleVertical`). Seulement avec les mesures de l'image
 * (`facecam.bilanImage`) ; piste absente ou illisible : rien n'est affirmé.
 */
export async function releverSousTitres(etat: EtatChaine, o: { sousTitres: boolean; lire?: (cle: string) => Promise<unknown> }): Promise<void> {
  delete etat.sousTitresSurVisage;
  const mesures = (etat.travaux.cadrage?.resultat as { controles?: { bilanImage?: unknown } } | undefined)?.controles?.bilanImage;
  const cle = (etat.travaux.visages?.resultat as { pisteVisageCle?: string } | undefined)?.pisteVisageCle;
  if (!mesures || !o.sousTitres || !cle || !o.lire) return;
  const piste = (await o.lire(cle).catch(() => null)) as PisteVisage | null | undefined;
  const instants = (controleVertical(etat, piste, { sousTitres: true })?.defauts ?? []).filter((d) => d.type === "sous-titres-sur-visage").map((d) => +((d.debutSec + d.finSec) / 2).toFixed(3));
  if (instants.length) etat.sousTitresSurVisage = instants;
}

export function lignesBilanImage(etat: EtatChaine): LigneControle[] {
  const lignes: LigneControle[] = [];
  const retoucheSautee = !!(etat.travaux.passe?.resultat as { retoucheSautee?: unknown } | undefined)?.retoucheSautee;
  for (const ratio of Object.keys(DIMENSIONS_FACECAM) as RatioFacecam[]) {
    const travail = ratio === "9:16" ? etat.travaux.cadrage : etat.declinaisons?.cadrages[ratio];
    if (travail?.statut !== "termine") continue;
    const controles = (travail.resultat as { controles?: { visage?: { peauLab?: number[] }; bilanImage?: MesuresBilanImage } } | undefined)?.controles;
    const mesures = controles?.bilanImage;
    if (!mesures) continue;
    const habillage = ratio === "9:16" ? etat.habillage : etat.declinaisons?.habillages?.[ratio];
    const caches = couverts(habillage?.base);
    const ajouter = (cle: string, couleur: CouleurImage, message: string, mesure?: number, instantSec?: number) =>
      lignes.push({ cle, ratio, etat: ETATS[couleur], message, fichierLu: "piste-montee", ...(mesure !== undefined ? { mesure } : {}), ...(instantSec !== undefined ? { instantSec } : {}) });

    // Sans teint visé, aucun avis : les alertes de clarté existent déjà.
    const cible = mesures.peauCible;
    if (cible) {
      const peau = controles.visage?.peauLab;
      if (!peau || peau.length !== 3) ajouter("peau", "non-verifie", "Teint du visage : non vérifié.");
      else {
        const ecart = Math.round(100 * ecartE00([cible.L, cible.a, cible.b], [peau[0], peau[1], peau[2]])) / 100;
        const couleur = couleurPeau(ecart);
        ajouter("peau", couleur, couleur === "vert" ? "Teint du visage comme d'habitude." : peau[0] > cible.L + 1 ? "Visage plus clair que d'habitude." : peau[0] < cible.L - 1 ? "Visage plus sombre que d'habitude." : "Teint du visage différent de d'habitude.", ecart);
      }
    }

    if (mesures.nettete !== undefined) {
      const n = nettete(mesures.nettete, caches);
      const couleur = n ? couleurPerte(n.pertePct) : "non-verifie";
      if (!n) ajouter("nettete-visage", couleur, "Netteté du visage : non vérifiée.");
      else if (couleur === "vert") ajouter("nettete-visage", couleur, "Visage net.", n.pertePct);
      else ajouter("nettete-visage", couleur, `Visage un peu flou à ${horloge(n.pireSec)}. Dites au monteur : reste en plan large ici.`, n.pertePct, n.pireSec);
    }

    if (mesures.presence !== undefined) {
      const p = presence(mesures.presence, caches);
      const couleur = p ? couleurPresence(p.pct) : "non-verifie";
      if (!p) ajouter("visage-present", couleur, "Présence du visage : non vérifiée.");
      else if (couleur === "vert") ajouter("visage-present", couleur, "Visage bien présent.", p.pct);
      else ajouter("visage-present", couleur, `On ne voit pas votre visage à ${horloge(p.pireSec)}.`, p.pct, p.pireSec);
    }

    const surLeVisage = ratio === "9:16" ? texteSurLeVisage(etat) : null;
    if (surLeVisage) lignes.push(surLeVisage);

    if (retoucheSautee) ajouter("retouche-visage", "orange", "Retouche du visage non appliquée.");
  }
  return lignes;
}
