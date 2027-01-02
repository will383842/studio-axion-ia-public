/** Fiche D-06, partie pure : la réponse enregistrée, le nombre demandé, la vérification, la consigne. Aucun réseau. */
import { describe, expect, it } from "vitest";
import type { DosageMotion } from "@/briques/dosage-motion/types";
import { depuisElements, type MotMonte } from "@/domaine/facecam-animation";
import { elementDuChoix, nombreDemande, schemaChoix, verifierChoix, type ChoixAnimation } from "@/moteurs/montage-facecam/choix-animations";
import { consigneChoix, messageChoix, roleChoixAnimations } from "@/moteurs/montage-facecam/choix-animations-consigne";
import TEXTES from "../fixtures/choix-animations/textes.json";

const dureeDe = (mots: MotMonte[]) => mots.at(-1)!.finSec;
const verifier = (mots: MotMonte[], choix: ChoixAnimation[], niveau: DosageMotion = "dynamique", plus: Partial<Parameters<typeof verifierChoix>[0]> = {}) =>
  verifierChoix({ choix, mots, niveau, dureeSec: dureeDe(mots), occupes: [], ...plus });
const codes = (r: ReturnType<typeof verifier>) => [...new Set(r.fautes.map((f) => f.code))];
const chiffres = TEXTES[0];
const [duree, pourcent] = chiffres.reponse.choix as ChoixAnimation[];

describe("D-06 · les six textes", () => {
  it.each(TEXTES.map((t) => [t.nom, t] as const))("%s : la réponse attendue passe, chaque animation tombe sur son mot", (_nom, t) => {
    const { choix } = schemaChoix.parse(t.reponse);
    const r = verifier(t.mots, choix);
    expect(r.fautes).toEqual([]);
    expect(r.bons).toHaveLength(choix.length);
    for (const c of r.bons) expect(Math.abs(elementDuChoix(c, t.mots)!.debut - t.mots[c.mot].debutSec)).toBeLessThanOrEqual(0.2);
    const bloc = depuisElements(r.bons.map((c) => elementDuChoix(c, t.mots)!), t.mots, { moteur: "plaquettes-v4", niveau: "dynamique", numeroStyle: 1 });
    expect(bloc.plaquettes.map((p) => p.motDebut)).toEqual(r.bons.map((c) => c.mot));
  });
});

