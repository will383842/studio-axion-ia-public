/** Bilan de fin, du brut à la liste à montrer (fiche X-11). */
import { describe, expect, it } from "vitest";
import { vueBilan } from "@/domaine/bilan-facecam";
import type { AlerteQualite } from "@/domaine/types";

const CLES = ["duree", "taille", "cadence", "format", "image-noire", "son-coupe", "niveau-sonore", "debit", "debit-son", "animations-hors-cadre", "synchronisation", "coupes-prudence", "lumiere", "cle-inventee"];
const ligne = (cle: string, etat = "reussi", message = `Message ${cle}`, ratio = "9:16") => ({ cle, ratio, etat, message, fichierLu: "video-livree" });
const projet = (lignes: unknown[], plus: Record<string, unknown> = {}) => ({ controleFin: { version: 1, lignes, sousTitres: { "9:16": true } }, ...plus });
const alerte = (message: string, gravite: AlerteQualite["gravite"] = "attention"): AlerteQualite => ({ code: "export", gravite, message });
const toutBon = CLES.slice(0, 7).map((c) => ligne(c));

describe("vueBilan", () => {
  it("pas de bilan, projet ancien ou mal formé : null, sans lever", () => {
    for (const p of [undefined, null, [], "texte", 3, {}, { controleFin: null }, { controleFin: "x" }, { controleFin: { lignes: "x" } }]) {
      expect(vueBilan(p, [alerte("a")])).toBeNull();
    }
  });

  it("bilan vide : la phrase claire", () => {
    expect(vueBilan(projet([]))).toMatchObject({ lignes: [], defauts: 0, phrase: "Aucun contrôle n'a été fait sur cette version." });
  });

  it("aucune ligne du serveur ne se perd ; clé inconnue affichée telle quelle", () => {
    const v = vueBilan(projet(CLES.map((c) => ligne(c))))!;
    expect(v.lignes.map((l) => l.cle)).toEqual(CLES);
    expect(v.lignes.find((l) => l.cle === "duree")).toMatchObject({ titre: "Durée", message: "Message duree", format: "9:16" });
    expect(v.lignes.find((l) => l.cle === "lumiere")!.titre).toBe("Lumière");
    expect(v.lignes.find((l) => l.cle === "cle-inventee")!.titre).toBe("Message cle-inventee");
    expect(v.phrase).toBe("Tout est vérifié.");
  });

  it("« non fait » et un état inconnu ne sont jamais « bon » ; défauts d'abord", () => {
    const v = vueBilan(projet([ligne("duree"), ligne("taille", "non-fait"), ligne("cadence", "bizarre"), ligne("format", "averti"), ligne("debit", "rate")]))!;
    expect(v.lignes.map((l) => [l.cle, l.etat])).toEqual([["debit", "defaut"], ["format", "a-regarder"], ["taille", "non-verifie"], ["cadence", "non-verifie"], ["duree", "bon"]]);
    expect(v.defauts).toBe(1);
    expect(v.phrase).toBe("2 points à regarder avant de publier. 2 points n'ont pas pu être vérifiés.");
    expect(vueBilan(projet([ligne("duree", "non-fait")]))!.phrase).toBe("1 point n'a pas pu être vérifié.");
  });

  it("ligne mal formée écartée, message borné, aucun montant", () => {
    const v = vueBilan(projet([null, "x", { cle: "a" }, ligne("duree", "reussi", "x".repeat(500)), ligne("debit", "averti", "12 centimes de plus"), ligne("taille", "averti", "1,20 € de plus"), ligne("format", "averti", "Environ 2 euros")]))!;
    expect(v.lignes.map((l) => l.cle)).toEqual(["duree"]);
    expect(v.lignes[0].message).toHaveLength(200);
    expect(vueBilan(projet([]), [alerte("8 centimes")])!.lignes).toEqual([]);
  });

  it("une alerte hors bilan reste dite, une seule fois ; info ignorée", () => {
    const v = vueBilan(projet([ligne("duree", "averti", "Durée décalée")]), [alerte("Durée décalée"), alerte("Phrase absente du montage", "bloquant"), alerte("Un mot a peut-être été coupé"), alerte("Pour information", "info")])!;
    expect(v.lignes.map((l) => [l.message, l.etat])).toEqual([["Phrase absente du montage", "defaut"], ["Durée décalée", "a-regarder"], ["Un mot a peut-être été coupé", "a-regarder"]]);
  });

  it("ce qui manque à la vidéo est dit, sans doublon avec l'alerte de la chaîne", () => {
    const sauts = [{ brique: "cartes", message: "le rendu a échoué" }];
    const v = vueBilan(projet([], { sauts, version: "partielle" }), [alerte("1 élément non fait — cartes : le rendu a échoué")])!;
    expect(v.lignes.map((l) => l.message)).toEqual(["1 élément non fait — cartes : le rendu a échoué", "La vidéo est livrée sans sous-titres ni cartes."]);
    expect(vueBilan(projet([], { sauts: [], version: "partielle", habillage: { sortieCle: "k" } }))!.lignes).toEqual([]);
  });

  it("un montant cité entre guillemets n'efface pas l'alerte", () => {
    const cite = "passage entendu deux fois : « notre offre à 20 euros… »";
    const coupe = "un mot a peut-être été coupé : « à 20 €";
    const v = vueBilan(projet([ligne("coupes-prudence", "averti", cite)]), [alerte(coupe)])!;
    expect(v.lignes.map((l) => l.message)).toEqual([cite, coupe]);
    expect(v.phrase).toBe("2 points à regarder avant de publier.");
    // Un montant hors citation reste écarté.
    expect(vueBilan(projet([ligne("debit", "averti", "« essai » : 12 centimes")]))!.lignes).toEqual([]);
  });

  it("les cases à cocher sont celles qui manquent à cause du bilan, jamais droits ni mention", () => {
    expect(vueBilan(projet(toutBon))!.casesACocher).toEqual([]);
    const image = toutBon.map((l) => (l.cle === "taille" ? ligne("taille", "rate") : l));
    expect(vueBilan(projet(image))!.casesACocher).toEqual(["image"]);
    const rien = { controleFin: { version: 1, lignes: [ligne("niveau-sonore", "rate")], sousTitres: {} } };
    expect(vueBilan(rien)!.casesACocher).toEqual(["image", "son", "sousTitres"]);
  });
});

describe("C-17b : titres qui manquaient", () => {
  it("netteté de l'image et aide de Claude", () => {
    const vue = vueBilan({ controleFin: { lignes: [{ cle: "nettete", etat: "averti", message: "Image un peu floue." }, { cle: "reprises-claude", etat: "reussi", message: "Deux reprises." }] } })!;
    expect(vue.lignes.map((l) => l.titre)).toEqual(["Netteté de l'image", "Aide de Claude"]);
  });
});
