/** Fiche D-03 : le dessin et le groupement des sous-titres « Face caméra 2027 ». Pur, sans réseau. */
import { describe, expect, it } from "vitest";
import { CHARTE_2027 } from "@/briques/charte/charte-2027";
import { grouperSousTitresFacecam, marqueDansLesMots } from "@/briques/habillage-facecam/sous-titres";
import { echelleTexteFormat } from "@/briques/formats-facecam/sous-titres";
import { RATIOS_FACECAM } from "@/briques/formats-facecam/ratios";
import { controlerSousTitres, donneesCalque } from "@/briques/sous-titres";
import { caracteresParSeconde, COULEURS_FACE_CAMERA_2027, GABARIT_FACE_CAMERA_2027, MODELE_FACE_CAMERA_2027, RYTHME_FACE_CAMERA_2027 } from "@/briques/sous-titres/face-camera-2027";
import { grouperMots } from "@/briques/sous-titres/groupement";
import { largeurLibrePx } from "@/briques/sous-titres/largeur";
import { elementDe, largeurElement, sceneAuTemps, type DonneesCalque } from "@/briques/sous-titres/scene";
import type { IdReseau, MotHorodate, SegmentSousTitres } from "@/domaine/types";

const dire = (texte: string, pas: number, depart = 0): MotHorodate[] =>
  texte.split(" ").map((mot, i) => ({ mot, debutSec: +(depart + i * pas).toFixed(3), finSec: +(depart + i * pas + pas * 0.88).toFixed(3) }));
/** « 12 000 € » : les espaces internes restent dans le même montant, comme la transcription les sépare. */
const COURT = "Nous automatisons vos relances chaque matin.";
const LONG = "Chaque atelier range ses outils le soir. Le matin tout repart sans perdre une minute de plus.";
const MONTANT = "Ce projet coûte 12 000 € et il se paie en trois mois.";
const RAPIDE = "Et puis on y va tout de suite sans rien dire du tout car il le faut bien pour que ça se voie un peu mieux.";
const RESEAUX: IdReseau[] = ["tiktok", "instagram", "facebook", "youtube-shorts"];
const maison = (ratio: (typeof RATIOS_FACECAM)[number]) => ({ reseaux: RESEAUX, motsMax: 4, echelle: echelleTexteFormat(ratio) });

const calque = (segments: SegmentSousTitres[], ratio: (typeof RATIOS_FACECAM)[number] = "9:16"): DonneesCalque => {
  const echelle = echelleTexteFormat(ratio);
  return { ...donneesCalque({ segments, base: "karaoke", ratio, reseaux: RESEAUX, couleurs: COULEURS_FACE_CAMERA_2027 }), modele: MODELE_FACE_CAMERA_2027, ...(echelle !== undefined ? { echelleTexte: echelle } : {}) };
};
const texteDe = (l: SegmentSousTitres[]) => l.flatMap((s) => s.mots.map((m) => m.mot)).join(" ");

describe("D-03 · le dessin", () => {
  it("le modèle : Manrope 800 à 70 px, contour 3, les couleurs de la charte 2027, mots à venir pleins", () => {
    expect(GABARIT_FACE_CAMERA_2027).toMatchObject({ id: "karaoke", police: "Manrope ExtraBold", poids: 800, taillePx: 70, contourPx: 3, opaciteAVenir: 1, motsMin: 1, motsMax: 4, espaceMotsEm: 0.28 });
    expect(COULEURS_FACE_CAMERA_2027).toEqual({ texte: CHARTE_2027.couleurs.texteClair, accent: CHARTE_2027.couleurs.corail, contour: CHARTE_2027.couleurs.contour });
    expect(RYTHME_FACE_CAMERA_2027.dureeMinTroisMotsSec).toBe(0.83);
  });

  it("le mot dit est en corail, à 2 images près à 25 i/s ; les autres en ivoire", () => {
    const d = calque(grouperSousTitresFacecam(dire(COURT, 0.4), "9:16", maison("9:16")));
    for (const s of d.segments)
      s.mots.forEach((m, k) => {
        const dit = (t: number) => sceneAuTemps(d, t)?.mots.findIndex((x) => x.couleur === CHARTE_2027.couleurs.corail);
        expect(dit(m.debutSec + 2 / 25)).toBe(k);
        if (k > 0) expect(dit(m.debutSec - 2 / 25)).toBe(k - 1);
        const autres = sceneAuTemps(d, m.debutSec + 0.01)!.mots.filter((_, i) => i !== k);
        for (const a of autres) expect(a.couleur).toBe(CHARTE_2027.couleurs.texteClair);
      });
  });

  it("ni Impact, ni Bandeau, ni trait, ni pavé, ni pastille : l'accent du groupe est ignoré", () => {
    const d = calque([{ id: "st-0", debutSec: 0, finSec: 1, style: "impact", importance: 3, inclinaison: 4, souligne: 0, mots: dire("Bonjour à tous", 0.3) }]);
    const el = elementDe(d, d.segments[0], 0.2);
    expect(el.gabarit).toBe(GABARIT_FACE_CAMERA_2027);
    expect(el).toMatchObject({ rotationDeg: 0, taillePx: 70, echelle: 1 });
    expect(el.fond).toBeUndefined();
    expect(el.pastille).toBeUndefined();
    expect(el.mots.every((m) => m.souligne === 0)).toBe(true);
  });

  it("une alerte « vite » au-dessus de 20 caractères par seconde, jamais de mot retiré", () => {
    const segments: SegmentSousTitres[] = [{ id: "st-0", debutSec: 0, finSec: 0.4, mots: dire("automatisons relances", 0.2) }];
    expect(caracteresParSeconde(segments[0])).toBeCloseTo("automatisons relances".length / 0.4, 5);
    expect(controlerSousTitres(calque(segments))).toContainEqual({ code: "vitesse-lecture", gravite: "info", message: "1 groupe(s) de sous-titres passe(nt) vite." });
    const { modele: _m, ...sans } = calque(segments);
    void _m;
    expect(controlerSousTitres(sans).some((a) => a.code === "vitesse-lecture")).toBe(false);
  });
});

