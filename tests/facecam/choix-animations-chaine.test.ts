/** Fiche D-06, étapes 6 et 7 : deux appels au plus, les cas sans appel, les posées et la réserve. Réponses enregistrées, aucun réseau. */
import { describe, expect, it, vi } from "vitest";
import type { DosageMotion } from "@/briques/dosage-motion/types";
import { lireBlocAnimation, type MotMonte } from "@/domaine/facecam-animation";
import { appliquerRetouches } from "@/moteurs/montage-facecam/animation-retouches";
import type { EntreeRealisateur, ReponseRealisateur, RequeteRealisateur } from "@/moteurs/montage-facecam-animee/realisateur";
import { choisirAnimations, RAISON_MAISON, type ChoixAnimation } from "@/moteurs/montage-facecam/choix-animations";
import TEXTES from "../fixtures/choix-animations/textes.json";

const chiffres = TEXTES[0];
const [duree, pourcent] = chiffres.reponse.choix as ChoixAnimation[];
const entreeDe = (mots: MotMonte[], plus: Partial<EntreeRealisateur> = {}): EntreeRealisateur => ({
  mots: mots.map((m) => ({ w: m.mot, a: m.debutSec, f: m.finSec })),
  dureeSec: mots.at(-1)!.finSec,
  videoId: "v-essai",
  prise: { src: "prise.mp4", finSec: mots.at(-1)!.finSec },
  fin: { marque: "Marque", adresse: "exemple.test", motCle: "essai", tuiles: [] },
  ...plus,
});
const double = (...reponses: (unknown | ReponseRealisateur)[]) => {
  const demandes: RequeteRealisateur[] = [];
  const appeler = vi.fn(async (r: RequeteRealisateur): Promise<ReponseRealisateur> => {
    demandes.push(r);
    const x = reponses[Math.min(demandes.length, reponses.length) - 1];
    return x && typeof x === "object" && "ok" in x ? (x as ReponseRealisateur) : { ok: true, donnees: x };
  });
  return { appeler, demandes };
};
const choisir = (appeler: ReturnType<typeof double>["appeler"], mots: MotMonte[] = chiffres.mots, niveau: DosageMotion = "dynamique", plus: Partial<Parameters<typeof choisirAnimations>[0]> = {}) =>
  choisirAnimations({ entree: entreeDe(mots), mots, niveau, numeroStyle: 1, occupes: [], appeler, ...plus });

/** Un mot toutes les 0,4 s pendant 60 s : neuf choix séparés de 4,8 s. */
const longs: MotMonte[] = Array.from({ length: 150 }, (_, i) => ({ mot: "boîte", debutSec: i * 0.4, finSec: i * 0.4 + 0.35 }));
const neuf = Array.from({ length: 9 }, (_, i) => ({ modele: "Interjection", mot: 20 + i * 12, motFin: 21 + i * 12, mots: ["boîte"], idee: "outil" as const, raison: "Un mot à retenir." }));

