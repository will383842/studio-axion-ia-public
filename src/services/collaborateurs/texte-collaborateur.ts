/**
 * TEXTE ET LIEN DU POST D'UN COLLABORATEUR (fiche G4) : un texte court par réseau, au vouvoiement, fidèle à la page, dont
 * le lien est AJOUTÉ PAR LE CODE (jamais écrit par le modèle) : à la fin pour LinkedIn et Facebook ; pour Instagram,
 * l'adresse en clair à la fin (non cliquable). Le corps vient d'un appel injecté (Claude, 2 essais au plus, jamais appelé
 * d'ici) ; chaque réponse est contrôlée, sinon le texte déterministe sert de repli. Ne lève jamais.
 * Source : prénom, genre, lieu, secteurs et, s'il existe, l'extrait de la présentation publiée ; rien d'autre.
 */
import "server-only";
import { analyserCharte } from "@/domaine/ecriture-post/charte-voix";
import { lieuPublic } from "@/domaine/collaborateurs/lieu";
import { expressionsBannieDans } from "@/domaine/controles-visuel/texte";
import { contientPrix } from "@/domaine/epingles/prix";
import { memeValeur, nombresAffirmes } from "@/domaine/nombres-fr";
import type { IdReseau } from "@/domaine/types";
import { motsInterditsEnvoiZernio } from "@/fournisseurs/publication/mots-interdits-envoi";
import { obtenirReseau } from "@/reseaux";
import type { CollaborateurDuSite } from "./collaborateurs-du-site";

export const ESSAIS_TEXTE_COLLABORATEUR = 2;
export type SourceTexte = CollaborateurDuSite & { extrait?: string };

export interface OptionsTexteCollaborateur {
  /** Un appel Claude : le CORPS du texte, sans lien. `null` : pas de réponse. Absent : repli seul. */
  appeler?: (source: SourceTexte, reseau: IdReseau, corrections?: string[]) => Promise<string | null>;
}

const INTERDITS: readonly { libelle: string; motif: RegExp }[] = [
  { libelle: "apporteur d'affaires", motif: /apporteur/ },
  { libelle: "commercial", motif: /commerciaux|commerciale?s?\b/ },
  { libelle: "salarié", motif: /salari/ },
  { libelle: "poste", motif: /\bpostes?\b/ },
  { libelle: "objectif", motif: /objectif/ },
  { libelle: "certifié", motif: /certifi/ },
  { libelle: "Qualiopi", motif: /qualiopi/ },
  { libelle: "LinkedIn", motif: /linkedin/ },
];
const norme = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Libellés des mots que le plan interdit dans ces posts (vocabulaire du métier, certifications, profil LinkedIn). */
export function motsInterditsCollaborateur(texte: string): string[] {
  const n = norme(texte);
  return INTERDITS.filter((i) => i.motif.test(n)).map((i) => i.libelle);
}

