"use client";

import { creerEntreeStockAction } from "@/app/(studio)/ecrire/stock/actions";
import { Bouton } from "@/components/ui/Bouton";
import type { ElementMenu } from "@/components/ui/Menu";
import { notifier } from "@/components/ui/Toast";
import { RESEAUX_TAXONOMIE } from "@/domaine/taxonomie-contenu";

/**
 * Geste « Mettre en stock » : met un texte de côté dans « Mes textes ».
 * Ne déplace, n'archive et ne supprime jamais la source. La clé de rejeu (source + empreinte du texte) évite le doublon au double clic, et un texte modifié reçoit une nouvelle clé.
 */
/** Empreinte courte (FNV-1a 32 bits) du texte nettoyé : la clé change quand le texte change. */
export function empreinteTexte(texte: string): string {
  let h = 0x811c9dc5;
  for (const c of texte.trim()) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193) >>> 0;
  return h.toString(36);
}

// Pinterest volontairement absent : une épingle ne naît que par l'import.
const RESEAUX_STOCK = RESEAUX_TAXONOMIE.filter((r) => r !== "pinterest");

/** `comptes` (D14, facultatif) : comptes LinkedIn / Facebook visés. Sans eux, le geste est celui d'avant ; avec eux, la clé de rejeu en tient compte. */
export async function mettreEnStock(texte: string, source: string, comptes?: string[]) {
  const avecComptes = comptes?.length ? comptes : undefined;
  return creerEntreeStockAction({
    texte,
    reseaux: RESEAUX_STOCK,
    priorite: "normale",
    ...(avecComptes ? { comptes: avecComptes } : {}),
    cle: `${source}-${empreinteTexte(avecComptes ? `${texte}|${[...avecComptes].sort().join(",")}` : texte)}`,
  });
}

async function lancer(texte: string, cle: string, comptes?: string[]) {
  const r = await mettreEnStock(texte, cle, comptes);
  if (r.ok) notifier.succes("Ajouté à Mes textes");
  else notifier.erreur(r.message);
}

/** Entrée de menu « Mettre en stock » (menu d'une idée, menu d'un script). */
export function elementMettreEnStock(texte: string, cle: string, comptes?: string[]): ElementMenu {
  return { libelle: "Mettre en stock", icone: "archive", onSelect: () => void lancer(texte, cle, comptes) };
}

/** Bouton « Mettre en stock » pour un emplacement hors menu. */
export function BoutonMettreEnStock({ texte, cle, comptes }: { texte: string; cle: string; comptes?: string[] }) {
  return (
    <Bouton variante="secondaire" icone="archive" onClick={() => void lancer(texte, cle, comptes)}>
      Mettre en stock
    </Bouton>
  );
}
