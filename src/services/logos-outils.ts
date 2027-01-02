/** D-12 : la table des logos permis, lue au lancement et à chaque retouche. D-12b : un Oui ou un Non pour chaque logo. */
import "server-only";
import { createHash } from "node:crypto";
import { controlerEntreeLogo, MANIFESTE_LOGOS } from "@/briques/motion/logos-outils/manifeste";
import { type DecisionLogo, formeEmpreinte, lireDecisions, logoPermis } from "@/briques/motion/logos-outils/permis";
import type { DessinLogo } from "@/briques/motion/logos-outils/types";
import { dessinLogoOutil, LOGO_DES_OUTILS } from "@/briques/sous-titres/logos-des-outils";
import { NOMS_OUTILS } from "@/briques/sous-titres/noms-outils";
import { ErreurStudio, journaliser, maintenant, sousVerrou } from "./_commun";
import { exigerSession } from "./auth";
import { lireReglageFacecam, ecrireReglageFacecam } from "./reglages-facecam";

export type EtatLogo = "deja-accepte" | "accepte" | "refuse" | "a-valider" | "conditions-inconnues" | "interdit" | "dessin-change";
export interface VueLogo {
  outil: string;
  nom: string;
  dessin: DessinLogo;
  empreinte: string;
  etat: EtatLogo;
  page?: string;
  conditions?: string;
  le?: string;
}

const CLE = "logosOutils.decisions";

/** La seule lecture d'un logo (dessin, empreinte, entrée du manifeste, verdict). `null` : outil sans dessin. */
function lireLogo(outil: string, decisions: readonly DecisionLogo[]) {
  const dessin = dessinLogoOutil(outil);
  if (!dessin) return null;
  const empreinte = createHash("sha256").update(formeEmpreinte(dessin)).digest("hex");
  const entree = MANIFESTE_LOGOS.find((e) => e.outil === outil);
  const fautes = entree ? controlerEntreeLogo(entree) : [];
  const verdict = logoPermis({ outil, dessin, empreinte, entree, fautes, decisions, dejaAcceptes: Object.keys(LOGO_DES_OUTILS) });
  return { dessin, empreinte, entree: fautes.length ? undefined : entree, verdict };
}

/** La liste brute, `null` si une seule ligne est illisible : elle peut être un « non ». */
async function listeLisible(): Promise<unknown[] | null> {
  const brut = await lireReglageFacecam(CLE);
  return !Array.isArray(brut) || brut.some((x) => !lireDecisions([x]).length) ? null : brut;
}

/** Réglage `logosOutils.actif` éteint, décisions illisibles ou panne : `{}` (aucun logo, jamais un blocage). */
export async function tableLogosPermis(): Promise<Record<string, DessinLogo>> {
  try {
    if ((await lireReglageFacecam<boolean>("logosOutils.actif")) !== true) return {};
    // Une décision illisible peut être un « non » : aucun logo plutôt qu'un logo refusé.
    const brut = await listeLisible();
    if (!brut) return {};
    const decisions = lireDecisions(brut);
    const table: Record<string, DessinLogo> = {};
    for (const { id } of NOMS_OUTILS) {
      const logo = lireLogo(id, decisions);
      if (logo?.verdict.ok) table[id] = logo.dessin;
    }
    return table;
  } catch {
    return {};
  }
}

const ILLISIBLE = "La liste de vos accords est illisible : rien n'a été écrit.";
const ORDRE_ETATS: readonly EtatLogo[] = ["a-valider", "dessin-change", "deja-accepte", "accepte", "refuse", "conditions-inconnues", "interdit"];

async function listeOuRefus(): Promise<unknown[]> {
  const brut = await listeLisible();
  if (brut) return brut;
  await journaliser("logo", "Liste des accords de logos illisible").catch(() => undefined);
  throw new ErreurStudio("LOGOS_ILLISIBLES", ILLISIBLE);
}

function vues(decisions: readonly DecisionLogo[]): VueLogo[] {
  const liste: VueLogo[] = [];
  for (const { id, affiche } of NOMS_OUTILS) {
    const logo = lireLogo(id, decisions);
    if (!logo) continue;
    const decision = decisions.find((d) => d.outil === id);
    const v = logo.verdict;
    const etat: EtatLogo = v.ok
      ? decision
        ? "accepte"
        : "deja-accepte"
      : v.raison === "refuse"
        ? "refuse"
        : v.raison === "a-valider"
          ? "a-valider"
          : v.raison === "empreinte-changee"
            ? "dessin-change"
            : v.raison === "conditions-interdites"
              ? "interdit"
              : "conditions-inconnues";
    const page = logo.entree?.adresseCharte;
    liste.push({
      outil: id,
      nom: affiche,
      dessin: logo.dessin,
      empreinte: logo.empreinte,
      etat,
      ...(page?.startsWith("https://") ? { page } : {}),
      ...(logo.entree ? { conditions: logo.entree.reglesCharte } : {}),
      // La date d'un accord, ou d'un refus donné alors que les conditions ne sont pas relevées.
      ...(decision && (v.ok || decision.decision === "non") ? { le: decision.le } : {}),
    });
  }
  return liste.sort((a, b) => ORDRE_ETATS.indexOf(a.etat) - ORDRE_ETATS.indexOf(b.etat));
}

/** Réglage allumé : les outils dont le logo attend une réponse (pour le compte rendu). Éteint, illisible ou panne : aucun. */
export async function logosAValider(): Promise<string[]> {
  try {
    if ((await lireReglageFacecam<boolean>("logosOutils.actif")) !== true) return [];
    const brut = await listeLisible();
    if (!brut) return [];
    const decisions = lireDecisions(brut);
    return NOMS_OUTILS.filter(({ id }) => {
      const v = lireLogo(id, decisions)?.verdict;
      return !!v && !v.ok && v.raison === "a-valider";
    }).map((o) => o.id);
  } catch {
    return [];
  }
}

export async function listerLogos(): Promise<VueLogo[]> {
  await exigerSession();
  return vues(lireDecisions(await listeOuRefus()));
}

export async function deciderLogo(outil: string, empreinte: string, decision: "oui" | "non"): Promise<VueLogo[]> {
  await exigerSession();
  if (decision !== "oui" && decision !== "non") throw new ErreurStudio("LOGO_DECISION", "Répondez par oui ou par non.");
  const nom = NOMS_OUTILS.find((o) => o.id === outil)?.affiche;
  const logo = nom ? lireLogo(outil, []) : null;
  if (!nom || !logo) throw new ErreurStudio("LOGO_INCONNU", "Ce logo n'existe pas.");
  if (logo.empreinte !== empreinte) throw new ErreurStudio("LOGO_CHANGE", "Ce logo a changé, rechargez la liste.");
  // Même si l'écran n'offre pas le bouton : pas de « oui » sans conditions relevées et permissives.
  if (decision === "oui" && (!logo.entree || logo.entree.statut === "interdit" || logo.entree.statut === "texte-seul")) {
    throw new ErreurStudio("LOGO_CONDITIONS", "Les conditions de cette marque ne permettent pas encore de l'accepter.");
  }
  return sousVerrou(async () => {
    // On AJOUTE : l'historique est la preuve.
    const liste = [...(await listeOuRefus()), { outil, empreinte, decision, le: maintenant(), auteur: "proprietaire" }];
    await ecrireReglageFacecam(CLE, liste);
    await journaliser("logo", `Logo ${nom} : ${decision}`);
    return vues(lireDecisions(liste));
  });
}
