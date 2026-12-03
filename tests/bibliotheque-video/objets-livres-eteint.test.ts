/**
 * C9-42-b : statut des objets au catalogue. Un objet LIVRÉ ne suffit pas à sortir sa ligne de `prevu` : `eteint` veut
 * dire « livré, branché, consommé par la déclaration d'un générateur » (cf. `accroche.script`, resté `prevu` :
 * « aucune déclaration de générateur ne la consomme »). Ce test lit les deux sur le dépôt — les pièces du registre
 * (filet C9-42a) et les déclarations des générateurs (garde N-01a) — et exige que chaque ligne `objet.*` dise
 * exactement ce que ces deux sources permettent. Test seul : rien n'est allumé, aucun profil ne bouge.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { CAPACITES_OBJET } from "@/briques/motion/petits-objets/contrat";
import { CATALOGUE_CAPACITES, ID } from "@/briques/bibliotheque-video/catalogue";
import { LIGNES_OBJETS } from "@/briques/bibliotheque-video/catalogue/objets";
import { briquesDuMoteur } from "@/briques/bibliotheque-video/facade";
import { porteCapacite } from "@/briques/bibliotheque-video/moteur";
import { PROFILS_DU_CODE, profilNeutre } from "@/briques/bibliotheque-video/profils";
import { VERSION_BIBLIOTHEQUE } from "@/briques/bibliotheque-video/version";
import { DECLARATIONS } from "@/generateurs/declaration";
import type { EntreeBibliotheque, IdCapacite, ProfilVideo, RegleProfilCapacite } from "@/briques/bibliotheque-video/types";

const DOSSIER = join(process.cwd(), "src/briques/motion/petits-objets");

interface Piece {
  id: string;
  capacite: string;
}

/** Recopié de `objets-livres.test.ts` (C9-42a) : même balayage, même forme de définition. */
function ressembleADefinition(v: unknown): v is Piece {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.id === "string" && o.id.startsWith("objet-") &&
    typeof o.capacite === "string" && o.capacite.startsWith("objet.") &&
    typeof o.valider === "function" && typeof o.Rendu === "function"
  );
}

async function piecesLivrees(): Promise<Piece[]> {
  const vues = new Set<unknown>();
  for (const f of readdirSync(DOSSIER).filter((n) => n.endsWith(".tsx")).sort()) {
    const mod = (await import(`@/briques/motion/petits-objets/${f.replace(/\.tsx$/, "")}`)) as Record<string, unknown>;
    for (const v of Object.values(mod)) if (ressembleADefinition(v)) vues.add(v);
  }
  return [...vues] as Piece[];
}

/** Entrée bibliothèque qui permet les capacités données (recopié de `liaison-facade.test.ts`, pas d'import croisé). */
function entree(capacites: Partial<Record<string, RegleProfilCapacite>> = {}, verrous: string[] = []): EntreeBibliotheque {
  const base = profilNeutre("format-essai");
  const profil: ProfilVideo = { ...base, capacites: capacites as ProfilVideo["capacites"], verrous };
  return { version: VERSION_BIBLIOTHEQUE, profil, recents: [], graine: "G", figeeLe: "2026-11-16" };
}

/** Une déclaration de générateur consomme-t-elle cette capacité ? Exactement ce que la garde N-01a exige. */
function consommee(id: IdCapacite): boolean {
  const e = entree({ [id]: { permis: true } });
  return Object.keys(DECLARATIONS).some((formatId) => {
    const r = briquesDuMoteur(formatId, { bibliothequeVideo: e });
    return r.bibliotheque && r.permises.includes(id);
  });
}

/** Ce que le dépôt permet : `eteint` exige une pièce LIVRÉE et une déclaration qui consomme ; sinon `prevu`. */
function etatAttendu(id: IdCapacite, pieces: readonly Piece[]): "eteint" | "prevu" {
  const livre = pieces.some((p) => p.capacite === id);
  return livre && consommee(id) ? "eteint" : "prevu";
}

