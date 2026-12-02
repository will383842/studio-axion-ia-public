/** @jsxRuntime automatic */
/** @jsxImportSource react */
/**
 * PLANCHE D'ATTENTE (C11-T4-v19b) : l'apparition au mot (mot à venir invisible, entrée flou → net) et le gabarit
 * « ligne de contexte + mot-clé seul », à quatre instants. Pur (aucun hook, aucune horloge, aucun hasard). Imports
 * relatifs seulement. Rien n'est branché (C11-T4-b) : aucun fichier de la vidéo n'importe celui-ci.
 * CORRECTIONS-PLANCHES-V4-V2 (défaut 6) : le gabarit B garde l'ORDRE des mots de la phrase — le contexte d'avant le
 * mot-clé au-dessus, le mot-clé seul, puis le contexte d'après — et les étiquettes passent de 18 à 32 px.
 */
import type { JSX } from "react";
import { couleursSur, FAMILLE_CSS_AXION, type FondAxion } from "../../src/briques/jetons-motion";
import { etatMotApparition, gabaritContexteMotCle, tailleContexte, tailleMotCle } from "../../src/briques/sous-titres/apparition";

export interface MotPlanche {
  mot: string;
  /** Début du mot, en secondes. */
  debut: number;
}
export interface GroupePlanche {
  mots: MotPlanche[];
}

const groupe = (...mots: string[]): GroupePlanche => ({ mots: mots.map((mot, i) => ({ mot, debut: i * 0.3 })) });
export const PHRASES_PLANCHE: readonly GroupePlanche[] = [
  groupe("Ce", "contrat", "est", "vraiment", "illégal"),
  groupe("Tu", "n'as", "jamais", "payé", "ça"),
  groupe("Ton", "droit", "reste", "gratuit", "ici"),
];

/** Quatre instants relatifs au groupe (début du 1er mot, début du dernier mot) → secondes. */
export const INSTANTS_PLANCHE: readonly ((premier: number, dernier: number) => number)[] = [
  (premier) => premier - 0.2,
  (premier) => premier + 0.1,
  (premier, dernier) => (premier + dernier) / 2,
  (_premier, dernier) => dernier + 0.25,
];
const NOMS_INSTANTS = ["avant le 1er mot", "1er mot + 0,1 s", "milieu", "après le dernier mot"];

export const LARGEUR_PLANCHE = 1080;
export const HAUTEUR_PLANCHE = 1920;
/** Défaut 6 : plancher de lisibilité des étiquettes de la planche (32 px sur 1080 de large). */
export const TAILLE_ETIQUETTE_PLANCHE = 32;
const TAILLE = 48;

/** Une ligne de contexte du gabarit B : les mots donnés, dans l'ordre de la phrase. `null` si la liste est vide. */
function LigneContexte({ indices, mots, taille, couleur }: { indices: readonly number[]; mots: readonly MotPlanche[]; taille: number; couleur: string }): JSX.Element | null {
  if (indices.length === 0) return null;
  return <div style={{ fontSize: taille, color: couleur }}>{indices.map((k) => mots[k].mot).join(" ")}</div>;
}

export function PlancheApparition({ fond }: { fond: FondAxion }): JSX.Element {
  const pal = couleursSur(fond);
  // FINITIONS-PLANCHES-V4 (défaut 5) : interligne resserré pour que les 3 groupes et les 4 instants tiennent dans
  // la hauteur SANS que le pied de page (désormais dans le flux) recouvre « jamais » ou « ici ».
  return (
    <div
      data-planche={`apparition-${fond}`}
      style={{ position: "relative", width: LARGEUR_PLANCHE, height: HAUTEUR_PLANCHE, background: pal.fond, overflow: "hidden", fontFamily: FAMILLE_CSS_AXION, color: pal.texte, lineHeight: 1.1 }}
    >
      <div style={{ padding: "16px 24px", fontSize: 26, color: pal.texteDoux }}>{"A · Apparition au mot"}</div>
      {PHRASES_PLANCHE.map((p, g) =>
        INSTANTS_PLANCHE.map((instantDe, i) => {
          const t = instantDe(p.mots[0].debut, p.mots[p.mots.length - 1].debut);
          return (
            <div key={`${g}-${i}`} data-ligne={`${g}-${i}`} style={{ padding: "4px 24px", borderBottom: `1px solid ${pal.filet}` }}>
              <div style={{ fontSize: TAILLE_ETIQUETTE_PLANCHE, color: pal.texteDoux }}>{NOMS_INSTANTS[i]}</div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 14, flexWrap: "wrap" }}>
                {p.mots.map((m, j) => {
                  const e = etatMotApparition(t, m.debut);
                  return (
                    <span
                      key={j}
                      data-mot={`${g}-${i}-${j}`}
                      style={{
                        fontSize: TAILLE,
                        fontWeight: 700,
                        opacity: e.opacite,
                        ...(e.flouPx > 0 ? { filter: `blur(${e.flouPx}px)` } : {}),
                        ...(e.visible ? {} : { visibility: "hidden" as const }),
                      }}
                    >
                      {m.mot}
                    </span>
                  );
                })}
              </div>
            </div>
          );
        }),
      )}
      <div style={{ padding: "16px 24px", fontSize: 26, color: pal.texteDoux }}>{"B · Gabarit « ligne de contexte + mot-clé seul »"}</div>
      {PHRASES_PLANCHE.map((p, g) => {
        const gab = gabaritContexteMotCle(p);
        if (!gab) {
          return (
            <div key={g} data-gabarit-absent={g} style={{ padding: "6px 24px", fontSize: TAILLE_ETIQUETTE_PLANCHE, color: pal.texteDoux }}>
              {"pas de gabarit (moins de 3 mots ou aucun mot fort)"}
            </div>
          );
        }
        // Défaut 6 : `contexte` est déjà dans l'ordre de la phrase ; on le coupe AUTOUR du mot-clé pour que la
        // lecture reste celle de la phrase — « Ce contrat est » / « vraiment » / « illégal » — au lieu de rejeter
        // le mot-clé en fin de groupe.
        const avant = gab.contexte.filter((k) => k < gab.cle);
        const apres = gab.contexte.filter((k) => k > gab.cle);
        return (
          <div key={g} data-gabarit={g} style={{ padding: "6px 24px", textAlign: "center" }}>
            <LigneContexte indices={avant} mots={p.mots} taille={tailleContexte(TAILLE)} couleur={pal.texteDoux} />
            <div data-cle={g} style={{ fontSize: tailleMotCle(TAILLE, p.mots[gab.cle].mot, 960), fontWeight: 800 }}>
              {p.mots[gab.cle].mot}
            </div>
            <LigneContexte indices={apres} mots={p.mots} taille={tailleContexte(TAILLE)} couleur={pal.texteDoux} />
          </div>
        );
      })}
      {/* Défaut 5 : le pied de page est dans le FLUX, après le contenu : il ne peut plus recouvrir un mot. */}
      <div data-pied-de-page="" style={{ padding: "16px 24px", fontSize: 24, color: pal.texteDoux }}>
        {"Planche d'attente C11-T4 : rien n'est branché (C11-T4-b)"}
      </div>
    </div>
  );
}
