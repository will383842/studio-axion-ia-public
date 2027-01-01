/** Fiche C-16 : la netteté de la vidéo finie, dite au bilan. Rien n'est refait, rien n'arrête. Tout simulé. */
import { describe, expect, it } from "vitest";
import { SEUIL_VMAF } from "@/briques/composition/controles";
import { bilanDeLaChaine, controlesSupplementaires } from "@/moteurs/montage-facecam/controle-fin";
import { lignesQualiteImage, NOTE_BASSE_MIN, NOTE_MIN, type EtatQualite } from "@/moteurs/montage-facecam/qualite-image";

const habille = (mesures: Record<string, number> | undefined) => ({ cartes: [], alertesControle: [], base: { plans: [], segments: [], dureeSec: 30 }, sortie: { fichierCle: "f.mp4", vignetteCle: "v", alertes: [], ...(mesures ? { mesures } : {}) } });

function etat(mesures: Record<string, number> | undefined, o: Record<string, unknown> = {}): EtatQualite {
  return { version: "chaine-facecam-1", sauts: [], travaux: { cadrage: { id: "c", statut: "termine", essais: 0, resultat: {} } }, habillage: habille(mesures), fini: true, exportSoigne: true, ...o } as unknown as EtatQualite;
}
const lire = (e: EtatQualite) => lignesQualiteImage(e).map((l) => [l.ratio, l.etat, l.message]);

describe("C-16 · ligne « netteté »", () => {
  it("les seuils : 93 en moyenne, comme l'alerte d'export, et 90 au 5e centile", () => {
    expect([NOTE_MIN, NOTE_BASSE_MIN]).toEqual([93, 90]);
    expect(SEUIL_VMAF).toBe(93);
  });
  it("93 et 90 ou plus : réussi", () => {
    expect(lire(etat({ vmaf: 93, vmafP5: 90 }))).toEqual([["9:16", "reussi", "Image nette."]]);
  });
  it("un passage flou caché par la moyenne : averti", () => {
    expect(lire(etat({ vmaf: 94, vmafP5: 82 }))).toEqual([["9:16", "averti", "Image un peu moins nette par endroits."]]);
  });
  it("une note basse avertit, jamais « raté »", () => {
    expect(lire(etat({ vmaf: 60, vmafP5: 40 }))[0][1]).toBe("averti");
  });
  it.each([
    ["absente", {}],
    ["en panne", { vmafErreur: 1, vmaf: 99, vmafP5: 99 }],
    ["sans mesures", undefined],
    ["sans 5e centile", { vmaf: 99 }],
  ])("note %s : « non vérifiée »", (_nom, mesures) => {
    expect(lire(etat(mesures))).toEqual([["9:16", "non-fait", "Netteté non vérifiée."]]);
  });
  it("habillage abandonné : la piste montée est livrée, non vérifiée", () => {
    const [l] = lignesQualiteImage(etat(undefined, { habillage: { cartes: [], abandonne: true, base: {} } }));
    expect([l.etat, l.fichierLu, l.cle]).toEqual(["non-fait", "piste-montee", "nettete"]);
  });
  it("chaque format a SA note ; un format non livré n'a pas de ligne", () => {
    const declinaisons = {
      ratios: ["1:1", "4:5"],
      cadrages: { "1:1": { statut: "termine" }, "4:5": { statut: "echec" } },
      habillages: { "1:1": habille({ vmaf: 88, vmafP5: 80 }) },
    };
    expect(lire(etat({ vmaf: 97, vmafP5: 95 }, { declinaisons })).map((x) => x.slice(0, 2))).toEqual([["9:16", "reussi"], ["1:1", "averti"]]);
  });
  it("éteint : aucune ligne, bilan strictement identique", () => {
    const eteint = etat({ vmaf: 60, vmafP5: 40 }, { exportSoigne: false });
    expect(lignesQualiteImage(eteint)).toEqual([]);
    expect(lignesQualiteImage(etat({ vmaf: 60 }, { exportSoigne: undefined }))).toEqual([]);
    const bilan = bilanDeLaChaine(eteint, { sousTitresDemandes: true });
    expect(bilan.lignes.some((l) => l.cle === "nettete")).toBe(false);
  });
  it("branchée au contrôle de fin, une seule fois", () => {
    expect(controlesSupplementaires).toContain(lignesQualiteImage);
    const bilan = bilanDeLaChaine(etat({ vmaf: 94, vmafP5: 82 }), { sousTitresDemandes: true });
    expect(bilan.lignes.filter((l) => l.cle === "nettete")).toHaveLength(1);
  });
});