describe("D-06 · la vérification", () => {
  it("un chiffre jamais dit est retiré, l'autre animation reste", () => {
    const r = verifier(chiffres.mots, [{ ...duree, nombre: 47 }, pourcent]);
    expect(codes(r)).toContain("D15d");
    expect(r.bons).toEqual([pourcent]);
  });

  it("trop d'animations : au-delà du niveau et de sa réserve", () => {
    const mots: MotMonte[] = Array.from({ length: 150 }, (_, i) => ({ mot: "boîte", debutSec: i * 0.4, finSec: i * 0.4 + 0.35 }));
    const neuf = Array.from({ length: 9 }, (_, i) => ({ modele: "Interjection", mot: 20 + i * 12, motFin: 21 + i * 12, mots: ["boîte"], idee: "outil" as const, raison: "Un mot à retenir." }));
    const r = verifier(mots, neuf, "sobre");
    expect(nombreDemande("sobre", dureeDe(mots))).toEqual({ min: 1, max: 2, reserve: 4 });
    expect(r.bons).toHaveLength(6);
    expect(r.fautes.map((f) => [f.rang, f.code])).toEqual([[7, "C1"], [8, "C1"], [9, "C1"]]);
    expect(nombreDemande("aucun", 60)).toEqual({ min: 0, max: 0, reserve: 0 });
  });

  it("zéro choix : aucune faute", () => {
    expect(verifier(chiffres.mots, [])).toEqual({ bons: [], fautes: [] });
  });

  it("un mot hors liste : C3, sans erreur", () => {
    for (const mot of [9999, -1, "12" as unknown as number, 1.5]) expect(codes(verifier(chiffres.mots, [{ ...duree, mot }]))).toEqual(["C3"]);
    expect(codes(verifier(chiffres.mots, [{ ...duree, motFin: duree.mot - 1 }]))).toEqual(["C3"]);
  });

  it("raison absente ou trop longue : C2", () => {
    for (const raison of ["", "a".repeat(121)]) expect(codes(verifier(chiffres.mots, [{ ...duree, raison }]))).toEqual(["C2"]);
  });

  it("modèle à vidéo, hors face caméra ou liste de cinq : C4 ; modèle inconnu : D0", () => {
    expect(codes(verifier(chiffres.mots, [{ ...duree, modele: "duel-video" }]))).toContain("C4");
    expect(codes(verifier(chiffres.mots, [{ ...duree, modele: "BadgeProfil" }]))).toContain("C4");
    const liste = TEXTES[4];
    const [c] = liste.reponse.choix as ChoixAnimation[];
    const cinq = [...c.lignes!, { texte: "caisse", mot: c.motFin - 2 }, { texte: "planning", mot: c.motFin }];
    expect(codes(verifier(liste.mots, [{ ...c, lignes: cinq }]))).toContain("C4");
    expect(codes(verifier(chiffres.mots, [{ ...duree, modele: "rien" }]))).toEqual(["D0"]);
  });

  it("passage déjà pris : C5", () => {
    const e = elementDuChoix(duree, chiffres.mots)!;
    expect(codes(verifier(chiffres.mots, [duree], "dynamique", { occupes: [{ debutSec: e.debut, finSec: e.fin }] }))).toEqual(["C5"]);
  });

  it("rien sur le visage au début", () => {
    const tot = { modele: "dalle-claquee", mot: 0, motFin: 2, mots: ["Bonjour"], idee: "outil" as const, raison: "Un salut." };
    expect(codes(verifier(chiffres.mots, [tot])).some((c) => /^V3[ab]$/.test(c))).toBe(true);
  });
});

describe("D-06 · ce qui part chez Claude", () => {
  it("la consigne est courte, la même à chaque fois, et ne propose que des modèles sans vidéo", () => {
    const c = consigneChoix();
    expect(c.length).toBeLessThan(9000);
    expect(consigneChoix()).toBe(c);
    expect(c).toContain("- EclatChiffre ");
    expect(c).not.toContain("BadgeProfil");
    expect(c).not.toContain("duel-video");
    expect(c).not.toMatch(/\bWill\b|\d{4}-\d{2}-\d{2}/);
  });

  it("le message : niveau, nombre, mots numérotés, passages pris, historique", () => {
    const m = messageChoix({ niveau: "equilibre", mots: chiffres.mots, dureeSec: 60, occupes: [{ debutSec: 0, finSec: 1 }], historique: [["Chrono"], ["Chrono", "MotSaute"]] });
    expect(m).toContain("Niveau : equilibre. 6 animations au plus, les 4 premières");
    expect(m).toContain("0:Bonjour 1:à");
    expect(m).toContain("Passages déjà pris (numéros de mots) : 0 à 2.");
    expect(m).toContain("Chrono, MotSaute.");
  });

  it("le rôle : court, effort bas, aucune image, et rien sans Claude", () => {
    const r = roleChoixAnimations();
    expect(r).toMatchObject({ id: "choix-animations-facecam", effort: "low", maxTokens: 8000, delaiTotalMs: 300_000 });
    expect(r.simuler({ contexte: {}, variable: "" })).toEqual({ choix: [] });
  });
});

describe("D-06 · deux choix sur le même passage", () => {
  it("le moins utile des deux est écarté (C5), l'autre reste", () => {
    const r = verifier(chiffres.mots, [duree, { ...duree }, pourcent]);
    expect(r.bons).toEqual([duree, pourcent]);
    expect(r.fautes.map((f) => [f.rang, f.code])).toEqual([[2, "C5"]]);
  });
});
