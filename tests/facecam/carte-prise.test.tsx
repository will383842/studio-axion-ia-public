/** X-18b : la carte « Effacer la prise ? » et la ligne des réglages (rendu serveur, sans jsdom). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CartePrise, type ProprietesCartePrise } from "@/components/facecam/parcours/CartePrise";
import { GardePrises } from "@/components/facecam/GardePrises";

const rendre = (p: Partial<ProprietesCartePrise>) =>
  renderToStaticMarkup(createElement(CartePrise, { etat: { statut: "demandee", le: "2027-01-31T08:00:00.000Z" }, octets: 4_200_000_000, repondre: async () => ({ ok: true }), ...p }))
    .replace(/&#x27;/g, "'")
    .replace(/[  ]/g, " ");

const ligne = (jours: number | null, reel: boolean) => renderToStaticMarkup(createElement(GardePrises, { jours, reel })).replace(/&#x27;/g, "'");

const presente = (cle: string) => ({ cle, octets: 4_200_000_000, principal: "present" as const, secours: "present" as const });

describe("la carte", () => {
  it("la question, le poids, les conséquences, les deux réponses", () => {
    const html = rendre({});
    for (const t of [
      "Effacer la prise ?",
      "4,2 Go",
      "La vidéo finie reste. Vous ne pourrez plus changer les coupes, le son, l'image ni les formats sans renvoyer la prise. C'est définitif, copie de secours comprise.",
      "Le montage garde votre image.",
      "Oui, effacer",
      "Non, garder",
    ])
      expect(html).toContain(t);
    expect(html).not.toContain("Confirmer l'effacement");
  });

  it("une seconde confirmation dans la carte", () => {
    const html = rendre({ confirmationOuverte: true });
    expect(html).toContain("Confirmer l'effacement");
    expect(html).toContain("Non, garder");
  });

  it("à blanc : ce qui serait parti, et rien n'a été effacé", () => {
    const html = rendre({ etat: { statut: "demandee", le: "x", aBlanc: { aEffacer: [presente("a")], gardees: [{ raison: "partagee", nombre: 2 }] } } });
    expect(html).toContain("Essai : 1 fichier, 4,2 Go, présent dans les deux copies, serait effacé. 2 fichiers seraient gardés, car une autre vidéo s'en sert. Rien n'a été effacé.");
  });

  it("secours non configuré : la carte le dit", () => {
    expect(rendre({ secoursAbsent: true })).toContain("La copie de secours n'est pas configurée : rien ne peut être effacé.");
  });

  it("en cours, effacée, échec, gardée", () => {
    expect(rendre({ etat: { statut: "a-effacer", ouiLe: "x", cles: ["a"], essais: 0 } })).toContain("Effacement en cours");
    expect(rendre({ etat: { statut: "a-effacer", ouiLe: "x", cles: ["a"], essais: 0 } })).toContain("Non, garder");
    expect(rendre({ etat: { statut: "effacee", le: "2027-02-03T08:00:00.000Z", cles: ["a"] } })).toContain("Prise effacée le 3 février 2027.");
    const echec = rendre({ etat: { statut: "echec", ouiLe: "x", cles: ["a"], restes: ["a"], message: "La prise n'a pas pu être effacée." } });
    expect(echec).toContain("La prise n'a pas pu être effacée.");
    expect(echec).toContain("Réessayer");
    expect(rendre({ etat: { statut: "gardee", jusquAu: "x" } })).toBe("");
  });

  it("aucune clé de stockage à l'écran", () => {
    expect(rendre({ etat: { statut: "demandee", le: "x", aBlanc: { aEffacer: [presente("studio/dev/rush/a/b.mov")], gardees: [] } } })).not.toContain("studio/");
  });
});

describe("la ligne des réglages", () => {
  it("sans durée, avec durée, à blanc", () => {
    expect(ligne(null, false)).toContain("Prises gardées sans limite");
    expect(ligne(null, true)).not.toContain("Essai à blanc");
    expect(ligne(30, false)).toContain("Question posée après 30 jours. Rien n'est effacé sans votre oui.");
    expect(ligne(30, false)).toContain("Essai à blanc");
    expect(ligne(30, true)).not.toContain("Essai à blanc");
  });
});
