/** « Votre prise » : les constats d'image, calculés sur la piste du visage. Module pur. */
import { describe, expect, it } from "vitest";
import type { PisteVisage } from "@/briques/realisation";
import { constatsDeLaPrise, GESTES_ARRET } from "@/domaine/facecam-constats";
import { SEUILS_AVIS } from "@/domaine/facecam-parcours";
import { constatsImage, instantsPerdus, type MesuresPrise } from "@/moteurs/montage-facecam/avis-prise";

interface Options {
  duree?: number;
  perdu?: [number, number][];
  hauteur?: number;
  brule?: number;
  luminance?: number;
}

function piste(o: Options = {}): PisteVisage {
  const n = Math.round((o.duree ?? 90) / 0.08);
  const echantillons = Array.from({ length: n }, (_, i) => {
    const t = +(i * 0.08).toFixed(3);
    const vu = !(o.perdu ?? []).some(([a, b]) => t >= a && t < b);
    return {
      t,
      yeuxX: 0.5,
      yeuxY: 0.34,
      boite: [0.4, 0.25, 0.2, o.hauteur ?? 0.3] as [number, number, number, number],
      bouche: 0,
      confiance: vu ? 1 : 0,
      ...(o.brule !== undefined && vu ? { brulePct: o.brule, nettete: 40 } : {}),
    };
  });
  return { version: 1, largeurSource: 3840, hauteurSource: 2160, imagesParSec: 25, echantillons, visageTrouvePct: 100, luminanceVisage: o.luminance ?? 120 };
}

const mesures = (p: PisteVisage | null, o: Partial<MesuresPrise> = {}): MesuresPrise => ({
  piste: p,
  gardes: [{ debutSec: 0, finSec: 90 }],
  tailleOctets: 450_000_000, // 40 Mb/s sur 90 s
  dureeSec: 90,
  panne: false,
  ...o,
});
const ids = (m: MesuresPrise) => constatsImage(m).map((c) => c.id);

describe("instantsPerdus", () => {
  it("deux trous font deux instants, arrondis à la seconde", () => {
    const p = piste({ perdu: [[42, 47], [63, 66]] });
    expect(instantsPerdus(p, [{ debutSec: 0, finSec: 90 }])).toEqual([{ debutSec: 42, finSec: 47 }, { debutSec: 63, finSec: 66 }]);
  });
  it("la pièce vide du début, coupée, n'est pas comptée", () => {
    const p = piste({ perdu: [[0, 3]] });
    expect(instantsPerdus(p, [{ debutSec: 3, finSec: 90 }])).toEqual([]);
    expect(ids(mesures(p, { gardes: [{ debutSec: 3, finSec: 90 }] }))).toEqual([]);
  });
  it("un trou de moins d'une seconde n'est pas dit", () => {
    expect(instantsPerdus(piste({ perdu: [[10, 10.8]] }), [{ debutSec: 0, finSec: 90 }])).toEqual([]);
  });
});

describe("constatsImage", () => {
  it("une bonne prise : aucun constat", () => {
    expect(constatsImage(mesures(piste({ brule: 0.5 })))).toEqual([]);
  });
  it("visage vu sur 40 % des passages gardés : constat", () => {
    expect(ids(mesures(piste({ perdu: [[36, 90]] })))).toEqual(["image-visage-perdu"]);
  });
  it("les instants sont dits, trois au plus", () => {
    expect(constatsImage(mesures(piste({ perdu: [[42, 47]] })))[0].message).toBe("On ne voit pas votre visage de 0 min 42 à 0 min 47.");
    const m = constatsImage(mesures(piste({ perdu: [[10, 12], [20, 22], [42, 47], [63, 66], [70, 72]] })))[0].message;
    expect(m).toBe("On ne voit pas votre visage de 0 min 10 à 0 min 12, de 0 min 20 à 0 min 22, de 0 min 42 à 0 min 47, et 2 autres fois.");
  });
  it("visage souvent perdu par éclairs : dit sans instant", () => {
    const p = piste();
    p.echantillons.forEach((e, i) => (e.confiance = i % 2));
    p.echantillons.forEach((e, i) => i % 4 === 1 && (e.confiance = 0));
    expect(constatsImage(mesures(p))[0].message).toBe("On ne voit pas votre visage pendant une bonne partie de la vidéo.");
  });
  it("trop claire, trop sombre, trop loin", () => {
    expect(ids(mesures(piste({ brule: 8 })))).toEqual(["image-trop-claire"]);
    expect(ids(mesures(piste({ luminance: 40 })))).toEqual(["image-trop-sombre"]);
    expect(ids(mesures(piste({ hauteur: 0.08 })))).toEqual(["image-trop-loin"]);
  });
  it("ancien conteneur (sans brulePct) : ni constat ni erreur", () => {
    expect(ids(mesures(piste()))).toEqual([]);
  });
  it("fichier réduit : petite image ou débit faible ; taille inconnue : débit non jugé", () => {
    expect(ids(mesures(piste(), { source: { largeur: 1920, hauteur: 1080 } }))).toEqual(["image-fichier-reduit"]);
    expect(ids(mesures(piste(), { tailleOctets: 45_000_000 }))).toEqual(["image-fichier-reduit"]);
    expect(ids(mesures(piste(), { tailleOctets: undefined }))).toEqual([]);
    expect(ids(mesures(piste(), { source: { largeur: 2160, hauteur: 3840 } }))).toEqual([]);
  });
  it("panne, piste illisible ou rien à juger : « non vérifiée », jamais « tout va bien »", () => {
    expect(ids(mesures(piste(), { panne: true }))).toEqual(["image-non-verifiee"]);
    expect(ids(mesures(null))).toEqual(["image-non-verifiee"]);
    expect(ids(mesures(piste(), { gardes: [] }))).toEqual(["image-non-verifiee"]);
    expect(ids(mesures(null, { source: { largeur: 1280, hauteur: 720 } }))).toEqual(["image-fichier-reduit", "image-non-verifiee"]);
  });
  it("geste sur le premier constat seulement, source « image », lisibles par l'encart", () => {
    const c = constatsImage(mesures(piste({ brule: 8, luminance: 40, hauteur: 0.08 })));
    expect(c.map((x) => x.gestes)).toEqual([[GESTES_ARRET.autreVideo], [], []]);
    expect(c.every((x) => x.source === "image")).toBe(true);
    expect(constatsDeLaPrise({ chaine: { constatsPrise: c } })).toEqual(c);
  });
  it("aucune phrase ne montre un chiffre brut ni un seuil", () => {
    const tous = [
      ...constatsImage(mesures(piste({ perdu: [[36, 90]], brule: 8, luminance: 40, hauteur: 0.08 }), { source: { largeur: 1280, hauteur: 720 } })),
      ...constatsImage(mesures(null)),
    ];
    expect(tous).toHaveLength(6);
    for (const { message } of tous) expect(message).not.toMatch(/LUFS|px|%|Mb|2560|\b55\b/);
    expect(SEUILS_AVIS).toEqual({ visagePct: 60, trouSec: 1, trousDits: 3, brulePct: 5, luminanceMin: 55, hauteurVisagePct: 12 });
  });
});