describe("C9-42-b : statut des objets au catalogue", () => {
  let pieces: Piece[] = [];
  beforeAll(async () => {
    pieces = await piecesLivrees();
  });

  it("les 12 lignes : CAPACITES_OBJET, chantier 9, décision D3 § C, jamais prod/coulisse/absent/demande", () => {
    expect(LIGNES_OBJETS.map((l) => l.id).sort()).toEqual([...CAPACITES_OBJET].sort());
    expect(LIGNES_OBJETS.every((l) => l.chantier === "9" && l.decision === "D3 § C")).toBe(true);
    expect(LIGNES_OBJETS.every((l) => ["prevu", "eteint"].includes(l.etat))).toBe(true);
    expect(LIGNES_OBJETS.find((l) => l.id === ID.objetEmoji)?.note).toBe("attend W-K / W-14");
  });

  it("chaque ligne dit ce que le dépôt permet : livré + consommé → eteint, sinon prevu", () => {
    for (const l of LIGNES_OBJETS) {
      const detail = `${l.id} : livré=${pieces.some((p) => p.capacite === l.id)} consommé=${consommee(l.id as IdCapacite)}`;
      expect(l.etat, detail).toBe(etatAttendu(l.id as IdCapacite, pieces));
    }
  });

  it("les lignes `eteint` sont exactement celles qu'une déclaration consomme (aucune liste écrite à la main)", () => {
    const eteintes = LIGNES_OBJETS.filter((l) => l.etat === "eteint").map((l) => l.id as IdCapacite).sort();
    const consommees = CAPACITES_OBJET.filter((c) => pieces.some((p) => p.capacite === c) && consommee(c)).sort();
    expect(eteintes).toEqual(consommees);
    expect(consommees.length).toBe(3); // le tableau animé : chiffre, étape, marque
  });

  it("la garde mord : un objet livré sans déclaration reste prevu, un objet sans pièce aussi", () => {
    const sansDeclaration = CAPACITES_OBJET.filter((c) => pieces.some((p) => p.capacite === c) && !consommee(c));
    expect(sansDeclaration.length).toBe(8);
    for (const c of sansDeclaration) expect(LIGNES_OBJETS.find((l) => l.id === c)?.etat, c).toBe("prevu");
    expect(pieces.some((p) => p.capacite === ID.objetEmoji)).toBe(false);
    expect(LIGNES_OBJETS.find((l) => l.id === ID.objetEmoji)?.etat).toBe("prevu");
    // contrôle positif : la même lecture donne `eteint` pour une capacité livrée ET consommée
    expect(etatAttendu(ID.objetChiffre as IdCapacite, pieces)).toBe("eteint");
  });

  it("rien n'est allumé : aucun profil ne permet une capacité objet, sauf les 3 du tableau animé", () => {
    const TROIS = [ID.objetChiffre, ID.objetEtape, ID.objetMarque];
    for (const p of [...Object.values(PROFILS_DU_CODE), profilNeutre("podcast")]) {
      for (const id of CAPACITES_OBJET) {
        expect(p.capacites[id]?.permis === true, `${p.id} ${id}`).toBe(p.id === "tableau-anime/1" && TROIS.includes(id));
      }
    }
  });

  it("porte fermée : sans entrée, ou avec un profil sans liste, rien d'objet n'est permis", () => {
    for (const id of CAPACITES_OBJET) {
      expect(porteCapacite({}, id)).toEqual({ bibliotheque: false });
      const r = porteCapacite({ bibliothequeVideo: entree() }, id);
      expect(r.bibliotheque === true ? r.permis : false).toBe(false);
    }
  });

  it("les 12 lignes sont au catalogue, une seule fois, dans l'ordre du fichier", () => {
    for (const l of LIGNES_OBJETS) expect(CATALOGUE_CAPACITES.filter((x) => x.id === l.id)).toHaveLength(1);
    expect(LIGNES_OBJETS.map((l) => l.id)).toEqual(CATALOGUE_CAPACITES.filter((l) => l.id.startsWith("objet.")).map((l) => l.id));
  });

  it("constat (journal) : capacité → pièces | déclaration | état", () => {
    const table: Record<string, string> = {};
    for (const c of CAPACITES_OBJET) {
      const n = pieces.filter((p) => p.capacite === c).length;
      table[c] = `${n}|${consommee(c) ? "consommee" : "sans"}|${LIGNES_OBJETS.find((l) => l.id === c)?.etat}`;
    }
    console.log("OBJET_PIECES_DECLARATION_ETAT", JSON.stringify(table));
    expect(Object.keys(table).length).toBe(CAPACITES_OBJET.length);
  });
});
