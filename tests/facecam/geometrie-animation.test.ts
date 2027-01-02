/**
 * A-10b, partie pure : la place des plaquettes en 4:5, en carré et en 16:9, vérifiée par le calcul (aucun rendu).
 */
import { describe, expect, it } from "vitest";
import { DIMENSIONS_FACECAM, RATIOS_FACECAM } from "@/briques/formats-facecam/ratios";
import { aAplat, emprisePlaquette, geometrieAnimation } from "@/moteurs/montage-facecam/geometrie-animation";
import { aplatDuModele } from "../../studio-rendu/compositions/interface-claire/motion-v4/communs/geometrie-formats";
import {
  CATALOGUE_V4, DEMI_HAUTEUR_SOUS_TITRES_V4, DESCENTE_V4, EMPRISE_V4, SLOTS_V4, ZONE_VISAGE_V4, Y_SOUS_TITRES_BASE_V4,
} from "@/moteurs/montage-facecam-animee/realisateur/catalogue-v4";

/** Plus petit corps de texte des plaquettes dans le plan de 1 080 × 1 920, et plus petit corps lisible admis (px). */
const CORPS_MIN_PX = 40;
const CORPS_LISIBLE_PX = 28;
const GABARITS = [["M1", DESCENTE_V4.D1], ["M2", DESCENTE_V4.D2]] as const;

describe("geometrieAnimation", () => {
  it("9:16 : les valeurs d'aujourd'hui, tous les emplacements", () => {
    const g = geometrieAnimation("9:16");
    expect([g.echelle, g.grossi, g.ligneCarte]).toEqual([1, 1, 0.375]);
    for (const d of Object.values(DESCENTE_V4)) expect(g.descente(d)).toBe(d);
    expect(g.slots).toEqual(SLOTS_V4);
    for (const [gabarit] of GABARITS) expect(emprisePlaquette(gabarit, "9:16")).toEqual(EMPRISE_V4[gabarit]);
  });

  it("échelle et grossissement des trois autres formats", () => {
    expect(geometrieAnimation("4:5").grossi).toBe(1);
    expect(geometrieAnimation("1:1").grossi).toBe(1.25);
    expect(geometrieAnimation("16:9").grossi).toBe(1.25);
    for (const r of ["4:5", "1:1", "16:9"] as const) expect(geometrieAnimation(r).echelle, r).toBeCloseTo(0.703, 3);
  });

  it("le texte reste lisible : 28 px au moins", () => {
    for (const r of RATIOS_FACECAM) expect(CORPS_MIN_PX * geometrieAnimation(r).echelle, r).toBeGreaterThanOrEqual(CORPS_LISIBLE_PX);
  });

  it("en carré la personne descend d'autant, la ligne sous carte aussi", () => {
    const g = geometrieAnimation("1:1");
    expect(g.descente(0)).toBe(0);
    expect(g.descente(DESCENTE_V4.D1)).toBeCloseTo(0.10625, 5);
    expect(g.descente(DESCENTE_V4.D2)).toBeCloseTo(0.3425, 5);
    expect(g.ligneCarte).toBeCloseTo(0.4575, 4);
  });

  it("hors 9:16 : ni fenêtre, ni plein cadre, ni bas", () => {
    for (const r of ["4:5", "1:1", "16:9"] as const) expect(geometrieAnimation(r).slots, r).toEqual(["tete", "carte"]);
  });

  it("la plus grande carte : 929 px en vertical, 653 px ailleurs", () => {
    const largeur = (r: (typeof RATIOS_FACECAM)[number]) => {
      const e = emprisePlaquette("M2", r);
      return Math.round((e.x1 - e.x0) * DIMENSIONS_FACECAM[r].largeur);
    };
    expect(RATIOS_FACECAM.map(largeur)).toEqual([929, 653, 653, 653]);
  });

  it("dans les quatre formats : dans l'image, au-dessus du visage descendu, sans croiser la ligne, menton visible", () => {
    for (const r of RATIOS_FACECAM) {
      const g = geometrieAnimation(r);
      for (const [gabarit, d] of GABARITS) {
        const e = emprisePlaquette(gabarit, r);
        const ici = `${gabarit} ${r}`;
        for (const v of [e.x0, e.y0, e.x1, e.y1]) expect(v >= 0 && v <= 1, ici).toBe(true);
        expect(e.y1, ici).toBeLessThanOrEqual(ZONE_VISAGE_V4.y0 + g.descente(d));
        expect(ZONE_VISAGE_V4.y1 + g.descente(d), ici).toBeLessThanOrEqual(1);
        const ligne = gabarit === "M1" ? Y_SOUS_TITRES_BASE_V4 + g.descente(d) : g.ligneCarte;
        expect(ligne - DEMI_HAUTEUR_SOUS_TITRES_V4, ici).toBeGreaterThanOrEqual(e.y1);
      }
    }
  });

  it("les modèles animés hors 9:16 (8 en M1, 8 en M2) sont tous en M1 ou M2", () => {
    const animes = CATALOGUE_V4.filter((f) => geometrieAnimation("4:5").slots.includes(f.slot));
    expect(animes).toHaveLength(16);
    for (const f of animes) expect(["M1", "M2"], f.id).toContain(f.gabarit);
  });
});

