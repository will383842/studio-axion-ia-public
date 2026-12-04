/** T11 PR1 : contrôles purs d'un guide. Aucun réseau ni base. Les mots interdits sont recomposés (jamais écrits d'un bloc). */
import { describe, expect, it } from "vitest";
import { controlerGuideComplet } from "@/domaine/guides-pdf/controles-guide";

const J = (...p: string[]) => p.join("");
const sec = (titre: string, texte: string) => ({ titre, paragraphes: [texte], puces: [] as string[] });
const SAIN = {
  titre: "Bien préparer sa facture",
  sections: [
    sec("Les mentions utiles", "Une facture claire évite surtout des relances : relisez chaque ligne."),
    sec("Le bon réflexe", "L'équipe comptable vérifie la date, le numéro et le destinataire avant l'envoi."),
    sec("Après l'envoi", "Notez la date d'envoi et prévoyez un rappel poli si besoin."),
  ],
};
const avec = (texte: string) => ({ ...SAIN, sections: [...SAIN.sections, sec("Ajout", texte)] });
const codes = (c: Parameters<typeof controlerGuideComplet>[0]) => controlerGuideComplet(c).defauts.map((d) => d.code);

describe("controlerGuideComplet", () => {
  it("laisse passer un guide sain (« équipe » dans un autre sens que celui du site)", () => {
    expect(controlerGuideComplet(SAIN)).toEqual({ ok: true, defauts: [] });
  });

  it("(a) refuse un mot interdit des guides", () => {
    expect(codes(avec(J("Vous êtes ", "abonn", "é au compte.")))).toContain("mot-interdit-guide");
    expect(codes(avec("Un résultat sans risque pour tous."))).toContain("interdit-propre-guide");
  });

  it("(b) refuse les textes interdits du site", () => {
    expect(codes(avec(J("Société ", "O", "Ü", " basée à Tallinn.")))).toContain("texte-interdit-site");
    expect(codes(avec(J("Un texte ", "généré par ", "IA", ".")))).toContain("texte-interdit-site");
    expect(codes(avec(J("Williams ", "seul", " fait tout.")))).toContain("texte-interdit-site");
  });

  it("(c) refuse un prix ou un montant", () => {
    expect(codes(avec(J("Comptez 49 ", "euros", " par mois.")))).toContain("prix");
    expect(codes(avec("Prix : 120 HT."))).toContain("prix");
  });

  it("(d) refuse les chiffres non sourcés", () => {
    expect(codes(avec("La journée dure 7 heures."))).toContain("chiffre-non-source");
    expect(codes(avec("9 sur 10 entreprises le font."))).toContain("statistique-non-sourcee");
    expect(codes(avec("9 entreprises sur 10 le font."))).toContain("statistique-non-sourcee");
    expect(codes(avec("Neuf entreprises sur 10 le font."))).toContain("statistique-non-sourcee");
    expect(codes(avec("Selon une étude récente, tout change."))).toContain("statistique-non-sourcee");
  });

  it("(e) refuse les faux témoignages", () => {
    expect(codes(avec("« Ce guide a changé ma façon de travailler », Marie Dupont."))).toContain("faux-temoignage");
    expect(codes(avec("Nos clients disent que c'est simple."))).toContain("faux-temoignage");
    expect(codes(avec("Paul Martin explique : « Très pratique pour mon quotidien »."))).toContain("faux-temoignage");
  });

  it("(e) refuse une attribution « Prénom, fonction : citation » sans verbe", () => {
    expect(codes(avec("Jean, dirigeant : « Ça a tout changé »"))).toContain("faux-temoignage");
    expect(codes(avec("Marie Dupont, gérante de PME : « Un vrai gain de temps »"))).toContain("faux-temoignage");
    expect(codes(avec("Marie, gérante d'une boulangerie : « Un vrai gain de temps »"))).toContain("faux-temoignage");
  });

  it("n'accuse pas les mots-étiquettes (Astuce, Conseil…) de faux témoignage", () => {
    expect(codes(avec("Astuce, à retenir : « relisez »"))).not.toContain("faux-temoignage");
    expect(codes(avec("Conseil, en bref : « relisez chaque ligne avant l'envoi »"))).not.toContain("faux-temoignage");
    expect(codes(avec("Bon à savoir, en pratique : « relisez »"))).not.toContain("faux-temoignage");
  });

  it("(d) ne signale pas les faux positifs de statistique", () => {
    for (const t of ["Étape 3 sur 5 : relisez.", "Prévoyez 3 étapes.", "Cela change en 2027."]) {
      expect(codes(avec(t))).not.toContain("statistique-non-sourcee");
    }
  });

  it("(f) ne signale pas « à remplir » / « à compléter » dans une phrase ordinaire", () => {
    expect(codes(avec("Le formulaire est à remplir avant l'envoi."))).not.toContain("texte-exemple");
    expect(codes(avec("Voici les pièces à compléter au dossier."))).not.toContain("texte-exemple");
  });

  it("(d) un pourcentage est refusé par la règle des guides (comportement voulu)", () => {
    // Les guides n'affichent aucun pourcentage : la règle partagée (controlerTexteGuide) le refuse, sourcé ou non.
    expect(codes(avec("Un gain de 30 % de temps."))).toContain("mot-interdit-guide");
  });

  it("(d) une durée de rendez-vous n'est pas un faux positif", () => {
    expect(codes(avec("Prévoyez un rendez-vous de 45 min avec votre comptable."))).not.toContain("chiffre-non-source");
    // Le rendez-vous gratuit du Studio reste contrôlé.
    expect(codes(avec("Le rendez-vous gratuit dure 45 min."))).toContain("chiffre-non-source");
  });

  it("(e) accepte une citation sans client nommé", () => {
    expect(codes(avec("Le mot « facture » vient du latin."))).toEqual([]);
  });

  it("(f) refuse une structure incomplète", () => {
    expect(codes({ titre: "", sections: SAIN.sections })).toContain("titre-absent");
    expect(codes({ titre: "Court", sections: SAIN.sections.slice(0, 2) })).toContain("sections-insuffisantes");
    expect(codes({ titre: "Vide", sections: [...SAIN.sections, { titre: "Rien", paragraphes: [" "], puces: [] }] })).toContain("section-vide");
    expect(codes(avec("Lorem ipsum dolor sit amet."))).toContain("texte-exemple");
    expect(codes(avec("Section [à compléter]."))).toContain("texte-exemple");
    expect(codes(avec("À COMPLÉTER"))).toContain("texte-exemple");
    expect(codes(avec(J("TO", "DO", " relire.")))).toContain("texte-exemple");
    expect(codes(avec(J("XX", "X")))).toContain("texte-exemple");
  });
});
