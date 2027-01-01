/** Fiche C-16 : la netteté de la vidéo finie, dite au bilan. Rien n'est refait, rien n'arrête. Tout simulé. */
import { describe, expect, it } from "vitest";
import { SEUIL_VMAF } from "@/briques/composition/controles";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import type { Travail } from "@/domaine/types";
import { ACCROCHES } from "@/moteurs/montage-facecam/accroches";
import { avancerReexportFacecam, completerAvecDeclinaisons, etatRepriseFormats } from "@/moteurs/montage-facecam/declinaisons";
import { resultatChaine } from "@/moteurs/montage-facecam/etapes-chaine";
import { alertesAvecBilan, bilanDeLaChaine, controlesSupplementaires } from "@/moteurs/montage-facecam/controle-fin";
import { lignesQualiteImage, NOTE_BASSE_MIN, NOTE_MIN, type EtatQualite } from "@/moteurs/montage-facecam/qualite-image";
import { commandeEssai, passerCommande, scenarioComplet, type Scenario } from "./aide-chaine";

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
  it("un format ajouté seul : le 9:16, déjà jugé, n'a pas de ligne", () => {
    const declinaisons = { ratios: ["1:1"], cadrages: { "1:1": { statut: "termine" } }, habillages: { "1:1": habille({ vmaf: 97, vmafP5: 95 }) } };
    const bilan = bilanDeLaChaine(etat(undefined, { declinaisons }), { sousTitresDemandes: true, ratios: ["1:1"] });
    expect(bilan.lignes.filter((l) => l.cle === "nettete").map((l) => l.ratio)).toEqual(["1:1"]);
    expect(new Set(bilan.lignes.map((l) => l.ratio))).toEqual(new Set(["1:1"]));
  });
  it("une note basse ne donne qu'une alerte, celle de l'export", () => {
    const basse = { code: "export" as const, gravite: "attention" as const, message: "Note de qualité basse." };
    const bilan = bilanDeLaChaine(etat({ vmaf: 60, vmafP5: 40 }), { sousTitresDemandes: true });
    const nettete = { ...bilan, lignes: bilan.lignes.filter((l) => l.cle === "nettete") };
    expect(alertesAvecBilan(nettete, "9:16", [basse])).toEqual([basse]);
    expect(alertesAvecBilan(nettete, "9:16", []).map((a) => a.code)).toEqual(["export"]);
  });
  it("moyenne à 93 ou plus : une autre alerte « export » ne cache pas celle de la netteté", () => {
    const debit = { code: "export" as const, gravite: "attention" as const, message: "Débit hors cible." };
    const bilan = bilanDeLaChaine(etat({ vmaf: 94, vmafP5: 82 }), { sousTitresDemandes: true });
    const nettete = { ...bilan, lignes: bilan.lignes.filter((l) => l.cle === "nettete") };
    expect(alertesAvecBilan(nettete, "9:16", [debit]).map((a) => a.message)).toEqual([debit.message, nettete.lignes[0].message]);
  });

});

/** Chaîne complète, contrôle de fin allumé, style verrouillé avec ou sans export soigné. */
const avecStyle = (exportSoigne: boolean): Scenario => () => {
  const m = scenarioComplet();
  const styles = { ...m.commande.styles, styleVerrouille: { ...STYLE_NEUTRE, sortie: { exportSoigne } } };
  return { ...m, commande: { ...m.commande, styles }, deps: { ...m.deps, controleCommun: async () => true } };
};
/** État minimal d'une chaîne finie, sans `exportSoigne`. */
const etatTermine = (): EtatQualite => {
  const e = etat({ vmaf: 97, vmafP5: 95 });
  delete e.exportSoigne;
  return e;
};
const nettetes = (etat: EtatQualite) => etat.controleFin!.lignes.filter((l) => l.cle === "nettete").map((l) => l.ratio);

describe("C-16 · export soigné recopié là où l'export est fait", () => {
  it("chaîne finie : une ligne de netteté par format livré si allumé, aucune sinon", async () => {
    const allume = (await passerCommande(avecStyle(true))).etat as EtatQualite;
    expect(nettetes(allume)).toContain("9:16");
    const eteint = (await passerCommande(avecStyle(false))).etat as EtatQualite;
    expect(eteint).not.toHaveProperty("exportSoigne");
    expect(nettetes(eteint)).toEqual([]);
  });

  it("l'accroche de fin lit la commande", async () => {
    const m = avecStyle(true)();
    const etat = etatTermine();
    await ACCROCHES.avantControle.at(-1)!({ etat, commande: m.commande, deps: m.deps, ctx: m.ctx });
    expect(nettetes(etat)).toEqual(["9:16"]);
    await ACCROCHES.avantControle.at(-1)!({ etat, commande: commandeEssai(), deps: m.deps, ctx: m.ctx });
    expect(etat).not.toHaveProperty("exportSoigne");
  });

  it("format ajouté après coup : le format ajouté a sa ligne si allumé, aucune sinon", async () => {
    for (const [exportSoigne, attendu] of [[true, ["4:5"]], [false, []]] as const) {
      const m = avecStyle(exportSoigne)();
      const { etat } = await passerCommande(avecStyle(exportSoigne));
      const fabrication = completerAvecDeclinaisons(resultatChaine(m.commande, etat, false), etat);
      const chaine = etatRepriseFormats(JSON.parse(JSON.stringify(fabrication.projetMontage)), ["4:5"])!;
      let travail = { id: "t-2", type: "reexport", etapes: [], creeLe: new Date(0).toISOString(), parametres: { chaine } } as unknown as Travail;
      let fini = false;
      for (let i = 0; i < 80 && !fini; i++) {
        const r = await avancerReexportFacecam(travail, m.commande, m.deps, i * 5_000);
        travail = r.travail;
        fini = !!r.resultat;
      }
      expect(fini).toBe(true);
      expect(nettetes(travail.parametres!.chaine as EtatQualite)).toEqual(attendu);
    }
  });
});
