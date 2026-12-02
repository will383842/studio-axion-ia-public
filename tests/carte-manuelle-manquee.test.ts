/** Une ligne locale manuelle « programmée » au jour passé s'affiche « Manquée » ; affichage seulement. Données fictives. */
import { describe, expect, it } from "vitest";
import { LIBELLES_ENVOI } from "@/components/calendrier/apercu-reseau";
import { phraseEtat } from "@/components/calendrier/FicheEntree";
import { libelleEtat } from "@/domaine/plan-editorial/statuts";
import { estManuelleManquee } from "@/domaine/carte-manuelle-manquee";
import { entreeDepuisPublication, etatAffiche } from "@/components/calendrier/apercu-reseau";

const A = (o: object = {}) => ({ id: "pub_envoi:vis_1:instagram:v0", reseau: "instagram", visuelId: "vis_1", via: "manuel", statut: "programmee", date: "2026-11-30T11:30:00.000Z", texte: "Texte fictif", ...o });
const MAINTENANT = "2026-12-02T09:00:00.000Z";

describe("carte manuelle manquée", () => {
  it("manuelle programmée au jour passé : manquée", () => {
    expect(estManuelleManquee(A(), MAINTENANT)).toBe(true);
    expect(etatAffiche(A(), MAINTENANT)).toBe("manquee");
    expect(entreeDepuisPublication(A() as never, MAINTENANT).etat).toBe("manquee");
  });
  it("sans horloge fournie : état inchangé", () => {
    expect(etatAffiche(A())).toBe("programme");
  });
  it("jour futur ou jour même : inchangée", () => {
    expect(estManuelleManquee(A({ date: "2026-12-05T11:30:00.000Z" }), MAINTENANT)).toBe(false);
    expect(estManuelleManquee(A({ date: "2026-12-02T05:00:00.000Z" }), MAINTENANT)).toBe(false);
    expect(etatAffiche(A({ date: "2026-12-05T11:30:00.000Z" }), MAINTENANT)).toBe("programme");
  });
  it("publiée : inchangée", () => {
    expect(estManuelleManquee(A({ statut: "publiee" }), MAINTENANT)).toBe(false);
    expect(etatAffiche(A({ statut: "publiee" }), MAINTENANT)).toBe("publie");
  });
  it("suivie par Zernio (idExterne, etatEnvoi, canalId) : inchangée", () => {
    expect(estManuelleManquee(A({ idExterne: "z1" }), MAINTENANT)).toBe(false);
    expect(estManuelleManquee(A({ etatEnvoi: "envoye" }), MAINTENANT)).toBe(false);
    expect(estManuelleManquee(A({ canalId: "c1" }), MAINTENANT)).toBe(false);
  });
  it("envoi pub-<id> ou via zernio : inchangé", () => {
    expect(estManuelleManquee(A({ id: "pub-b1" }), MAINTENANT)).toBe(false);
    expect(estManuelleManquee(A({ via: "zernio" }), MAINTENANT)).toBe(false);
  });
  it("minuit de Paris : le jour de Paris décide, pas le jour UTC", () => {
    // 2026-12-01T23:30Z = 2 décembre 00:30 à Paris ; « maintenant » = 2 décembre 10:00 Paris.
    expect(estManuelleManquee(A({ date: "2026-12-01T23:30:00.000Z" }), "2026-12-02T09:00:00.000Z")).toBe(false);
    // 2026-12-01T22:30Z = 1er décembre 23:30 Paris : jour passé.
    expect(estManuelleManquee(A({ date: "2026-12-01T22:30:00.000Z" }), "2026-12-02T09:00:00.000Z")).toBe(true);
    // « maintenant » 2026-12-01T23:10Z = déjà le 2 à Paris : la carte du 1er (12:00Z) est passée, alors que le jour UTC est le même.
    expect(estManuelleManquee(A({ date: "2026-12-01T12:00:00.000Z" }), "2026-12-01T23:10:00.000Z")).toBe(true);
    expect(estManuelleManquee(A({ date: "2026-12-01T12:00:00.000Z" }), "2026-12-01T22:50:00.000Z")).toBe(false);
  });
  it("date illisible : inchangée", () => {
    expect(estManuelleManquee(A({ date: "n'importe quoi" }), MAINTENANT)).toBe(false);
  });
});

describe("libellé et phrase de fiche", () => {
  it("« Manquée » vient de la table d'envoi et la fiche explique", () => {
    expect(LIBELLES_ENVOI.manquee?.libelle).toBe("Manquée");
    expect(libelleEtat("manquee", LIBELLES_ENVOI).libelle).toBe("Manquée");
    expect(phraseEtat({ etat: "manquee", jour: "2026-11-30" } as never)).toBe("Jour passé : elle n'est jamais partie. Rien n'a été envoyé.");
  });
  it("envoiConnu : jamais manquée", () => {
    expect(estManuelleManquee(A({ envoiConnu: true }), MAINTENANT)).toBe(false);
  });
});

describe("carte manuelle manquée : garde-fous", () => {
  it("urlPubliee renseignée : jamais manquée", () => {
    expect(estManuelleManquee(A({ urlPubliee: "https://exemple.test/p" }), MAINTENANT)).toBe(false);
  });
  it("videoId renseigné : jamais manquée", () => {
    expect(estManuelleManquee(A({ videoId: "vid_1" }), MAINTENANT)).toBe(false);
  });
  it("visuelId absent : jamais manquée", () => {
    expect(estManuelleManquee(A({ visuelId: undefined }), MAINTENANT)).toBe(false);
  });
});

