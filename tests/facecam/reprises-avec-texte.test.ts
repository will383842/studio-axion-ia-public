/** B-09b : la chaîne et le moteur, réglage `coupes.reprisesAvecTexte` éteint puis allumé. Mots fabriqués, tout simulé. */
import { describe, expect, it, vi } from "vitest";

import { lireVerites, noterPrise } from "../../outils/banc-coupes/mesurer";
import { calculerCoupes, type PlanCoupes, type ReglesCoupes } from "@/briques/coupes";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import type { MotHorodate } from "@/domaine/types";
import { passerCommande, scenarioNu } from "./aide-chaine";

vi.mock("@/briques/coupes", async (importOriginal) => {
  const vrai = await importOriginal<typeof import("@/briques/coupes")>();
  return { ...vrai, calculerCoupes: vi.fn(vrai.calculerCoupes) };
});

/** « | » : un blanc de 0,8 s (au-delà de la règle de bégaiement d'aujourd'hui). */
function dire(phrase: string): MotHorodate[] {
  let t = 0.5;
  return phrase.split(/\s+/).flatMap((mot) => {
    if (mot === "|") {
      t += 0.8;
      return [];
    }
    const m = { mot, debutSec: +t.toFixed(3), finSec: +(t + 0.3).toFixed(3) };
    t += 0.35;
    return [m];
  });
}
const CHAINE = { margeFinSec: 0.45, garderBordsMalEntendus: true, phrasesParLigne: true, diteAutrementAuxBords: true, bavardageStrict: true };
const plan = (mots: MotHorodate[], texteValide: string | undefined, regles: Partial<ReglesCoupes>) =>
  calculerCoupes({ mots, dureeSec: mots[mots.length - 1].finSec + 0.5, ...(texteValide ? { texteValide } : {}), regles: { ...CHAINE, ...regles } });
const entendu = (mots: MotHorodate[], p: PlanCoupes) =>
  mots.filter((m) => p.gardes.some((g) => (m.debutSec + m.finSec) / 2 >= g.debutSec && (m.debutSec + m.finSec) / 2 <= g.finSec)).map((m) => m.mot).join(" ");
const TEXTE = "Vos factures partent en retard chaque mois.";
const ALLUME = { reprisesAvecTexte: true };

describe("B-09b · branché dans calculerCoupes", () => {
  it.each([
    ["Vos factures partent en retard | en retard chaque mois.", TEXTE],
    ["Vos factures partent en | en retard chaque mois.", TEXTE],
    ["Vos factures partent en retard cha- | partent en retard chaque mois.", undefined],
  ])("« %s » : le raccord ne s'entend qu'une fois", (phrase, texte) => {
    const mots = dire(phrase);
    expect(entendu(mots, plan(mots, texte, ALLUME))).toBe(TEXTE);
    expect(entendu(mots, plan(mots, texte, {}))).not.toBe(TEXTE);
  });

  // LIMITE, écrite telle quelle : avec le texte, ce cas perd « Vos factures » aujourd'hui, et le réglage n'y change rien.
  it("mot coupé puis reprise, avec le texte : plan inchangé par le réglage", () => {
    const mots = dire("Vos factures partent en retard cha- | partent en retard chaque mois.");
    expect(entendu(mots, plan(mots, TEXTE, ALLUME))).toBe("partent en retard chaque mois.");
    expect(plan(mots, TEXTE, ALLUME)).toEqual(plan(mots, TEXTE, {}));
  });

  it("avec les niveaux de confiance, la reprise de deux mots est quand même coupée", () => {
    const mots = dire("Vos factures partent en retard | en retard chaque mois.");
    expect(entendu(mots, plan(mots, TEXTE, { ...ALLUME, niveauxDeConfiance: true }))).toBe(TEXTE);
  });

  it("une phrase improvisée reste dans la vidéo et dans les doutes", () => {
    const mots = dire("Bonjour à tous. | Vos factures partent souvent trop tard. | Vos factures partent en retard chaque mois.");
    const texte = `Bonjour à tous. ${TEXTE}`;
    const p = plan(mots, texte, ALLUME);
    expect(entendu(mots, p)).toContain("Vos factures partent souvent trop tard.");
    expect(entendu(mots, plan(mots, texte, {}))).not.toContain("souvent");
    expect(p.doutes).toEqual([expect.objectContaining({ type: "reprise", niveau: "doute", raisons: ["dite-autrement"] })]);
  });

  it("« vous | vous demandez » sans texte : gardé", () => {
    const mots = dire("Merci. vous | vous demandez pourquoi.");
    expect(entendu(mots, plan(mots, undefined, ALLUME))).toContain("vous vous demandez");
  });

  it("une répétition écrite dans le texte est gardée", () => {
    const mots = dire("C'est très | très important.");
    expect(entendu(mots, plan(mots, "C'est très très important.", ALLUME))).toBe("C'est très très important.");
  });

  it("banc B-01, sans et avec texte : jamais plus de mots rognés ni retirés à tort qu'éteint", () => {
    for (const v of lireVerites()) {
      const mots = v.mots.map((m) => ({ mot: m.texte, debutSec: m.debutSec, finSec: m.finSec }));
      for (const texteValide of [undefined, v.mots.filter((m) => m.role === "voulu").map((m) => m.texte).join(" ")]) {
        const noter = (reprisesAvecTexte: boolean) => noterPrise(v, calculerCoupes({ mots, dureeSec: v.dureeSec, ...(texteValide ? { texteValide } : {}), regles: { reprisesAvecTexte } }).coupes);
        const [eteint, allume] = [noter(false), noter(true)];
        if (process.env.TABLEAU_BANC) console.log(v.nom, texteValide ? "texte" : "libre", JSON.stringify({ eteint, allume }));
        expect(allume.motsRognes, v.nom).toBeLessThanOrEqual(eteint.motsRognes);
        expect(allume.motsRetiresATort, v.nom).toBeLessThanOrEqual(eteint.motsRetiresATort);
      }
    }
  });
});

describe("B-09b · la chaîne passe les réglages", () => {
  async function regles(coupes: Record<string, unknown>): Promise<Record<string, unknown>> {
    vi.mocked(calculerCoupes).mockClear();
    await passerCommande(() => {
      const m = scenarioNu();
      m.commande.styles = { ...m.commande.styles, styleVerrouille: { ...STYLE_NEUTRE, coupes: { ...STYLE_NEUTRE.coupes, ...coupes } } } as typeof m.commande.styles;
      return m;
    });
    return vi.mocked(calculerCoupes).mock.calls[0][0].regles as Record<string, unknown>;
  }

  it("style neutre : l'objet des règles est celui d'aujourd'hui", async () => {
    expect(await regles({})).toEqual(CHAINE);
  });

  it("style allumé : `reprisesAvecTexte` et `fauxPositifs`", async () => {
    expect(await regles({ reprisesAvecTexte: true, fauxPositifs: true })).toEqual({ ...CHAINE, reprisesAvecTexte: true, fauxPositifs: true });
  });
});