describe("A-10b · les deux copies de la géométrie", () => {
  it("le rendu et le studio calculent la même chose ; en 9:16, le rendu n'ajoute rien", async () => {
    const { geometrieDeTaille } = await import("../../studio-rendu/compositions/interface-claire/motion-v4/communs/geometrie-formats");
    const { DIMENSIONS_FACECAM } = await import("@/briques/formats-facecam/ratios");
    const { geometrieAnimation: studio } = await import("@/moteurs/montage-facecam/geometrie-animation");
    expect(geometrieDeTaille(1080, 1920)).toBeNull();
    for (const ratio of ["4:5", "1:1", "16:9"] as const) {
      const a = studio(ratio);
      const b = geometrieDeTaille(DIMENSIONS_FACECAM[ratio].largeur, DIMENSIONS_FACECAM[ratio].hauteur)!;
      expect([b.echelle, b.grossi, b.ligneCarte, b.descente(0), b.descente(0.06), b.descente(0.26)]).toEqual([a.echelle, a.grossi, a.ligneCarte, a.descente(0), a.descente(0.06), a.descente(0.26)]);
    }
  });
});

describe("D-08 étape 6 · fenêtres et pleins cadres hors 9:16", () => {
  it("sans la capacité : les emplacements d'avant ; avec elle : fenêtre et plein cadre en plus", () => {
    for (const r of ["4:5", "1:1", "16:9"] as const) {
      expect(geometrieAnimation(r).slots, r).toEqual(["tete", "carte"]);
      expect(geometrieAnimation(r, true).slots, r).toEqual(["tete", "carte", "fenetre", "plein-cadre"]);
    }
  });

  it("seuls les modèles qui ont un aplat sont admis, la même liste des deux côtés", () => {
    for (const f of CATALOGUE_V4.filter((x) => x.slot === "fenetre" || x.slot === "plein-cadre")) expect(aAplat(f.id), f.id).toBe(aplatDuModele(f.id) !== null);
    expect(["FenetreTelephone", "FenetreDouble", "CarrouselFeuillete", "AvantApres"].map(aplatDuModele)).toEqual(["ivoire", "ivoire", "ivoire", "ivoire"]);
    expect(["EclatChiffre", "dalle-claquee"].map(aplatDuModele)).toEqual(["accent", "accent"]);
    expect(["MosaiqueVideos", "rafale-trois-mots", "duel-video", "Interjection"].map(aplatDuModele)).toEqual([null, null, null, null]);
  });
});
