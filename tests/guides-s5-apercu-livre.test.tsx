/** Guide livre S5 : aperçu du livre (lecture seule), validation par empreinte, pastille avec pages. Aucun réseau, aucune base. */
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { attendre, monter, trouver } from "./aides/crochets-factices";
import { ApercuLivre } from "@/components/guides/apercu-livre";
import { PREFIXE_PARAM_REDACTION, identifiantMot } from "@/services/guides-redaction";
import { empreinteGuide } from "@/domaine/guides-pdf/guide-contenu";
import type { ContenuGuideV2 } from "@/domaine/guides-pdf/guide-contenu-v2";
import { calculerPastille, texteDePastille } from "@/domaine/guides-pdf/pastille-guide";
import { lireGuideDuMot, validerGuide, type DepsFabrique } from "@/services/guides-fabrique";

const faux = vi.hoisted(() => ({ actif: false }));
vi.mock("react", async (o) => {
  const vrai = await o<typeof import("react")>();
  const f = (await import("./aides/crochets-factices")).crochets;
  const choisir = <T,>(nom: keyof typeof f) => ((...a: unknown[]) => ((faux.actif ? f[nom] : vrai[nom as keyof typeof vrai]) as (...x: unknown[]) => T)(...a));
  return { ...vrai, useState: choisir("useState"), useRef: choisir("useRef"), useMemo: choisir("useMemo"), useCallback: choisir("useCallback"), useEffect: choisir("useEffect"), useTransition: choisir("useTransition") };
});

const LIVRE = (JSON.parse(readFileSync("tests/fixtures/guide-v2-exemple.json", "utf8")) as { contenu: ContenuGuideV2 }).contenu;
const MOT = "facture";
const ID = identifiantMot(MOT)!;

function monterService(contenu: unknown = LIVRE, statut = "À valider") {
  const magasin = new Map<string, unknown>();
  magasin.set(PREFIXE_PARAM_REDACTION + ID, { versions: [{ version: 1, statut, empreinte: "x", modele: "m", creeLe: "t", contenu }] });
  const ecritures: string[] = [];
  const d = {
    env: { GUIDES_FABRIQUE_ECRAN: "true" },
    lireParametre: async (id: string) => magasin.get(id) ?? null,
    ecrireParametre: async (id: string, v: unknown) => {
      ecritures.push(id);
      magasin.set(id, v);
    },
    journaliser: async () => {},
    maintenant: () => "2026-12-03T10:00:00.000Z",
  } as unknown as DepsFabrique;
  return { d, magasin, ecritures };
}
const statutStocke = (m: Map<string, unknown>) => (m.get(PREFIXE_PARAM_REDACTION + ID) as { versions: { statut: string }[] }).versions[0]!.statut;

describe("lecture du livre", () => {
  it("expose le livre v2 et son empreinte ; l'affichage v1 reste la projection", async () => {
    const { d } = monterService();
    const r = await lireGuideDuMot(MOT, d);
    if (!r.ok) throw new Error("refus");
    expect(r.vue.livre).toEqual({ version: 1, empreinte: empreinteGuide(LIVRE), contenu: LIVRE });
    expect(r.vue.derniere?.contenu.sections.length).toBeGreaterThan(0);
  });
  it("un guide v1 n'a pas de livre", async () => {
    const { d } = monterService({ titre: "T", sections: [{ titre: "S", paragraphes: ["P."], puces: [] }] });
    const r = await lireGuideDuMot(MOT, d);
    expect(r.ok && r.vue.livre).toBeNull();
  });
});

describe("lecture du livre : relecture par le schéma", () => {
  it("un brouillon v2 avec un lien non https n'est pas exposé (livre: null)", async () => {
    const vilain = { ...LIVRE, chiffres: [{ ...LIVRE.chiffres[0]!, url: "javascript:alert(1)" }] };
    const { d } = monterService(vilain);
    const r = await lireGuideDuMot(MOT, d);
    expect(r.ok && r.vue.livre).toBeNull();
  });
});

