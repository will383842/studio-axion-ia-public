/**
 * C-12 · changer de plan sur une idée ou un mot fort. Le champ `plans.auBonMoment` est éteint par défaut.
 * On passe par `rythmeFacecam` puis `realiser`, comme la chaîne le fera (son branchement reste à faire).
 */
import { describe, expect, it } from "vitest";
import { calculerCoupes } from "@/briques/coupes";
import { lireVerites } from "../../outils/banc-coupes/mesurer";
import { ecartTaillePct, realiser, type EntreeRealisation, type PlanCamera, type ReglesPlans } from "@/briques/realisation";
import { DENSITES_PLANS, type DensitePlans } from "@/briques/realisation/mots-forts";
import { schemaStyleVerrouille, STYLE_NEUTRE, type StyleVerrouille } from "@/domaine/facecam-style";
import type { CommandeFabrication, MotHorodate } from "@/domaine/types";
import type { DosageMotion } from "@/briques/dosage-motion/types";
import { rythmeFacecam } from "@/moteurs/montage-facecam/rythme";
import { partiesARefaire, signatureMontage } from "@/moteurs/montage-facecam/retouche";

const source = { largeur: 3840, hauteur: 2160 };
/** 60 s de parole : un mot toutes les 0,5 s, un blanc plus long avant chaque sixième mot. */
const MOTS: MotHorodate[] = Array.from({ length: 120 }, (_, i) => ({
  mot: i % 14 === 9 ? "32" : i % 3 === 0 ? "naturellement" : "le",
  debutSec: i * 0.5,
  finSec: i * 0.5 + (i % 6 === 5 ? 0.3 : 0.45),
}));
const GARDES = [{ debutSec: 0, finSec: 60 }];

const style = (plans: Partial<StyleVerrouille["plans"]>): StyleVerrouille => ({ ...structuredClone(STYLE_NEUTRE), plans: { ...STYLE_NEUTRE.plans, ...plans } });
const commande = (plans: Partial<StyleVerrouille["plans"]> | null, cran: DosageMotion = "dynamique") =>
  ({
    dosageMotion: { cran, choisiPar: "video" },
    styles: plans ? { styleVerrouille: style(plans) } : {},
    script: { blocs: [], texteComplet: "" },
    plans: [],
  }) as unknown as CommandeFabrication;

const allume = { lire: async () => ({}) };
const eteint = { lire: async () => null };

async function realisation(c: CommandeFabrication, o: { mots?: MotHorodate[]; gardes?: EntreeRealisation["gardes"]; deps?: typeof allume | typeof eteint } = {}) {
  const mots = o.mots ?? MOTS;
  const gardes = o.gardes ?? GARDES;
  const duree = gardes.reduce((s, g) => s + g.finSec - g.debutSec, 0);
  const rythme = await rythmeFacecam(c, mots, duree, "9:16", o.deps ?? eteint);
  const r = realiser({ gardes, mots, source, rythme: rythme.rythmeRealisation, ...(rythme.plans ? { regles: rythme.plans } : {}) });
  return { rythme, plans: r.plans, r };
}
const moyenne = (plans: PlanCamera[]) => plans.reduce((s, p) => s + p.finSec - p.debutSec, 0) / plans.length;

describe("C-12 · éteint", () => {
  it("style neutre, style sans le champ, champ à false : rien ne change", async () => {
    const avant = realiser({ gardes: GARDES, mots: MOTS, source }).plans;
    for (const c of [commande(null), commande({}), commande({ densite: "vif", plusieurs: false }), commande({ auBonMoment: false, densite: "calme" })]) {
      const { rythme, plans } = await realisation(c);
      expect(rythme.plans).toBeUndefined();
      expect(plans).toStrictEqual(avant);
    }
  });

  it("les 12 prises du banc des coupes : plans identiques, rythme éteint et allumé", async () => {
    const prises = lireVerites();
    expect(prises).toHaveLength(12);
    for (const p of prises) {
      const mots = p.mots.map((m) => ({ mot: m.texte, debutSec: m.debutSec, finSec: m.finSec }));
      const gardes: EntreeRealisation["gardes"] = [];
      let debutSec = 0;
      for (const c of calculerCoupes({ mots, dureeSec: p.dureeSec }).coupes.sort((a, b) => a.debutSec - b.debutSec)) {
        if (c.debutSec > debutSec) gardes.push({ debutSec, finSec: c.debutSec });
        debutSec = Math.max(debutSec, c.finSec);
      }
      if (p.dureeSec > debutSec) gardes.push({ debutSec, finSec: p.dureeSec });
      for (const deps of [eteint, allume]) {
        const { rythmeRealisation } = await rythmeFacecam(commande(null), mots, p.dureeSec, "9:16", deps);
        const avant = realiser({ gardes, mots, source, rythme: rythmeRealisation }).plans;
        for (const c of [commande({}), commande({ auBonMoment: false, densite: "vif" })]) {
          const { rythme, plans } = await realisation(c, { mots, gardes, deps });
          expect(rythme.plans, p.nom).toBeUndefined();
          expect(plans, p.nom).toStrictEqual(avant);
        }
      }
    }
  });

  it("les zooms d'impact gardent la liste entière des mots", async () => {
    const r = await rythmeFacecam(commande({}), MOTS, 60, "9:16", allume);
    expect(r.zoomsImpact[0].debutSec).toBe(0);
  });

  it("le schéma accepte le champ et le style neutre ne le porte pas", () => {
    expect(schemaStyleVerrouille.safeParse(style({ auBonMoment: true })).success).toBe(true);
    expect(STYLE_NEUTRE.plans).not.toHaveProperty("auBonMoment");
  });
});

