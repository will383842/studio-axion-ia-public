"use client";

/**
 * AVANT / APRÈS le visage : « Aucun » comparé au niveau choisi, sur trois moments de la prise.
 * Aucune action serveur : l'écran qui le pose donne la vue et décide quoi faire.
 */
import { useState } from "react";
import { NiveauRetouche } from "@/components/facecam/NiveauRetouche";
import { PHRASES_PLANCHE, type Cadre01, type MomentPlanche, type VuePlanche } from "@/domaine/planche-visage";
import type { NiveauRetouche as Niveau } from "@/domaine/retouche-visage";

const MOMENTS: readonly [MomentPlanche, string][] = [
  ["bouche-fermee", "Bouche fermée"],
  ["sourire", "Sourire"],
  ["geste", "Geste"],
];
const NOMS: Record<Niveau, string> = { aucun: "Aucun", naturel: "Naturel", soigne: "Soigné" };
const BOUTON = "min-h-11 rounded-xl border border-(--charte-noir) bg-(--charte-ivoire) px-3 text-base font-semibold text-(--charte-noir) disabled:opacity-50";

export interface ProprietesEcran {
  vue: VuePlanche;
  niveau: Niveau;
  moment: MomentPlanche;
  /** Part de l'image laissée « avant », de 0 à 100. */
  curseur: number;
  agrandi: boolean;
  occupe: boolean;
  onNiveau: (niveau: Niveau) => void;
  onMoment: (moment: MomentPlanche) => void;
  onCurseur: (curseur: number) => void;
  onAgrandir: (agrandi: boolean) => void;
  onGarder: (niveau: Niveau) => void;
  onReessayer: () => void;
}

/** `zone` : l'image est agrandie sur ce rectangle (les images de la planche sont en 9:16). */
function Comparaison({ avant, apres, niveau, curseur, zone }: { avant: string; apres: string | null; niveau: Niveau; curseur: number; zone?: Cadre01 }) {
  const cadrage = zone
    ? ({ position: "absolute", maxWidth: "none", width: `${100 / zone.largeur}%`, left: `${(-100 * zone.x) / zone.largeur}%`, top: `${(-100 * zone.y) / zone.hauteur}%` } as const)
    : ({ position: "absolute", inset: 0, width: "100%", height: "100%" } as const);
  const ratio = zone ? `${zone.largeur * 9} / ${zone.hauteur * 16}` : "9 / 16";
  return (
    <div className="relative w-full overflow-hidden rounded-xl" style={{ aspectRatio: ratio }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={avant} alt="Avant : Aucun" style={cadrage} />
      {apres ? (
        // La découpe porte sur un calque à la taille du cadre : elle reste juste quand l'image est agrandie.
        <div className="absolute inset-0 overflow-hidden" style={zone ? { clipPath: `inset(0 0 0 ${curseur}%)` } : undefined}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={apres} alt={`Après : ${NOMS[niveau]}`} style={zone ? cadrage : { ...cadrage, clipPath: `inset(0 0 0 ${curseur}%)` }} />
        </div>
      ) : null}
    </div>
  );
}

export function EcranAvantApres(p: ProprietesEcran) {
  const { vue } = p;
  if (vue.etat !== "prete") {
    const raison = vue.etat === "preparation" ? "preparation" : vue.raison;
    return (
      <div className="flex flex-col gap-2">
        <p role="status">{PHRASES_PLANCHE[raison]}</p>
        {raison === "echec" || raison === "trop-long" ? (
          <button type="button" className={BOUTON} disabled={p.occupe} onClick={p.onReessayer}>
            Réessayer
          </button>
        ) : null}
      </div>
    );
  }

  const image = (moment: MomentPlanche, niveau: Niveau) => vue.images.find((i) => i.moment === moment && i.niveau === niveau);
  const avant = image(p.moment, "aucun");
  const apres = p.niveau === "aucun" ? undefined : image(p.moment, p.niveau);
  const manque = !avant || (p.niveau !== "aucun" && !apres);

  return (
    <div className="flex flex-col gap-3">
      {manque ? (
        <p role="status">{PHRASES_PLANCHE.echec}</p>
      ) : p.agrandi ? (
        <>
          <Comparaison avant={avant.url} apres={apres?.url ?? null} niveau={p.niveau} curseur={p.curseur} zone={avant.zones.yeux} />
          <Comparaison avant={avant.url} apres={apres?.url ?? null} niveau={p.niveau} curseur={p.curseur} zone={avant.zones.bouche} />
        </>
      ) : (
        <Comparaison avant={avant.url} apres={apres?.url ?? null} niveau={p.niveau} curseur={p.curseur} />
      )}
      {apres ? <input type="range" min={0} max={100} value={p.curseur} aria-label="Avant / après" className="min-h-11 w-full" onChange={(e) => p.onCurseur(Number(e.target.value))} /> : null}
      <NiveauRetouche niveau={p.niveau} onChoisir={p.onNiveau} occupe={p.occupe} />
      <div role="group" aria-label="Moment de la prise" className="grid grid-cols-3 gap-2">
        {MOMENTS.map(([moment, nom]) => {
          const vignette = image(moment, "aucun");
          return vignette ? (
            <button key={moment} type="button" aria-label={nom} aria-pressed={moment === p.moment} className={BOUTON} onClick={() => p.onMoment(moment)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={vignette.url} alt="" className="mx-auto h-20 rounded-md" />
              <span>{nom}</span>
            </button>
          ) : null;
        })}
      </div>
      <button type="button" aria-pressed={p.agrandi} className={BOUTON} onClick={() => p.onAgrandir(!p.agrandi)}>
        Agrandir les yeux et les dents
      </button>
      {vue.grain ? (
        <div className="grid grid-cols-2 gap-2">
          {([["Avec le grain de la vidéo", vue.grain.avec], ["Sans le grain", vue.grain.sans]] as const).map(([nom, url]) => (
            <figure key={nom}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt={nom} className="w-full rounded-xl" />
              <figcaption className="text-sm">{nom}</figcaption>
            </figure>
          ))}
        </div>
      ) : null}
      <button type="button" className={BOUTON} disabled={p.occupe} onClick={() => p.onGarder(p.niveau)}>
        Garder ce style pour mes vidéos
      </button>
    </div>
  );
}

export function AvantApres(p: { vue: VuePlanche; onChoisir: (niveau: Niveau) => void; onGarder: (niveau: Niveau) => void; onReessayer: () => void; occupe?: boolean }) {
  const [choisi, setChoisi] = useState<Niveau | null>(null);
  const [voulu, setVoulu] = useState<MomentPlanche | null>(null);
  const [curseur, setCurseur] = useState(50);
  const [agrandi, setAgrandi] = useState(false);
  const images = p.vue.etat === "prete" ? p.vue.images : [];
  const moment = images.some((i) => i.moment === voulu) ? voulu! : (images[0]?.moment ?? "bouche-fermee");
  return (
    <EcranAvantApres
      vue={p.vue}
      niveau={choisi ?? (p.vue.etat === "prete" ? p.vue.niveau : "aucun")}
      moment={moment}
      curseur={curseur}
      agrandi={agrandi}
      occupe={p.occupe ?? false}
      onNiveau={(n) => {
        setChoisi(n);
        p.onChoisir(n);
      }}
      onMoment={setVoulu}
      onCurseur={setCurseur}
      onAgrandir={setAgrandi}
      onGarder={p.onGarder}
      onReessayer={p.onReessayer}
    />
  );
}
