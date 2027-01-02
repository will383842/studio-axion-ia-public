/** Fiche D-24 (étape 3) : les six questions, reconnues sans Claude, répondues avec ce qui est mesuré. */
import { describe, expect, it } from "vitest";
import { questionPosee, repondre, separerQuestion, type QuestionMontage } from "@/moteurs/montage-facecam/monteur/questions-montage";

describe("D-24 · questions au monteur", () => {
  it.each([
    ["Où en est ma vidéo ?", "etat"],
    ["Ma prise est-elle bonne ?", "prise"],
    ["Qu'est-ce qui ne va pas dans l'image ?", "image"],
    ["Pourquoi mon image est grise ?", "grise"],
    ["Qu'as-tu coupé ?", "coupe"],
    ["Combien a coûté cette vidéo ?", "cout"],
    ["Combien ça a coûté ?", "cout"],
  ])("« %s »", (demande, attendu) => expect(questionPosee(demande)).toBe(attendu));

  it.each(["coupe le début", "image grise en intro", "ajoute une carte qui dit combien ça coûte", "plus de rythme"])("« %s » n'est pas une question", (d) => expect(questionPosee(d)).toBeNull());

  it("une question et un ordre : la question, et le reste à part", () => {
    expect(separerQuestion("Qu'as-tu coupé ? Voix plus nette.")).toEqual({ questions: ["coupe"], reste: "Voix plus nette." });
    expect(separerQuestion("voix plus nette et qu'as-tu coupé ?")).toEqual({ questions: ["coupe"], reste: "voix plus nette" });
    expect(separerQuestion("voix plus nette et enlève le carré")).toEqual({ questions: [], reste: "voix plus nette et enlève le carré" });
  });

  it("toutes les questions de la phrase sont retirées, dans l'ordre, une fois chacune", () => {
    expect(separerQuestion("Qu'as-tu coupé ? Combien ça a coûté ?")).toEqual({ questions: ["coupe", "cout"], reste: "" });
    expect(separerQuestion("qu'as-tu coupé et voix plus nette et combien ça a coûté")).toEqual({ questions: ["coupe", "cout"], reste: "voix plus nette" });
    expect(separerQuestion("Voix plus nette. Où en est ma vidéo ? Qu'as-tu coupé ? Qu'as-tu coupé ?")).toEqual({ questions: ["etat", "coupe"], reste: "Voix plus nette." });
  });

  it("une donnée absente est dite absente, sans aucun chiffre", () => {
    const attendu: Record<QuestionMontage, string> = {
      etat: "Aucun calcul en cours.",
      prise: "Je ne l'ai pas vérifié.",
      image: "Non vérifié sur cette version.",
      grise: "Je ne sais pas le dire pour cette prise.",
      coupe: "Non mesuré pour cette version.",
      cout: "Le coût est dans le compte rendu de la vidéo.",
    };
    for (const [q, phrase] of Object.entries(attendu)) expect(repondre(q as QuestionMontage, {})).toBe(phrase);
  });

  it("une version ancienne : le compte rendu ne mesure pas les coupes", () => {
    expect(repondre("coupe", { compteRendu: { entrees: {}, projet: undefined, effetsRates: [], phraseCout: null } })).toBe("Non mesuré pour cette version.");
  });

  it("les coupes mesurées sont dites", () => {
    const entrees = { facecam: { coupes: { auto: [{ id: "a", debutSec: 1, finSec: 3, type: "silence" }], retablies: [] } } };
    expect(repondre("coupe", { compteRendu: { entrees, projet: undefined, effetsRates: [], phraseCout: null } })).toMatch(/^1 passage coupé, 2 s gagnées : /);
  });

  it("le coût ne dit jamais de montant, même connu", () => {
    const r = repondre("cout", { compteRendu: { entrees: {}, projet: undefined, effetsRates: [], phraseCout: "Coût : 0,42 €" } });
    expect(r).not.toMatch(/\d|€/);
  });

  it("ce qui est connu est lu tel quel", () => {
    expect(repondre("etat", { enCours: { etape: "montage", heure: "14 h 05" } })).toBe("En cours : montage. Prête vers 14 h 05.");
    expect(repondre("prise", { constatsPrise: ["Le son sature."] })).toBe("Le son sature.");
    expect(repondre("prise", { constatsPrise: [] })).toBe("Je n'ai rien relevé sur cette prise.");
    expect(repondre("grise", { avisLog: "La prise est en profil plat." })).toBe("La prise est en profil plat.");
  });

  it("l'image : seules les quatre lignes du visage, et jamais « bon » sans mesure", () => {
    const ligne = (cle: string, etat: "bon" | "defaut" | "non-verifie", message: string) => ({ cle, etat, message });
    expect(repondre("image", { lignes: [ligne("duree", "defaut", "Trop long."), ligne("peau", "defaut", "La peau est terne.")] })).toBe("La peau est terne.");
    expect(repondre("image", { lignes: [ligne("peau", "non-verifie", "x")] })).toBe("Non vérifié sur cette version.");
    expect(repondre("image", { lignes: [ligne("peau", "bon", "x"), ligne("nettete-visage", "non-verifie", "y")] })).toBe("Aucun défaut relevé sur ce qui a été vérifié.");
  });
});