describe("C-12 · allumé", () => {
  const on = (x: Partial<StyleVerrouille["plans"]> = {}) => commande({ auBonMoment: true, ...x });

  it("le rythme rend la densité et les mots forts, même réglage du rythme éteint", async () => {
    const { rythme } = await realisation(on({ densite: "vif" }));
    expect(rythme.plans).toMatchObject({ plusieurs: true, densite: "vif" });
    expect(rythme.plans!.forts.every((f) => f.raison === "chiffre")).toBe(true);
    expect(rythme.plans!.forts.length).toBeGreaterThan(0);
  });

  it("un changement va au mot fort de la fenêtre, pas au mot long", async () => {
    const mots: MotHorodate[] = ["a", "b", "c", "d", "naturellement", "32", "e", "f"].map((mot, i) => ({ mot, debutSec: i * 0.5, finSec: i * 0.5 + 0.45 }));
    const { plans } = await realisation(on(), { mots, gardes: [{ debutSec: 0, finSec: 4 }] });
    expect(plans.map((p) => p.debutSec)).toEqual([0, 2.5]);
    expect(plans[1].motCle).toBe("32");
  });

  it("sans mot fort : le premier mot après un blanc", async () => {
    const mots: MotHorodate[] = [
      { mot: "a", debutSec: 0, finSec: 2.05 },
      { mot: "b", debutSec: 2.2, finSec: 2.45 },
      { mot: "c", debutSec: 2.45, finSec: 4 },
    ];
    const { plans } = await realisation(on(), { mots, gardes: [{ debutSec: 0, finSec: 4 }] });
    expect(plans.map((p) => p.debutSec)).toEqual([0, 2.2]);
  });

  it("jamais au milieu d'un mot : un mot tenu de 3 s ne reçoit aucun changement", async () => {
    const mots: MotHorodate[] = [
      { mot: "a", debutSec: 0, finSec: 1 },
      { mot: "ouiiii", debutSec: 1, finSec: 4 },
      { mot: "b", debutSec: 6.5, finSec: 7 },
      { mot: "c", debutSec: 7, finSec: 9 },
    ];
    const { plans } = await realisation(on(), { mots, gardes: [{ debutSec: 0, finSec: 9 }] });
    const ajoutes = plans.slice(1).map((p) => p.debutSec);
    expect(ajoutes).toEqual([6.5]);
    expect((await realisation(on(), { mots: [{ mot: "seul", debutSec: 0, finSec: 9 }], gardes: [{ debutSec: 0, finSec: 9 }] })).plans).toHaveLength(1);
  });

  it.each([
    ["un chiffre", "32", {}],
    ["une emphase", "Surtout", { emphase: ["Surtout"] }],
  ])("un bloc qui commence par %s ouvre une idée : pas de plan serré sur la coupe", async (_, premier, marques) => {
    const prise = ["bonjour", "à", "tous", premier, "clients", "ici"];
    const mots: MotHorodate[] = prise.map((mot, i) => ({ mot, debutSec: i < 3 ? i * 0.5 : 5 + (i - 3) * 0.5, finSec: i < 3 ? i * 0.5 + 0.45 : 5.45 + (i - 3) * 0.5 }));
    const montes = mots.map((m, i) => (i < 3 ? m : { ...m, debutSec: m.debutSec - 1, finSec: m.finSec - 1 }));
    const c = on({ densite: "calme", agrandissementMaxPct: 130 });
    c.script = { blocs: [{ segments: [{ texte: "bonjour à tous" }] }, { segments: [{ texte: `${premier} clients ici`, ...marques }] }], texteComplet: "" } as unknown as CommandeFabrication["script"];
    const piste = { echantillons: Array.from({ length: 90 }, (_, i) => ({ t: i / 10, yeuxX: 0.5, yeuxY: 0.34, boite: [0.45, 0.28, 0.1, 0.18] as [number, number, number, number], confiance: 1 })) };
    const rythme = await rythmeFacecam(c, montes, 8, "9:16", eteint);
    const r = realiser({ gardes: [{ debutSec: 0, finSec: 4 }, { debutSec: 5, finSec: 9 }], mots, source, piste: piste as unknown as EntreeRealisation["piste"], agrandissementMaxPct: 130, regles: rythme.plans! });
    expect(rythme.plans!.idees).toContain(4);
    expect(r.plans.map((p) => p.taille)).toEqual([100, 115]);
  });

  it("animations « Aucune » : les plans restent, aucun zoom d'impact", async () => {
    const rythme = await realisation(commande({ auBonMoment: true }, "dynamique"), { deps: allume });
    const aucune = await realisation(commande({ auBonMoment: true }, "aucun"), { deps: allume });
    expect(aucune.plans.length).toBe(rythme.plans.length);
    expect(aucune.rythme.zoomsImpact).toEqual([]);
    expect(aucune.rythme.poses).toEqual([]);
  });

  it("zooms d'impact : seulement sur les mots forts", async () => {
    const r = await rythmeFacecam(on(), MOTS, 60, "9:16", allume);
    expect(r.zoomsImpact.length).toBeGreaterThan(0);
    for (const z of r.zoomsImpact) expect(r.plans!.forts.map((f) => f.debutSec)).toContain(z.debutSec);
  });

  it("un seul plan : une seule taille, aucun changement ajouté, aucun zoom d'impact", async () => {
    const gardes = [{ debutSec: 0, finSec: 20 }, { debutSec: 21, finSec: 60 }];
    const { plans, rythme } = await realisation(on({ plusieurs: false }), { gardes, deps: allume });
    expect(plans.map((p) => p.taille)).toEqual([100, 100]);
    expect(plans.map((p) => p.ouverture)).toEqual(["debut", "coupe"]);
    expect(rythme.zoomsImpact).toEqual([]);
  });

  it("un plan ajouté dure 1,2 s au moins ; autour d'une coupe, la taille change", async () => {
    const gardes = [{ debutSec: 0, finSec: 7.2 }, { debutSec: 8, finSec: 11.6 }, { debutSec: 12, finSec: 20.9 }, { debutSec: 21.5, finSec: 60 }];
    for (const densite of Object.keys(DENSITES_PLANS) as DensitePlans[]) {
      const { plans } = await realisation(on({ densite }), { gardes });
      plans.forEach((p, i) => {
        if (p.ouverture === "punch-in") expect(p.finSec - p.debutSec).toBeGreaterThanOrEqual(1.2 - 1e-6);
        if (i > 0) expect(ecartTaillePct(plans[i - 1].taille, p.taille)).toBeGreaterThanOrEqual(12);
      });
    }
  });

  it("la densité change la durée moyenne, chacune dans sa plage", async () => {
    const mesure = async (densite: DensitePlans) => moyenne((await realisation(on({ densite }))).plans);
    const [calme, normal, vif] = [await mesure("calme"), await mesure("normal"), await mesure("vif")];
    expect(calme).toBeGreaterThan(normal);
    expect(normal).toBeGreaterThan(vif);
    expect(calme).toBeGreaterThanOrEqual(3);
    expect(calme).toBeLessThanOrEqual(6);
    expect(normal).toBeGreaterThanOrEqual(2);
    expect(normal).toBeLessThanOrEqual(3);
    expect(vif).toBeGreaterThanOrEqual(1.5);
    expect(vif).toBeLessThanOrEqual(2);
  });

  it("le rythme rendu par la réalisation est celui de la densité", async () => {
    const regles: ReglesPlans = { plusieurs: true, densite: "calme", forts: [], idees: [] };
    expect(realiser({ gardes: GARDES, mots: MOTS, source, rythme: "dynamique", regles }).rythme).toBe("sobre");
  });

  it("l'empreinte voit le champ : les plans et l'habillage sont refaits, la passe image n'est pas demandée", () => {
    const entrees = { facecam: { passages: [] } };
    const refait = [...partiesARefaire(signatureMontage(entrees, style({})), signatureMontage(entrees, style({ auBonMoment: true })))].sort();
    expect(refait).toEqual(["habillage", "plans"]);
  });
});
