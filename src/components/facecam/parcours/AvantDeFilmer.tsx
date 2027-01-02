"use client";

/**
 * « AVANT DE FILMER » (D-18) : le contrôle de 10 secondes, les réglages du téléphone, le cadre et le matériel. Les cases
 * restent sur l'appareil et ne bloquent rien.
 */
import Link from "next/link";
import { useSyncExternalStore, type ReactNode } from "react";
import { CONTROLE_10_SECONDES, EN_CAS_D_ERREUR, VOLETS_AVANT, type PointAFaire } from "@/domaine/avant-de-filmer";
import type { GroupeMateriel, MaterielPrive } from "@/services/mon-materiel";

const CLE = "studio.facecam.avant-de-filmer";
const GROUPES: readonly { id: GroupeMateriel; titre: string }[] = [
  { id: "indispensable", titre: "Indispensable" },
  { id: "conseille", titre: "Conseillé" },
  { id: "plus-tard", titre: "Plus tard" },
];

/** Stockage de l'appareil fermé (navigation privée, quota) : les cases tiennent le temps de la page. */
let enMemoire: string | null = null;
let stockageFerme = false;
const abonnes = new Set<() => void>();

function lireBrut(): string | null {
  try {
    return stockageFerme ? enMemoire : localStorage.getItem(CLE);
  } catch {
    return enMemoire;
  }
}

function versListe(brut: string | null): string[] {
  try {
    const lu: unknown = JSON.parse(brut ?? "[]");
    return Array.isArray(lu) ? lu.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export const lireCoches = (): string[] => versListe(lireBrut());

export function cocher(ids: readonly string[]): void {
  enMemoire = JSON.stringify(ids);
  try {
    localStorage.setItem(CLE, enMemoire);
    stockageFerme = false;
  } catch {
    stockageFerme = true;
  }
  for (const prevenir of abonnes) prevenir();
}

function abonner(prevenir: () => void) {
  abonnes.add(prevenir);
  return () => void abonnes.delete(prevenir);
}

export function phraseCompteur(coches: readonly string[]): string {
  const n = CONTROLE_10_SECONDES.filter((p) => coches.includes(p.id)).length;
  return `${n} ${n > 1 ? "points" : "point"} sur ${CONTROLE_10_SECONDES.length}`;
}

const FOCUS = "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[var(--charte-orange)]";
const BOUTON = `flex min-h-14 flex-1 items-center justify-center rounded-full border-2 border-[var(--charte-orange)] px-5 text-center text-[17px] font-semibold ${FOCUS}`;

export function AvantDeFilmer({ materiel, suite }: { varianteId: string; materiel: MaterielPrive[]; suite: { lire: string; envoyer: string } }): ReactNode {
  const coches = versListe(useSyncExternalStore(abonner, lireBrut, () => null));
  const basculer = (id: string) => cocher(coches.includes(id) ? coches.filter((x) => x !== id) : [...coches, id]);

  const liste = (points: readonly PointAFaire[]) => (
    <ul>
      {points.map((p) => (
        <li key={p.id}>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
            <input type="checkbox" className={`mt-1 size-5 shrink-0 accent-[var(--charte-noir)] ${FOCUS}`} checked={coches.includes(p.id)} onChange={() => basculer(p.id)} />
            <span className="min-w-0">
              <span className="block text-[16px]">{p.texte}</span>
              {p.pourquoi && <span className="block text-[14px]">{p.pourquoi}</span>}
            </span>
          </label>
        </li>
      ))}
    </ul>
  );

  const materielDuGroupe = (points: readonly PointAFaire[], groupe: GroupeMateriel, titre: string) => (
    <div key={groupe} className="mb-3">
      <h4 className="text-[15px] font-semibold">{titre}</h4>
      {liste(points.filter((p) => p.id.split(".")[1] === groupe))}
      {materiel
        .filter((m) => m.groupe === groupe)
        .map((m, i) => (
          <p key={`${i}-${m.nom}`} className="break-words pl-8 text-[15px]">
            <span className="font-semibold">{m.nom}</span>
            {m.reglages.length > 0 && <span className="block text-[14px]">{m.reglages.join(" ; ")}</span>}
          </p>
        ))}
    </div>
  );

  return (
    <section aria-label="Avant de filmer" className="mx-auto max-w-3xl bg-[var(--charte-ivoire)] text-[var(--charte-noir)]">
      <h2 className="mb-1 text-3xl font-semibold">Avant de filmer</h2>
      <p className="mb-5 text-[16px]">Ce sont des conseils : aucun ne bloque la suite.</p>

      <div className="mb-4 rounded-2xl border border-[var(--charte-noir)]/20 p-4">
        <h3 className="text-xl font-semibold">Contrôle de 10 secondes</h3>
        <p aria-live="polite" className="text-[14px]">
          {phraseCompteur(coches)}
        </p>
        {liste(CONTROLE_10_SECONDES)}
        <button type="button" className={`min-h-11 rounded-full px-2 text-[15px] font-semibold underline ${FOCUS}`} onClick={() => cocher([])}>
          Tout décocher
        </button>
      </div>

      {VOLETS_AVANT.map((v) => (
        <details key={v.id} className="mb-3 rounded-2xl border border-[var(--charte-noir)]/20 px-4">
          <summary className={`min-h-11 cursor-pointer content-center py-2 text-[17px] font-semibold ${FOCUS}`}>{v.titre}</summary>
          <div className="pb-3">{v.id === "materiel" ? GROUPES.map((g) => materielDuGroupe(v.points, g.id, g.titre)) : liste(v.points)}</div>
        </details>
      ))}

      <div className="my-5">
        <h3 className="text-lg font-semibold">En cas d&apos;erreur</h3>
        <ul className="list-disc pl-5 text-[16px]">
          {EN_CAS_D_ERREUR.map((p) => (
            <li key={p.id}>{p.texte}</li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Link href={suite.lire} className={`${BOUTON} bg-[var(--charte-orange)] text-[var(--sur-orange)]`}>
          Je lis mon texte
        </Link>
        <Link href={suite.envoyer} className={`${BOUTON} text-[var(--charte-orange)]`}>
          J&apos;ai filmé, j&apos;envoie
        </Link>
      </div>
    </section>
  );
}