const roleDe = (c: SourceTexte) => `${c.genre === "f" ? "collaboratrice" : "collaborateur"} du réseau Axion-IA.com`;
const sansProtocole = (url: string) => url.replace(/^https?:\/\//i, "");

/** Place prise par le lien ajouté ensuite : séparation (2) + adresse. */
const longueurLien = (urlPage: string, reseau: IdReseau) => 2 + (reseau === "instagram" ? sansProtocole(urlPage) : urlPage).length;

/** Liste de problèmes (vide = le corps est utilisable). */
export function controlerCorps(corps: string, c: SourceTexte, reseau: IdReseau): string[] {
  const t = corps.trim();
  const pb: string[] = [];
  if (!t) return ["texte vide"];
  if (/https?:\/\/|www\./i.test(t) || /\b[\p{L}\d-]+\.(?:com|fr|net|org|io)\b/iu.test(t.replace(/Axion-IA\.com/gi, ""))) pb.push("aucun lien : il est ajouté par le code");
  if (!/Axion-IA\.com/.test(t)) pb.push("le texte doit dire « Axion-IA.com »");
  const source = `${c.prenom}\n${c.lieu}\n${lieuPublic(c.lieu)}\n${c.secteurs.join("\n")}\n${c.extrait ?? ""}`;
  const permis = nombresAffirmes(source).map((n) => n.valeur);
  for (const n of nombresAffirmes(t)) if (!permis.some((p) => memeValeur(p, n.valeur))) pb.push(`chiffre absent de la source : ${n.brut}`);
  const a = analyserCharte(t);
  if (a.tutoiement) pb.push("tutoiement");
  pb.push(...a.interdits.map((i) => `interdit : ${i}`));
  pb.push(...motsInterditsEnvoiZernio(t).map((m) => `mot interdit à l'envoi : ${m}`), ...expressionsBannieDans(t).map((m) => `expression bannie : ${m}`));
  pb.push(...motsInterditsCollaborateur(t).map((m) => `interdit du plan : ${m}`));
  if (contientPrix(t)) pb.push("aucun prix");
  if (t.length + longueurLien(c.urlPage, reseau) > obtenirReseau(reseau).legende.longueurMax) pb.push("trop long pour le réseau (place du lien réservée)");
  return pb;
}

/** Texte déterministe : prénom, rôle, lieu, secteurs, extrait ; coupé si besoin pour laisser la place au lien. */
export function corpsDeterministe(c: SourceTexte, reseau: IdReseau): string {
  const lieu = lieuPublic(c.lieu);
  const lignes = [`Axion-IA.com accueille ${c.prenom.trim()}, ${roleDe(c)}${lieu ? ` ${lieu}` : ""}.`];
  if (c.secteurs.length) lignes.push(`Secteurs : ${c.secteurs.join(", ")}.`);
  if (c.extrait?.trim()) lignes.push(c.extrait.trim());
  lignes.push(`Découvrez la page de ${c.prenom.trim()} sur Axion-IA.com.`);
  const max = obtenirReseau(reseau).legende.longueurMax - Math.max(200, longueurLien(c.urlPage, reseau));
  let corps = lignes[0];
  for (const l of lignes.slice(1)) {
    if (`${corps}\n\n${l}`.length > max) break;
    corps = `${corps}\n\n${l}`;
  }
  return corps;
}

/** Le lien ajouté PAR LE CODE, à la fin : https pour LinkedIn et Facebook, adresse en clair pour Instagram. */
export function avecLien(corps: string, urlPage: string, reseau: IdReseau): string {
  return `${corps.trim()}\n\n${reseau === "instagram" ? sansProtocole(urlPage) : urlPage}`;
}

export async function ecrireTexteCollaborateur(c: SourceTexte, reseau: IdReseau, options: OptionsTexteCollaborateur = {}): Promise<{ texte: string; premierCommentaire: string }> {
  let corps: string | null = null;
  if (options.appeler) {
    let corrections: string[] | undefined;
    for (let essai = 1; essai <= ESSAIS_TEXTE_COLLABORATEUR && corps === null; essai++) {
      try {
        const brut = await options.appeler(c, reseau, corrections);
        if (!brut) break;
        const pb = controlerCorps(brut, c, reseau);
        if (pb.length === 0) corps = brut.trim();
        else corrections = pb;
      } catch {
        break;
      }
    }
  }
  let retenu = corps;
  if (retenu === null) {
    // Le repli est contrôlé comme le reste ; sans source autorisée pour les chiffres (secteurs/extrait ne passent pas).
    retenu = corpsDeterministe(c, reseau);
    if (controlerCorps(retenu, { ...c, secteurs: [], extrait: undefined }, reseau).length > 0) retenu = corpsDeterministe({ ...c, secteurs: [], extrait: undefined }, reseau);
  }
  return { texte: avecLien(retenu, c.urlPage, reseau), premierCommentaire: "" };
}
