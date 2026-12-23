/**
 * Fin « un premier échange gratuit » : détection de la nouvelle phrase, anciens projets « rendez-vous » inchangés, lien
 * vers la page d'appel. Tout est pur : aucun appel réel.
 */
import { describe, expect, it } from "vitest";
import { TABLE_FINS_DIAGNOSTIC } from "@/briques/fins/table-diagnostic";
import type { ReseauCas } from "@/formats/cas-concret";
import { trouverCas } from "@/formats/cas-concret/catalogue";
import { lireEntreesCasConcret } from "@/moteurs/montage-cas-concret/etapes";
import { DIT_FIN_PREMIER_ECHANGE, DIT_FIN_RENDEZ_VOUS, lireFinDemandee } from "@/moteurs/montage-cas-concret/fin-choisie";
import { liensSuivis, planDesFins, RAISON_MOT_VERS_ECHANGE } from "@/moteurs/montage-cas-concret/fins";
import { premierCommentaireSelon } from "@/moteurs/montage-cas-concret/publication";
import { TOURNURES_APPEL } from "@/moteurs/montage-cas-concret/regles";
import { estDemande } from "@/moteurs/montage-tableau/fidelite-texte";
import { estBouton } from "@/moteurs/montage-tableau/mise-en-page-v3";
import { PHRASES_APPEL } from "@/moteurs/montage-tableau/regles";
import { ACTIONS } from "@/domaine/scripts-tableau-controles";

const CAS = trouverCas("contact-vers-crm")!;
const TOUS: ReseauCas[] = ["facebook", "instagram", "tiktok", "linkedin"];
const plan = (finDemandee: "rendez-vous" | "premier-echange", avecMot = false) =>
  planDesFins({ reseaux: TOUS, offre: CAS.offre, ...(CAS.nature ? { nature: CAS.nature } : {}), mot: CAS.mot, avecMot, motSur: [], table: TABLE_FINS_DIAGNOSTIC, finDemandee });

describe("détection de la nouvelle phrase", () => {
  it("reconnue comme appel, bouton, demande et action ; les anciennes le restent", () => {
    for (const t of [DIT_FIN_PREMIER_ECHANGE, "Réservez un appel de diagnostic."]) {
      expect(estBouton(t), t).toBe(true);
      expect(estDemande(t), t).toBe(true);
      expect(ACTIONS.find((a) => a.famille === "diagnostic")!.motif.test(t.toLowerCase()), t).toBe(true);
    }
    expect(TOURNURES_APPEL).toEqual(expect.arrayContaining(["diagnostic gratuit", "premier échange gratuit"]));
    expect(PHRASES_APPEL).toEqual(expect.arrayContaining(["reservez un appel", "reservez un premier echange"]));
  });
});

describe("fin choisie", () => {
  it("lit les deux valeurs, et elles seules", () => {
    for (const v of ["rendez-vous", "premier-echange"] as const) {
      expect(lireFinDemandee(v)).toBe(v);
      expect(lireEntreesCasConcret({ casConcret: { casId: CAS.id, reseaux: TOUS, finDemandee: v } }).finDemandee).toBe(v);
    }
    expect(lireFinDemandee("autre")).toBeUndefined();
  });

  it("« premier-echange » : la phrase puis le lien, sur chaque réseau, sans mot interdit", () => {
    const p = plan("premier-echange");
    expect(p.sansFin).toEqual([]);
    for (const f of p.fins) {
      expect(f.appels[0]!.dit).toBe("Réservez un premier échange gratuit.");
      expect(f.appels[1]!.type).toBe("lien");
      expect(f.ecrans.map((e) => e.type)).toEqual(["diagnostic", "lien"]);
      expect(JSON.stringify([f.appels.map((a) => [a.dit, a.ecran]), f.ecrans.map((e) => e.texteDit)])).not.toMatch(/diagnostic gratuit|appel de diagnostic|offert|sans engagement|minutes|€/i);
    }
    expect(plan("premier-echange", true).reduites.map((r) => r.raison)).toContain(RAISON_MOT_VERS_ECHANGE);
  });

  it("anciens projets « rendez-vous » : phrases et écrans inchangés", () => {
    const p = plan("rendez-vous");
    expect(p.fins.flatMap((f) => f.appels.map((a) => a.dit)).filter((d) => d === DIT_FIN_RENDEZ_VOUS).length).toBe(p.fins.length);
    expect(p.fins.flatMap((f) => f.ecrans).filter((e) => e.type === "lien").map((e) => ("bulle" in e ? e.bulle : ""))).toEqual(
      expect.arrayContaining(["Diagnostic gratuit · lien dans le profil", "Diagnostic gratuit · lien en commentaire"]),
    );
  });

  it("lien : /fr/appel pour la nouvelle fin, /fr/diagnostic pour les autres", () => {
    for (const lien of Object.values(liensSuivis(TOUS, 42, "clients", "premier-echange"))) expect(new URL(lien).pathname).toBe("/fr/appel");
    for (const fin of ["rendez-vous", undefined] as const)
      for (const lien of Object.values(liensSuivis(TOUS, 42, "clients", fin))) expect(new URL(lien).pathname).toBe("/fr/diagnostic");
  });

  it("premier commentaire : suit la demande de la fin", () => {
    expect(premierCommentaireSelon({ dit: DIT_FIN_PREMIER_ECHANGE }, "L")).toBe("Réservez un premier échange gratuit : L");
    expect(premierCommentaireSelon({ id: "fin-if-rdv-45", dit: DIT_FIN_RENDEZ_VOUS }, "L")).toBe("Votre diagnostic gratuit, en quelques minutes : L");
    expect(premierCommentaireSelon({ id: "fin-iv-appel-accompagnement-01", dit: "Réservez un appel." }, "L")).toBe("Réservez un premier échange gratuit : L");
  });
});