describe("D-06 · le choix en deux appels au plus", () => {
  it("un seul appel quand tout est bon ; la raison reste dans le bloc relu", async () => {
    const d = double({ choix: [duree, pourcent] });
    const r = await choisir(d.appeler);
    expect([r.appels, r.retirees, r.cause]).toEqual([1, 0, undefined]);
    expect(r.bloc.moteur).toBe("plaquettes-v4");
    const relu = lireBlocAnimation(JSON.parse(JSON.stringify(r.bloc)))!;
    expect(relu.plaquettes.map((p) => p.raison)).toEqual(r.bloc.plaquettes.map(() => expect.any(String)));
    for (const p of r.bloc.plaquettes) expect([duree.mot, pourcent.mot]).toContain(p.motDebut);
  });

  it("neuf choix en « Posé » sur 60 s : deux posées au plus, C1 au renvoi", async () => {
    const d = double({ choix: neuf });
    const r = await choisir(d.appeler, longs, "sobre");
    expect(d.appeler).toHaveBeenCalledTimes(2);
    expect(d.demandes[1].message).toContain("C1");
    expect(r.bloc.plaquettes.length).toBeLessThanOrEqual(2);
    expect(r.reserve).toHaveLength(6 - r.bloc.plaquettes.length);
    expect(new Set([...r.bloc.plaquettes, ...r.reserve].map((p) => p.id)).size).toBe(6);
  });

  it("les posées sont les plus utiles : l'ordre de Claude, pas celui du temps", async () => {
    const d = double({ choix: [neuf[7], neuf[3], neuf[0]] });
    const r = await choisir(d.appeler, longs, "sobre");
    expect(r.bloc.plaquettes.map((p) => p.motDebut)).toEqual([neuf[3].mot, neuf[7].mot]);
    expect(r.reserve.map((p) => p.motDebut)).toEqual([neuf[0].mot]);
  });

  it("de « Posé » à « Intense » : la réserve suffit, sans rappel", async () => {
    const d = double({ choix: neuf.slice(0, 6) });
    const r = await choisir(d.appeler, longs, "sobre");
    const apres = appliquerRetouches({ bloc: r.bloc, reserve: r.reserve, mots: longs, retouches: [{ type: "niveau", niveau: "dynamique" }] });
    expect(apres.bloc.plaquettes).toHaveLength(6);
    expect(d.appeler).toHaveBeenCalledTimes(1);
  });

  it("un chiffre jamais dit est retiré, même au second essai ; l'autre reste", async () => {
    const d = double({ choix: [{ ...duree, nombre: 47 }, pourcent] });
    const r = await choisir(d.appeler);
    expect([r.appels, r.retirees]).toEqual([2, 1]);
    expect(r.fautes).toContain("D15d");
    expect(r.bloc.plaquettes.map((p) => p.motDebut)).toEqual([pourcent.mot]);
    expect(JSON.stringify(r.bloc)).not.toContain("47");
  });

  it("le renvoi garde les choix déjà bons, même si Claude ne rend que le corrigé", async () => {
    const d = double({ choix: [{ ...duree, raison: "" }, pourcent] }, { choix: [duree] });
    const r = await choisir(d.appeler);
    // Moins de 2 s les séparent : la seconde attend en réserve.
    expect([r.bloc.plaquettes.map((p) => p.motDebut), r.reserve.map((p) => p.motDebut)]).toEqual([[duree.mot], [pourcent.mot]]);
    expect(d.demandes[1].message).toContain("À garder");
  });

  it("réponse illisible deux fois : plan des règles, deux appels, jamais trois", async () => {
    const d = double("pas du JSON");
    const r = await choisir(d.appeler);
    expect(d.appeler).toHaveBeenCalledTimes(2);
    expect(r.cause).toBe("plan-refuse");
    for (const p of r.bloc.plaquettes) expect(p.raison).toBe(RAISON_MAISON);
  });

  it("zéro choix : zéro animation, aucune faute, aucun renvoi", async () => {
    const d = double({ choix: [] });
    const r = await choisir(d.appeler);
    expect([r.appels, r.retirees, r.cause, r.bloc.plaquettes.length]).toEqual([1, 0, undefined, 0]);
  });

  it("« Aucune » et moins de 5 s : aucun appel, aucune animation", async () => {
    const d = double({ choix: [duree] });
    expect((await choisir(d.appeler, chiffres.mots, "aucun")).bloc.plaquettes).toEqual([]);
    const courts = chiffres.mots.filter((m) => m.finSec < 5);
    expect((await choisir(d.appeler, courts)).bloc.plaquettes).toEqual([]);
    expect(d.appeler).not.toHaveBeenCalled();
  });

  it("plafond atteint : aucun appel, plan des règles et la phrase du crédit", async () => {
    const d = double({ choix: [duree] });
    const r = await choisirAnimations({ entree: entreeDe(longs, { plafondAtteint: true }), mots: longs, niveau: "dynamique", numeroStyle: 1, occupes: [], appeler: d.appeler });
    expect(d.appeler).not.toHaveBeenCalled();
    expect([r.appels, r.cause]).toEqual([0, "credit-epuise"]);
    expect(r.phrase).toContain("Claude n'est pas disponible");
    expect(r.bloc.plaquettes.every((p) => p.raison === RAISON_MAISON)).toBe(true);
  });

  it("Claude en panne : plan des règles, la vidéo sort", async () => {
    const d = double({ ok: false, message: "panne" });
    const r = await choisir(d.appeler, longs);
    expect([r.appels, r.cause]).toEqual([1, "claude-indisponible"]);
    expect(r.phrase).toBeTruthy();
    expect(r.bloc.plaquettes.length).toBeGreaterThan(0);
  });

  it("redémarrage après le premier appel : un seul appel de plus au total", async () => {
    let rangee: ReponseRealisateur | undefined;
    const avant = double({ choix: [{ ...duree, nombre: 47 }, pourcent] }, { ok: false, message: "coupure" });
    await choisir(avant.appeler, chiffres.mots, "dynamique", { garderPremiere: (r) => void (rangee = r) });
    const apres = double({ choix: [duree, pourcent] });
    const r = await choisir(apres.appeler, chiffres.mots, "dynamique", { premiere: rangee });
    expect(apres.appeler).toHaveBeenCalledTimes(1);
    expect([r.appels, r.bloc.plaquettes.length + r.reserve.length]).toEqual([2, 2]);
  });

  it("ce qui part : la même consigne d'une vidéo à l'autre, aucune image", async () => {
    const d = double({ choix: [] });
    await choisir(d.appeler);
    await choisir(d.appeler, longs);
    expect(d.demandes[0].systeme).toBe(d.demandes[1].systeme);
    for (const q of d.demandes) expect(Object.keys(q).sort()).toEqual(["message", "schema", "systeme"]);
    expect(JSON.stringify(d.demandes)).not.toContain("v-essai");
  });
});
