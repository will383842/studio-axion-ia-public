/** B-14 : des mesures du son aux avis de l'encart « Votre prise » (mesures inventées). */
import { describe, expect, it } from "vitest";
import { evaluerPriseBrute } from "@/briques/qualite-prise/evaluer";
import { constatsSon, GESTES_AVIS, mesuresPourAvis } from "@/moteurs/montage-facecam/alertes-prise";

const PROPRE = { partSaturee: 0, bruitDeFondDb: null, ecartVoixFondDb: null, vent: false, retombeeMs: 0, sonieLufs: -24, canalMuet: 0, parolePct: 55 };
const constats = (mesures: Record<string, unknown>) => constatsSon(evaluerPriseBrute(mesuresPourAvis({ ...PROPRE, ...mesures })!));
const ids = (mesures: Record<string, unknown>) => constats(mesures).map((c) => c.id);

describe("des mesures aux avis", () => {
  it("une bonne prise : aucun avis", () => {
    expect(ids({})).toEqual([]);
  });

  it.each([
    ["son-micro-muet", { canalMuet: 2 }, "On ne vous entend presque pas : le micro était peut-être coupé."],
    ["son-sature", { partSaturee: 0.002 }, "Le son sature : il grésille quand vous parlez fort. Éloignez un peu le micro."],
    ["son-vent", { vent: true }, "Il y a du vent dans le micro. Mettez-vous à l'abri ou ajoutez une protection."],
    ["son-faible", { sonieLufs: -40 }, "Votre voix est très faible : rapprochez le micro."],
    ["son-bruit", { ecartVoixFondDb: 29, bruitDeFondDb: -50 }, "Il y a beaucoup de bruit autour de vous."],
    ["son-echo", { retombeeMs: 180 }, "La pièce résonne. Une pièce avec des tissus ira mieux."],
  ])("%s : sa phrase, la source « son », les deux gestes", (id, mesures, message) => {
    expect(constats(mesures)).toEqual([{ id, source: "son", message, gestes: [GESTES_AVIS.monter, GESTES_AVIS.refilmer] }]);
  });

  it("les seuils sont exclus : à la limite, rien", () => {
    expect(ids({ partSaturee: 0.001, sonieLufs: -35, ecartVoixFondDb: 32, retombeeMs: 150 })).toEqual([]);
  });

  it("un seul canal muet sur deux : aucun avis", () => {
    expect(ids({ canalMuet: 1 })).toEqual([]);
  });

  it("deux avis au plus, dans l'ordre ; le premier seul porte les gestes", () => {
    const deux = constats({ partSaturee: 0.5, sonieLufs: -50, retombeeMs: 900 });
    expect(deux.map((c) => c.id)).toEqual(["son-sature", "son-faible"]);
    expect(deux[1].gestes).toEqual([]);
  });

  it("micro coupé : lui seul ; le vent explique le bruit et la résonance", () => {
    expect(ids({ canalMuet: 2, sonieLufs: -70 })).toEqual(["son-micro-muet"]);
    expect(ids({ vent: true, ecartVoixFondDb: 10, retombeeMs: 400 })).toEqual(["son-vent"]);
  });

  it("aucune phrase ne montre de chiffre technique", () => {
    const tous = [{ canalMuet: 2 }, { partSaturee: 1, vent: true }, { sonieLufs: -50, ecartVoixFondDb: 1 }, { retombeeMs: 999 }].flatMap(constats);
    expect(tous.length).toBeGreaterThan(4);
    for (const c of tous) expect(c.message).not.toMatch(/dB|LUFS|Hz|\d/);
  });

  it("les gestes gardent leurs identifiants", () => {
    expect(GESTES_AVIS).toEqual({ monter: { id: "prise-monter", libelle: "Monter quand même" }, refilmer: { id: "prise-refilmer", libelle: "Je refilme" } });
  });
});

describe("lecture des mesures : tolère tout", () => {
  it.each([null, undefined, 3, "x", [], {}, { alertes: null }, { vent: "oui", partSaturee: "1", canalMuet: Number.NaN }])("%j : rien", (brut) => {
    expect(mesuresPourAvis(brut)).toBeNull();
  });

  it("lit le résultat de la route comme l'objet seul, et ignore ce qui est abîmé", () => {
    const attendu = { vent: true, sonieLufs: -20 };
    expect(mesuresPourAvis({ alertes: { vent: true, sonieLufs: -20, partSaturee: "x", retombeeMs: Infinity } })).toEqual(attendu);
    expect(mesuresPourAvis(attendu)).toEqual(attendu);
  });
});

describe("la vidéo finie n'est pas jugée pareil", () => {
  it("la carte d'une prise brute ne se sert pas des seuils d'une vidéo finie", () => {
    expect(evaluerPriseBrute({ sonieLufs: -24, cretedBTP: 0, bruitDeFondDb: -40 }).criteres.every((c) => c.etat !== "a-ameliorer")).toBe(true);
    expect(evaluerPriseBrute({}).criteres.every((c) => c.etat === "non-mesure")).toBe(true);
  });
});