describe("D-03 · le groupement", () => {
  const TEXTES = [
    ["court", dire(COURT, 0.34)],
    ["long", dire(LONG, 0.34)],
    ["montant", dire(MONTANT, 0.34)],
    ["rapide", dire(RAPIDE, 1 / 6)],
  ] as const;

  it.each(RATIOS_FACECAM.flatMap((r) => TEXTES.map(([nom, mots]) => [r, nom, mots] as const)))("%s, texte %s : rien de perdu, ligne à 70 px, jamais sous 0,4 s, montant entier", (ratio, _nom, mots) => {
    const segments = grouperSousTitresFacecam([...mots], ratio, maison(ratio));
    const d = calque(segments, ratio);
    expect(texteDe(segments)).toBe(mots.map((m) => m.mot).join(" "));
    const echelle = echelleTexteFormat(ratio) ?? 1;
    const libre = largeurLibrePx(ratio, RESEAUX);
    for (const s of segments) {
      expect(s.finSec - s.debutSec).toBeGreaterThanOrEqual(0.4 - 1e-9);
      expect(s.mots.length).toBeLessThanOrEqual(4);
      const el = elementDe(d, s, s.finSec - 0.001);
      expect(el.taillePx).toBeCloseTo(70 * echelle, 5);
      expect(largeurElement(el)).toBeLessThanOrEqual(libre);
    }
    if (mots.some((m) => m.mot === "€")) expect(segments.filter((s) => s.mots.some((m) => ["12", "000", "€"].includes(m.mot))).length).toBe(1);
  });

  it("trois mots ou plus ne sont pas affichés 0,5 s quand deux groupes de 1 ou 2 mots tiennent", () => {
    const segments = grouperSousTitresFacecam(dire("vos deux bons amis sont là", 0.25), "9:16", maison("9:16"));
    for (const s of segments.filter((x) => x.mots.length >= 3)) expect(s.finSec - s.debutSec).toBeGreaterThanOrEqual(0.83 - 1e-9);
  });

  it("« Axion IA » s'écrit « Axion-IA.com » en un mot ; une adresse déjà juste n'est pas touchée", () => {
    const r = marqueDansLesMots(dire("Chez Axion IA, on aide.", 0.4));
    expect(r.map((m) => m.mot)).toEqual(["Chez", "Axion-IA.com,", "on", "aide."]);
    expect(r[1]).toMatchObject({ debutSec: 0.4, finSec: dire("a b c", 0.4)[2].finSec });
    expect(marqueDansLesMots(dire("Axion-IA", 0.4)).map((m) => m.mot)).toEqual(["Axion-IA.com"]);
    expect(marqueDansLesMots(dire("d'Axion-IA", 0.4)).map((m) => m.mot)).toEqual(["d'Axion-IA.com"]);
    for (const juste of ["Axion-IA.com", "axion-ia.com/fr/contact"]) expect(marqueDansLesMots(dire(juste, 0.4)).map((m) => m.mot)).toEqual([juste]);
  });

  it("« action IA » reste écrit tel quel : ce n'est pas la marque", () => {
    const mots = dire("Chaque action IA doit compter", 0.4);
    expect(marqueDansLesMots(mots)).toEqual(mots);
  });

  it("« point com » ou « .com » dit après la marque est absorbé, la ponctuation gardée", () => {
    const lu = (t: string) => marqueDansLesMots(dire(t, 0.4)).map((m) => m.mot);
    expect(lu("Sur Axion IA point com, tout")).toEqual(["Sur", "Axion-IA.com,", "tout"]);
    expect(lu("Sur Axion IA .com.")).toEqual(["Sur", "Axion-IA.com."]);
    expect(lu("Chez Axion IA, point com")).toEqual(["Chez", "Axion-IA.com,", "point", "com"]);
    expect(marqueDansLesMots(dire("Axion IA point com", 0.4))[0].finSec).toBe(dire("a b c d", 0.4)[3].finSec);
  });

  it("sans les options neuves, les autres générateurs groupent comme avant (valeurs écrites en dur)", () => {
    const vu = (mots: MotHorodate[]) => grouperMots(mots).map((s) => [s.debutSec, s.finSec, s.mots.map((m) => m.mot).join(" ")]);
    expect(vu(dire(COURT, 0.34))).toEqual([[0, 0.68, "Nous automatisons"], [0.68, 1.36, "vos relances"], [1.36, 1.999, "chaque matin."]]);
    expect(vu(dire(LONG, 0.34))).toEqual([[0, 0.68, "Chaque atelier"], [0.68, 1.7, "range ses outils"], [1.7, 2.38, "le soir."], [2.38, 3.06, "Le matin"], [3.06, 3.74, "tout repart"], [3.74, 4.42, "sans perdre"], [4.42, 5.1, "une minute"], [5.1, 5.739, "de plus."]]);
    expect(vu(dire("Ce projet coûte 12 000 € et il se paie en trois mois.", 0.167))).toEqual([[0, 0.501, "Ce projet coûte"], [0.501, 1.002, "12 000 €"], [1.002, 1.67, "et il se paie"], [1.67, 2.151, "en trois mois."]]);
  });
});
