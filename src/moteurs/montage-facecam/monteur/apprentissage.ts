/**
 * X-34 : « à retenir pour la suite ? ». PUR, sans Claude : on compte ce qui a été choisi ou demandé sur les dernières
 * vidéos. Rien n'est écrit ici : une règle n'est qu'une proposition.
 */
import { instantDans, motCite } from "@/briques/monteur/ancrage";
import { optionsPayantesDemandees } from "@/briques/options-payantes/monteur";
import { phraseReglages, type CleReglage, type ReglagesEcran } from "@/domaine/reglages-facecam-ecran";
import type { Id } from "@/domaine/types";
import { trierDemande } from "./interdits";

export type RegleApprise =
  | { id: string; sorte: "reglage"; champ: CleReglage; valeur: ReglagesEcran; phrase: string; vues: number }
  | { id: string; sorte: "habitude"; texte: string; phrase: string; vues: number };
export interface VideoCorrigee {
  videoId: Id;
  le: string;
  valeurs: ReglagesEcran;
  choisis: readonly CleReglage[];
  demandes: readonly string[];
}
export const APPRENTISSAGE = Object.freeze({ videosLues: 8, fois: 2, reglesMax: 3 });

const normaliser = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9%]+/g, " ").trim();
/** Ce qui ne vaut que pour la vidéo regardée (un moment, un élément posé), ou un ordre au studio lui-même. */
const PROPRE_A_LA_VIDEO = /\b(?:cette|ces|ce|cet|la|les) (?:cartes?|passages?|phrases?|plans?|moments?)\b|\b(?:cartes?|passages?|moments?|ici|la ou|quand je|au debut|a la fin|version|annule|retiens|oublie)\b/;
/** Un endroit de la vidéo regardée, ou une réponse qui ne veut rien dire hors de son échange. */
const PASSAGE_OU_REPONSE = /\b(?:debut|milieu|intro|conclusion|hesitations?)\b|\bla fin\b|\bavant$|^(?:oui|non|ok|encore|refais|recommence)\b/;

/** Une demande ne devient générale que si rien en elle n'appartient à une seule vidéo. */
export function demandeGenerale(demande: string): boolean {
  const tri = trierDemande(demande);
  if (tri.refus.length || tri.ajustes.length) return false;
  if (instantDans(demande) !== null || motCite(demande) !== null || /\d/.test(demande)) return false;
  // Une majuscule après le premier mot : un nom propre à cette vidéo.
  if (demande.trim().split(/\s+/).slice(1).some((m) => /^[«"(]?\p{Lu}/u.test(m))) return false;
  if (optionsPayantesDemandees(demande).length) return false;
  const texte = normaliser(demande);
  return !PROPRE_A_LA_VIDEO.test(texte) && !PASSAGE_OU_REPONSE.test(texte);
}

const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const surDernieres = (n: number, total: number) => `sur ${n} de vos ${total} dernières vidéos.`;

export function reglesProposees(x: { videos: readonly VideoCorrigee[]; courant: ReglagesEcran; ouverts: readonly CleReglage[]; refusees: readonly string[]; habitudes: readonly string[] }): RegleApprise[] {
  const videos = [...x.videos].sort((a, b) => b.le.localeCompare(a.le)).slice(0, APPRENTISSAGE.videosLues);
  const reglages = new Map<string, { champ: CleReglage; valeur: ReglagesEcran; vues: number }>();
  const demandes = new Map<string, { texte: string; vues: number }>();
  for (const v of videos) {
    for (const champ of v.choisis) {
      const choisi = v.valeurs[champ as keyof ReglagesEcran];
      if (choisi === undefined || !x.ouverts.includes(champ) || JSON.stringify(choisi) === JSON.stringify(x.courant[champ as keyof ReglagesEcran])) continue;
      const id = `reglage:${champ}:${JSON.stringify(choisi)}`;
      reglages.set(id, { champ, valeur: { [champ]: choisi }, vues: (reglages.get(id)?.vues ?? 0) + 1 });
    }
    // Une demande répétée dans la même vidéo ne compte qu'une fois.
    for (const [cle, texte] of new Map(v.demandes.filter(demandeGenerale).map((d) => [normaliser(d), d.trim()]))) {
      const deja = demandes.get(cle);
      demandes.set(cle, { texte: deja?.texte ?? texte, vues: (deja?.vues ?? 0) + 1 });
    }
  }
  const enVigueur = new Set(x.habitudes.map(normaliser));
  const regles: RegleApprise[] = [
    ...[...reglages].map(([id, r]): RegleApprise => ({ id, sorte: "reglage", ...r, phrase: `${majuscule(phraseReglages(r.valeur))} — choisi ${surDernieres(r.vues, videos.length)}` })),
    ...[...demandes]
      .filter(([cle]) => cle && !enVigueur.has(cle))
      .map(([cle, d]): RegleApprise => ({ id: `habitude:${cle}`, sorte: "habitude", ...d, phrase: `« ${d.texte} » — demandé ${surDernieres(d.vues, videos.length)}` })),
  ];
  // Le tri est stable : à compte égal, les réglages restent devant les habitudes.
  return regles
    .filter((r) => r.vues >= APPRENTISSAGE.fois && !x.refusees.includes(r.id))
    .sort((a, b) => b.vues - a.vues)
    .slice(0, APPRENTISSAGE.reglesMax);
}
