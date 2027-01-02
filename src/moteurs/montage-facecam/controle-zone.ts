/**
 * CONTRÔLE DU 9:16 (fiche C-14), accroche `apresHabillage`. Signale un texte posé sous les boutons des réseaux ; ne
 * déplace rien et ne retient jamais la vidéo. Éteint tant que la commande n'a pas figé `entrees.facecamZoneTexte: 1`.
 * `chaine.ts` n'est importé que pour ses types : il importe les accroches, qui importent ce fichier.
 */
import { controlerFormat, plans916PourControle } from "@/briques/formats-facecam";
import type { PisteVisage } from "@/briques/realisation";
import { zoneTexte } from "@/reseaux/zone-texte";
import type { ContexteAccroche } from "./accroches";
import type { EtatChaine } from "./chaine";

/** Dimensions de la prise : la piste, sinon les travaux (même repli que `dimensionsSource` de la chaîne). */
function source(etat: EtatChaine, piste: PisteVisage | null): { largeur: number; hauteur: number } {
  for (const r of [piste, etat.travaux.visages?.resultat, etat.travaux.transcrire?.resultat] as ({ largeurSource?: unknown; hauteurSource?: unknown } | null | undefined)[]) {
    const largeur = Number(r?.largeurSource);
    const hauteur = Number(r?.hauteurSource);
    if (largeur > 0 && hauteur > 0) return { largeur, hauteur };
  }
  return { largeur: 3840, hauteur: 2160 };
}

export async function controlerVertical({ etat, commande, deps }: ContexteAccroche): Promise<"continuer"> {
  const { habillage, plans } = etat;
  if ((commande.entrees as { facecamZoneTexte?: unknown } | undefined)?.facecamZoneTexte !== 1) return "continuer";
  // Multicaméra : position du visage inconnue.
  if (!plans?.length || !habillage?.sortie || habillage.abandonne || etat.multicamera?.piste) return "continuer";
  try {
    const cle = (etat.travaux.visages?.resultat as { pisteVisageCle?: string } | undefined)?.pisteVisageCle;
    const lue = cle ? ((await deps.lireJsonGz?.(cle).catch(() => null)) as PisteVisage | null | undefined) : null;
    const piste = lue?.largeurSource && lue.hauteurSource ? lue : null;
    const { segments, supplements, supplementsMiseEnPage } = habillage.base;
    const partages = supplements?.ecransPartages ?? [];
    const centrePct = supplements?.positionSousTitresPct;
    const sousTitres = commande.briques["sous-titres"] !== false && segments.length > 0 && centrePct !== undefined;
    const z = zoneTexte("9:16");
    const controle = controlerFormat({
      ratio: "9:16",
      plans: plans916PourControle(plans, source(etat, piste), piste),
      zone: { haut: z.haut / 100, droite: z.droite / 100, bas: z.bas / 100, gauche: z.gauche / 100 },
      ...(sousTitres ? { sousTitres: { centrePct, jonctions: [...partages.flatMap((p) => (p.ligne ? [{ debutSec: p.debutSec, finSec: p.finSec, centrePct: p.ligne.centrePct }] : [])), ...(supplements?.lignesSousTitres ?? [])] } } : {}),
      ...(supplements?.lignesSousTitres ? { placement: true } : {}),
      ecransPartages: partages.map((p) => ({ debutSec: p.debutSec, finSec: p.finSec, placement: { sourceY: p.sourceY } })),
      // Personne sur un côté ou en vignette : le contrôle ne sait pas la juger, comme un plein écran.
      cartesPleinEcran: [...(supplements?.cartesPleinEcran ?? []), ...(supplementsMiseEnPage?.misesEnPage ?? [])],
    });
    const { alertes } = habillage.sortie;
    for (const a of controle.alertes) if (!alertes.some((x) => x.message === a.message)) alertes.push(a);
  } catch (e) {
    console.warn("[facecam] contrôle du 9:16 impossible :", e instanceof Error ? e.message : e);
  }
  return "continuer";
}
