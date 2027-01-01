import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { destinationEnvoi, destinationNouvelle, destinationVideo } from "@/domaine/adresses-facecam";
import { lienEcrireTexte, lienRetourAvecVersion, retourValide } from "@/domaine/retour-video";
import type { StatutVideo } from "@/domaine/types";

const STATUTS: Record<StatutVideo, true> = { brouillon: true, maquette: true, en_file: true, en_fabrication: true, prete: true, echec: true, annulee: true, archivee: true };
const TOUS = Object.keys(STATUTS) as StatutVideo[];
const ECRAN_UNIQUE: StatutVideo[] = ["en_file", "en_fabrication", "echec", "annulee"];

describe("destinationNouvelle (/nouvelle/facecam)", () => {
  it("sans paramètre ou avec un texte du générateur : l'écran unique", () => {
    expect(destinationNouvelle({})).toBe("/face-camera");
    expect(destinationNouvelle({ variante: "v-1" })).toBe("/face-camera?variante=v-1");
  });

  it.each(TOUS)("reprendre un brouillon au statut %s", (statut) => {
    const attendu = ECRAN_UNIQUE.includes(statut) ? "/face-camera/b1" : null;
    expect(destinationNouvelle({ brouillon: "b1" }, { id: "b1", statut })).toBe(attendu);
    // Le retour du générateur vers un vrai brouillon reste dans l'assistant, qui seul sait le rouvrir.
    expect(destinationNouvelle({ brouillon: "b1", variante: "v" }, { id: "b1", statut })).toBe(attendu);
  });

  it("brouillon introuvable : l'assistant, comme aujourd'hui", () => {
    expect(destinationNouvelle({ brouillon: "absent", variante: "v" })).toBeNull();
  });

  it.each(["modele", "script", "idee"] as const)("un texte choisi (%s) n'est pas perdu : assistant", (cle) => {
    expect(destinationNouvelle({ [cle]: "x" })).toBeNull();
    expect(destinationNouvelle({ [cle]: "x", variante: "v" })).toBeNull();
  });

  it("paramètre vide ou répété : ignoré", () => {
    expect(destinationNouvelle({ variante: "", brouillon: "", script: "", idee: "", modele: "" })).toBe("/face-camera");
    expect(destinationNouvelle({ variante: ["a", "b"] as unknown as string })).toBe("/face-camera");
  });

  it("une valeur piégée reste une valeur", () => {
    expect(destinationNouvelle({ variante: "//site" })).toBe("/face-camera?variante=%2F%2Fsite");
    expect(destinationNouvelle({ variante: "../x&etape=envoi" })).toBe("/face-camera?variante=..%2Fx%26etape%3Denvoi");
  });
});

describe("destinationEnvoi et destinationVideo", () => {
  it("l'envoi s'ouvre sur l'écran unique", () => {
    expect(destinationEnvoi("v-1")).toBe("/face-camera?variante=v-1&etape=envoi");
    expect(destinationEnvoi("a/b?c")).toBe("/face-camera?variante=a%2Fb%3Fc&etape=envoi");
  });

  it.each(TOUS)("une vidéo face caméra au statut %s", (statut) => {
    expect(destinationVideo({ id: "x", formatId: "facecam", statut })).toBe(ECRAN_UNIQUE.includes(statut) ? "/face-camera/x" : null);
  });

  it.each(["facecam-animee", "demo-facecam", "video-importee", "cas-concret"])("%s : sa page d'aujourd'hui, à tout statut", (formatId) => {
    for (const statut of TOUS) expect(destinationVideo({ id: "x", formatId, statut })).toBeNull();
  });

  it("aucune boucle : aucune destination n'est une porte qui redirige encore", () => {
    const arrivees = [
      destinationNouvelle({}),
      destinationNouvelle({ variante: "v" }),
      destinationEnvoi("v"),
      ...TOUS.flatMap((statut) => [destinationNouvelle({ brouillon: "x" }, { id: "x", statut }), destinationVideo({ id: "x", formatId: "facecam", statut })]),
    ].filter((a) => a !== null);
    for (const a of arrivees) expect(a).toMatch(/^\/face-camera([/?]|$)/);
    expect(destinationVideo({ id: "..", formatId: "facecam", statut: "echec" })).toBeNull();
  });
});

describe("retour depuis le générateur", () => {
  it("accepte l'écran unique", () => {
    for (const r of ["/face-camera", "/face-camera?variante=v_1-a"]) expect(retourValide(r)).toBe(r);
    expect(lienEcrireTexte({ retour: "/face-camera" })).toBe("/ecrire/atelier?retour=%2Fface-camera");
    expect(lienRetourAvecVersion("/face-camera", "v2")).toBe("/face-camera?variante=v2");
  });

  it("la version choisie remplace l'ancienne : un seul paramètre", () => {
    expect(lienRetourAvecVersion("/face-camera?variante=v1", "v2")).toBe("/face-camera?variante=v2");
  });

  it.each(["https://site.example/face-camera", "//face-camera", "/face-camera/../x", "/face-camera/abc", "/face-camera-animee", "/face-camera?etape=envoi", "/face-camera?variante=", "/face-camera?variante=a&x=1"])("refuse %s", (r) => {
    expect(retourValide(r)).toBeUndefined();
  });
});

describe("le tableau des anciens écrans", () => {
  const lignes = readFileSync("docs/facecam/ANCIENS-ECRANS.md", "utf-8").split("\n").filter((l) => l.startsWith("|"));

  it("une ligne par écran, sans case vide", () => {
    for (const l of lignes) {
      const cases = l.split("|").slice(1, -1);
      expect(cases).toHaveLength(2);
      for (const c of cases) expect(c.trim()).not.toBe("");
    }
    const ecrans = lignes.map((l) => l.split("|")[1]).join(" ");
    for (const e of ["/nouvelle/facecam", "/envoyer/", "/videos/<id>", "/face-camera-animee", "/demo-facecam", "/ecrire/tournage", "/lecture", "/retouche-prise", "/aide-chat", "Mon monteur", "/bibliotheque/animations", "Envoi en pause", "/formats/facecam", "notificationFacecam", "idées"]) {
      expect(ecrans).toContain(e);
    }
  });
});
