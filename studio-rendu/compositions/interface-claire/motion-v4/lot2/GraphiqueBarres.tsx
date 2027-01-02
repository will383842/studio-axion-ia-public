import React from "react";
/**
 * Élément 13 `GraphiqueBarres` (lot 2) : graphique qui monte. Axe ENCRE 5 px qui s'étire (4 i), une barre ACCENT_1 par valeur DITE, en cascade de 3 i (8 i de
 * montée), au mot fort la dernière barre grandit encore (CLAQUE) et passe ACCENT_2 ; puce « ↗ ×2 » qui déborde, SEULEMENT si « deux fois » est dit.
 * `decl` = [axe, mot fort (« doublé »), puce (« deux fois »)].
 */
import { useCurrentFrame } from "remotion";
import { accents, CARTE, CoqueCarte, COULEURS, courbe, Ico, melange, PastilleEntete, Plaque, Pop, pulsation, ressort, Sons, SONS_TICK, styleInter, TRAIT, vieEntre } from "./commun-lot2";
import type { Palette } from "./commun-lot2";
import { decaler, freinCubique, mouvementUni, taille } from "../communs/mouvement";


export type PropsGraphiqueBarres = {
  palette: Palette;
  duree: number;
  decl: number[];
  titre?: string;
  /** Hauteurs relatives (0-1) des barres ; la dernière est celle qui double. */
  barres?: number[];
  puce?: string;
  /** Pastille d'en-tête ; "" : aucune ; absent : « RÉPONSES ». */
  pastille?: string;
  avecSons?: boolean;
};

export function evenementsGraphique(decl: number[], duree: number, nBarres = 5): number[] {
  const bars = Array.from({ length: nBarres }, (_, k) => decl[0] + 4 + 3 * k);
  return [0, decl[0], ...bars, decl[1], decl[1] + 3, decl[2], decl[2] + 4, duree - 3];
}

/** X-47 : corps qui fait tenir le texte ENTIER dans `largeur` px (jamais de mot coupé ni retiré). */
const corpsTenu = (texte: string, largeur: number, voulu: number, chasse = 0.79): number => Math.min(voulu, Math.floor(largeur / (Math.max(1, texte.length) * chasse)));