describe("validation par empreinte", () => {
  it("empreinte identique : validé", async () => {
    const { d, magasin } = monterService();
    const r = await validerGuide({ mot: MOT, version: 1, empreinte: empreinteGuide(LIVRE), toutLu: true }, d);
    expect(r.ok).toBe(true);
    expect(statutStocke(magasin)).toBe("Validé");
  });
  it("empreinte différente : refus explicite, rien d'écrit", async () => {
    const { d, ecritures, magasin } = monterService();
    const r = await validerGuide({ mot: MOT, version: 1, empreinte: "0".repeat(64), toutLu: true }, d);
    expect(r).toMatchObject({ ok: false, raison: "guide_change" });
    expect(r.phrase).toContain("a changé");
    expect(r.phrase).toContain("rechargez");
    expect(ecritures).toEqual([]);
    expect(statutStocke(magasin)).toBe("À valider");
  });
  it("le brouillon a changé après l'affichage : refus", async () => {
    const { d, magasin } = monterService();
    const vue = await lireGuideDuMot(MOT, d);
    const vues = vue.ok ? vue.vue.livre!.empreinte : "";
    const modifie = { ...LIVRE, conclusion: LIVRE.conclusion + " Ajout." };
    magasin.set(PREFIXE_PARAM_REDACTION + ID, { versions: [{ version: 1, statut: "À valider", empreinte: "x", modele: "m", creeLe: "t", contenu: modifie }] });
    expect(await validerGuide({ mot: MOT, version: 1, empreinte: vues, toutLu: true }, d)).toMatchObject({ ok: false, raison: "guide_change" });
  });
  it("« J'ai tout lu » reste exigé ; un brouillon v1 est refusé ; version inconnue refusée", async () => {
    const { d } = monterService();
    expect(await validerGuide({ mot: MOT, version: 1, empreinte: empreinteGuide(LIVRE), toutLu: false }, d)).toMatchObject({ ok: false, raison: "relecture_requise" });
    expect(await validerGuide({ mot: MOT, version: 9, empreinte: empreinteGuide(LIVRE), toutLu: true }, d)).toMatchObject({ ok: false, raison: "version_inconnue" });
    const v1 = monterService({ titre: "T", sections: [{ titre: "S", paragraphes: ["P."], puces: [] }] });
    expect(await validerGuide({ mot: MOT, version: 1, empreinte: "a", toutLu: true }, v1.d)).toMatchObject({ ok: false, raison: "texte_invalide" });
  });
  it("le chemin v1 d'avant (texte envoyé) est inchangé : un livre ne se remplace pas par un texte simplifié", async () => {
    const { d } = monterService();
    const r = await validerGuide({ mot: MOT, version: 1, contenu: { titre: "T", sections: [{ titre: "S", paragraphes: ["P."], puces: [] }] }, toutLu: true }, d);
    expect(r).toMatchObject({ ok: false, raison: "format_livre_requis" });
  });
});

describe("pastille avec pages", () => {
  const base = { derniere: { version: 1, statut: "Validé" }, relecture: null };
  it("pages connues : affichées", () => {
    const p = calculerPastille({ ...base, fabrique: { version: 1, cheminPdf: "a.pdf", pages: 14 } });
    expect(texteDePastille(p)).toBe("Guide prêt · 14 pages");
  });
  it("pages inconnues : libellé seul", () => {
    expect(texteDePastille(calculerPastille({ ...base, fabrique: { version: 1, cheminPdf: "a.pdf", pages: null } }))).toBe("Guide prêt");
    expect(texteDePastille({ etat: "preparation", libelle: "En préparation" })).toBe("En préparation");
  });
});

describe("composant d'aperçu", () => {
  const livre = { version: 1, empreinte: empreinteGuide(LIVRE), contenu: LIVRE };
  it("affiche tous les blocs en lecture seule, sans champ de saisie", () => {
    const html = renderToStaticMarkup(<ApercuLivre livre={livre} statut="À valider" pages={14} valider={vi.fn()} />);
    for (const t of ["En résumé", "Chapitres", "À retenir", "Exemples par métier", "Modèles à copier", "Liste de vérification", "Plan sur 30 jours", "Questions fréquentes", "Lecture seule", "14 pages", LIVRE.titre, LIVRE.faq[0]!.question]) expect(html).toContain(t.replace(/'/g, "&#x27;"));
    if (LIVRE.chiffres.length) expect(html).toContain("En chiffres");
    expect(html).not.toMatch(/<textarea|<input type="text"/);
    expect(html).not.toMatch(/Grenoble|Aucun gain garanti|généré par IA/i);
  });
  it("du texte contenant <script> est échappé ; un lien non https n'est pas cliquable", () => {
    const piege = { ...LIVRE, titre: "<script>alert(1)</script>", chiffres: [{ ...LIVRE.chiffres[0]!, url: "javascript:alert(1)", source: "Src<script>x</script>" }] };
    const html = renderToStaticMarkup(<ApercuLivre livre={{ version: 1, empreinte: "e", contenu: piege }} statut="À valider" valider={vi.fn()} />);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("javascript:");
  });
  it("un livre déjà validé n'a pas de bouton", () => {
    const html = renderToStaticMarkup(<ApercuLivre livre={livre} statut="Validé" valider={vi.fn()} />);
    expect(html).not.toContain("Valider ce livre");
  });
  it("« Valider » envoie l'empreinte affichée", async () => {
    faux.actif = true;
    try {
      const valider = vi.fn(async () => ({ ok: false, phrase: "Le guide a changé : rechargez." }));
      const m = monter(ApercuLivre, { livre, statut: "À valider", valider });
      const arbre = () => m.rendre();
      arbre();
      const case_ = trouver(arbre(), (e) => typeof e.props.onChange === "function" && "coche" in e.props)[0]!;
      (case_.props.onChange as (b: boolean) => void)(true);
      const bouton = trouver(arbre(), (e) => e.props.children === "Valider ce livre")[0]!;
      (bouton.props.onClick as () => void)();
      await attendre();
      expect(valider).toHaveBeenCalledWith(1, empreinteGuide(LIVRE), true);
    } finally {
      faux.actif = false;
    }
  });
});
