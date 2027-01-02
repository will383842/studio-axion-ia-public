/**
 * B-11a : UN SON LÉGER DE LA PRISE, rangé à côté de la transcription, pour écouter tout de suite un passage à vérifier. PUR.
 * Enveloppe du fournisseur : seule la demande `/transcrire` de la transcription reçoit un dépôt de plus.
 */
import type { DemandeFacecam, FournisseurFacecam, RouteFacecam } from "@/fournisseurs/facecam";

export const NOM_SON_LEGER = "son-leger.m4a";

/** Même dossier et même suffixe d'essai que la transcription ; `null` pour toute autre clé (réécoute comprise). */
export function cleSonLeger(cleTranscription: string): string | null {
  const m = /^(.+\/)transcription([^/]*)\.json\.gz$/.exec(cleTranscription);
  return m ? `${m[1]}${NOM_SON_LEGER.replace(".m4a", `${m[2]}.m4a`)}` : null;
}

type Annuler = (...args: unknown[]) => unknown;

export function facecamAvecSonLeger(f: FournisseurFacecam, o: { allume: boolean; urlDepot?: (cle: string, mime: string) => Promise<string> }): FournisseurFacecam {
  const { allume, urlDepot } = o;
  if (!allume || !urlDepot) return f;
  const avecSon = async (route: RouteFacecam, demande: DemandeFacecam): Promise<DemandeFacecam> => {
    const cles = demande.parametres?.cles as Record<string, string> | undefined;
    const cle = route === "transcrire" && cles?.transcription ? cleSonLeger(cles.transcription) : null;
    if (!cle) return demande;
    // Dépôt impossible à signer : la transcription part sans son léger.
    const adresse = await urlDepot(cle, "audio/mp4").catch(() => null);
    if (!adresse) return demande;
    return { ...demande, depots: { ...demande.depots, sonLeger: adresse }, parametres: { ...demande.parametres, cles: { ...cles, sonLeger: cle } } };
  };
  const annuler = (f as FournisseurFacecam & { annuler?: Annuler }).annuler;
  const enveloppe: FournisseurFacecam = {
    id: f.id,
    mode: f.mode,
    soumettre: async (route, demande) => f.soumettre(route, await avecSon(route, demande)),
    suivre: (route, idTravail) => f.suivre(route, idTravail),
  };
  return annuler ? Object.assign(enveloppe, { annuler: annuler.bind(f) }) : enveloppe;
}