export function GraphiqueBarres({ palette, duree, decl, titre = "TAUX DE RÉPONSE", barres: barresDites, puce = "×2", avecSons = true, pastille = "RÉPONSES" }: PropsGraphiqueBarres) {
  const { ENCRE, GRIS, BLANC } = COULEURS;
  const i = useCurrentFrame();
  // X-47 : sans valeurs dites, aucune barre (elles diraient une proportion que personne n'a dite) : le titre et la puce restent.
  const barres = barresDites ?? [];
  const sansValeurs = barres.length === 0;
  const uni = mouvementUni();
  // Mode uni, valeurs dites : chaque barre s'arrête net sur sa valeur, la dernière ne double pas.
  const arretNet = uni && barresDites !== undefined;
  const iBarre = (k: number) => iAxe + 4 + (uni ? decaler(k) : 3 * k);
  const { ACCENT_1, ACCENT_2 } = accents(palette);
  const [iAxe, iFort, iPuce] = decl;
  const n = barres.length;
  const largeur = 112;
  const ecart = 38;
  const x0 = 120;
  const yBase = 398;
  const hMax = 340;
  const sommet = arretNet ? barres[n - 1] : Math.min(0.97, barres[n - 1] * 2);
  const vie = vieEntre(evenementsGraphique(decl, duree, n), duree);
  const xDernier = x0 + (n - 1) * (largeur + ecart);
  const hAvant = hMax * barres[n - 1];
  const sons: [number, string, number?][] = [[0, "whoosh-in", 0.9]];
  barres.forEach((_, k) => sons.push([iBarre(k) + 5, SONS_TICK[k % 3], 0.26]));
  sons.push([iFort, "ding-3", 0.2], [iPuce, "select_002", 0.2]);
  const corpsTitre = corpsTenu(titre, pastille ? 540 : 830, 38, 0.83); // 0,04 em d'interlettrage dans l'en-tête
  const corpsPastille = corpsTenu(pastille, 260, 30);
  const corpsPuce = corpsTenu(puce, sansValeurs ? 800 : xDernier - 24 - 50, 48);
  return (
    <>
      <CoqueCarte
        palette={palette}
        titre={uni || corpsTitre < 38 ? <span style={{ fontSize: corpsTitre }}>{titre}</span> : titre}
        i={i}
        duree={duree}
        vie={vie}
        pastille={pastille ? <PastilleEntete>{uni || corpsPastille < 30 ? <span style={{ fontSize: corpsPastille }}>{pastille}</span> : pastille}</PastilleEntete> : undefined}
        debord={
          <Pop i={i} i0={iPuce} x={CARTE.largeur - 100} y={176} rotation={6} nom="CLAQUE">
            <div style={{ transform: `scale(${pulsation(i, vie, 0.1)})` }}>
              <Plaque fond={ACCENT_2} corps={46}>
                <Ico nom="fleche" taille={50} trait={ENCRE} epaisseur={3} />
              </Plaque>
            </div>
          </Pop>
        }
      >
        {/* repères en pointillés (décor) */}
        {[0.5, 1].map((r) => (
          <div key={r} style={{ position: "absolute", left: 76, width: 780 * courbe(i, iAxe, 4), top: yBase - hMax * r, height: 0, borderTop: `3px dashed ${GRIS}` }} />
        ))}
        {/* axes : E-ETIRE en 4 i */}
        <div style={{ position: "absolute", left: 70, top: yBase - (hMax + 24) * courbe(i, iAxe, 4, freinCubique), width: 5, height: (hMax + 24) * courbe(i, iAxe, 4, freinCubique), background: ENCRE }} />
        <div style={{ position: "absolute", left: 70, top: yBase, width: 790 * courbe(i, iAxe, 4, freinCubique), height: 5, background: ENCRE }} />
        {/* ligne pointillée à la hauteur des barres d'avant : se trace en 6 i, 10 i après le mot fort (X-47 : aucun mot écrit dessus) */}
        {!arretNet && !sansValeurs && <div style={{ position: "absolute", left: x0 - 20, width: (xDernier + largeur - x0 + 40) * courbe(i, iFort + 10, 6), top: yBase - hAvant - 2, height: 0, borderTop: `5px dashed ${ENCRE}` }} />}
        {barres.map((v, k) => {
          const d = iBarre(k);
          const montee = ressort("GLISSE", (i - d) * 0.9);
          const dernier = k === n - 1;
          const double = dernier ? ressort("CLAQUE", i - iFort) : 0;
          const h = Math.max(0, dernier && !arretNet ? hMax * (v * montee + (Math.min(0.97, v * 2) - v) * double) : hMax * v * montee);
          if (i <= d) return null;
          const teinte = dernier ? melange(ACCENT_1, ACCENT_2, courbe(i, iFort, 3)) : ACCENT_1;
          return <div key={k} style={{ position: "absolute", left: x0 + k * (largeur + ecart), top: yBase - h, width: largeur, height: h, boxSizing: "border-box", background: teinte, border: `${TRAIT.FIN}px solid ${ENCRE}`, borderBottom: "none", borderRadius: "10px 10px 0 0", boxShadow: "5px 0 0 0 " + ENCRE }} />;
        })}
        {/* valeur de la barre, posée sur son sommet quand « deux fois » est dit */}
        {puce && i >= iPuce && (
          <div style={{ position: "absolute", left: sansValeurs ? "50%" : xDernier - 24, top: sansValeurs ? 170 : yBase - hMax * sommet + 6, transformOrigin: sansValeurs ? "50% 50%" : "100% 50%", transform: `translate(${sansValeurs ? "-50%" : "-100%"}, 0) scale(${(uni ? taille(ressort("CLAQUE", i - iPuce)) : 0.3 + 0.7 * ressort("CLAQUE", i - iPuce)) * pulsation(i, vie, 0.1)})` }}>
            <Plaque fond={BLANC} corps={corpsPuce} texte={puce} />
          </div>
        )}
      </CoqueCarte>
      <Sons actif={avecSons && i < duree} liste={sons} />
    </>
  );
}
