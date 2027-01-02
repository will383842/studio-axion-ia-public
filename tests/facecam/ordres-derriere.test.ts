/** X-24c, partie pure : comprendre les phrases, sans rien appliquer. */
import { describe, expect, it } from "vitest";
import { ordreDerriere } from "@/moteurs/montage-facecam/monteur/ordres-derriere";

const sans = { pose: false, instantSec: 12 };
const avec = { pose: true, instantSec: 12 };
const UN_COURT = { dire: "Un seul mot court, ou un chiffre." };

describe("X-24c · ordreDerriere", () => {
  it("un mot entre guillemets et son instant", () => {
    expect(ordreDerriere("Mets « 80 % » derrière moi à 0:20.", sans)).toEqual({ ordre: { type: "poser", mot: "80 %", instantSec: 20 } });
    expect(ordreDerriere('écris "SIMPLE" derrière ma tête à 1:05', sans)).toEqual({ ordre: { type: "poser", mot: "SIMPLE", instantSec: 65 } });
  });
  it("« ici » : l'instant du lecteur, le mot sera demandé ensuite", () => {
    expect(ordreDerriere("mets le titre derrière ma tête ici", sans)).toEqual({ ordre: { type: "poser", instantSec: 12 } });
    expect(ordreDerriere("Mets le mot derrière moi ici", sans)).toEqual({ ordre: { type: "poser", instantSec: 12 } });
  });
  it("déjà un mot : refus, le premier reste", () => {
    expect(ordreDerriere("mets « NON » derrière moi", avec)).toEqual({ dire: "Un seul par vidéo : enlevez l'autre d'abord." });
  });
  it("plus haut, plus bas : seulement avec un mot posé", () => {
    expect(ordreDerriere("plus haut", avec)).toEqual({ ordre: { type: "hauteur", sens: "plus-haut" } });
    expect(ordreDerriere("mets le mot un peu plus bas", avec)).toEqual({ ordre: { type: "hauteur", sens: "plus-bas" } });
    expect(ordreDerriere("plus haut", sans)).toBeNull();
    expect(ordreDerriere("plus bas", sans)).toBeNull();
  });
  it("retirer", () => {
    expect(ordreDerriere("enlève le mot derrière moi", sans)).toEqual({ ordre: { type: "retirer" } });
    expect(ordreDerriere("enlève-le", avec)).toEqual({ ordre: { type: "retirer" } });
    expect(ordreDerriere("enlève-le", sans)).toBeNull();
  });
  it("plus d'un mot, plus de 8 signes", () => {
    expect(ordreDerriere("mets « très bon » derrière moi", sans)).toEqual(UN_COURT);
    expect(ordreDerriere("mets « EXTRAORDINAIRE » derrière moi", sans)).toEqual(UN_COURT);
  });
  it.each([
    "la table derrière moi est en bois", "coupe quand je regarde derrière moi", "derrière moi il y a une fenêtre", "enlève le bruit derrière moi",
    "mets la musique derrière", "floute derrière moi", "ce qu'il y a derrière ce chiffre", "mets un sous-titre quand je dis derrière moi",
    "enlève la personne derrière moi", "mets le mot derrière moi et coupe la fin", "floute mon fond", "change le décor",
  ])("« %s » : pas un ordre", (phrase) => {
    expect(ordreDerriere(phrase, sans)).toBeNull();
    expect(ordreDerriere(phrase, avec)).toBeNull();
  });
  it("les mots entre guillemets ne sont jamais lus comme un ordre", () => {
    expect(ordreDerriere("« enlève le mot derrière moi »", avec)).toBeNull();
  });
});
