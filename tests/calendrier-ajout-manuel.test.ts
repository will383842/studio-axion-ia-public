/**
 * L7-11 : ajout manuel à une date précise. Dépôts en mémoire, aucun appel réel, données fictives.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/services/auth", () => ({ exigerSession: vi.fn(async () => ({ id: "s1" })) }));
const imp = vi.hoisted(() => ({ importerContenuManuel: vi.fn() }));
vi.mock("@/services/import-manuel-calendrier", () => ({ importerContenuManuel: imp.importerContenuManuel }));
import { reinitialiserDepots } from "@/donnees/memoire";
import { ajouterEntree, validerEntree } from "@/app/(studio)/calendrier/actions/ajouter";
import { AjouterEntree } from "@/components/calendrier/AjouterEntree";

const base = { jour: "2026-12-03", compteCible: "compte-fictif-1", reseau: "linkedin" as const, videoId: "v1" };
let d: ReturnType<typeof reinitialiserDepots>;
beforeEach(() => { d = reinitialiserDepots(); vi.useFakeTimers({ now: new Date("2026-11-20T10:00:00Z") }); });

describe("ajouter une entrée à la main", () => {
  it("le 03/12 à 9 h : créneau créé « propose », sans appel au diffuseur", async () => {
    const fetchEspion = vi.spyOn(globalThis, "fetch");
    const r = await ajouterEntree({ ...base, heure: "09:00", cle: "k1" });
    expect(r.ok).toBe(true);
    const l = await d.creneauxEditoriaux.lister();
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ jourVise: "2026-12-03", statut: "propose", decalages: 0 });
    expect(l[0].heuresParReseau.linkedin).toBe("2026-12-03T08:00:00.000Z");
    expect(fetchEspion).not.toHaveBeenCalled();
  });
  it("heure par défaut 09:00 de Paris", async () => {
    await ajouterEntree({ ...base, cle: "k2" });
    expect((await d.creneauxEditoriaux.lister())[0].heuresParReseau.linkedin).toBe("2026-12-03T08:00:00.000Z");
  });
  it("un double envoi (même clé) ne crée qu'un créneau", async () => {
    const [a, b] = await Promise.all([ajouterEntree({ ...base, cle: "k3" }), ajouterEntree({ ...base, cle: "k3" })]);
    expect(a.ok && b.ok).toBe(true);
    expect(await d.creneauxEditoriaux.lister()).toHaveLength(1);
  });
  it("le passé avertit sans écrire, puis se confirme d'un clic", async () => {
    const r = await ajouterEntree({ ...base, jour: "2026-11-01", cle: "k4" });
    expect(r).toMatchObject({ ok: false, aConfirmer: "passe" });
    expect(await d.creneauxEditoriaux.lister()).toHaveLength(0);
    const c = await ajouterEntree({ ...base, jour: "2026-11-01", cle: "k4", confirmerPasse: true });
    expect(c.ok).toBe(true);
    expect(await d.creneauxEditoriaux.lister()).toHaveLength(1);
  });
  it("seule une erreur de format bloque", async () => {
    expect(await ajouterEntree({ ...base, jour: "03/12/2026", cle: "k5" })).toMatchObject({ ok: false });
    expect(await ajouterEntree({ ...base, heure: "9h", cle: "k6" })).toMatchObject({ ok: false });
    expect(await d.creneauxEditoriaux.lister()).toHaveLength(0);
  });
  it("heure d'été / d'hiver : heure inexistante décalée avec avertissement, heure répétée = 1re occurrence", async () => {
    const r = await ajouterEntree({ ...base, jour: "2027-03-28", heure: "02:30", cle: "k7" });
    expect(r).toMatchObject({ ok: true });
    expect(r.ok && r.avertissement).toMatch(/n'existe pas/);
    const l = await d.creneauxEditoriaux.lister((c) => c.id.endsWith("k7"));
    expect(l[0].heuresParReseau.linkedin).toBe("2027-03-28T01:30:00.000Z");
  });
  it("heure d'hiver : 02:30 le 25/10/2026 existe deux fois, la 1re occurrence (heure d'été) est retenue", async () => {
    const h = await ajouterEntree({ ...base, jour: "2026-10-25", heure: "02:30", cle: "k8", confirmerPasse: true });
    expect(h.ok).toBe(true);
    const l = await d.creneauxEditoriaux.lister((c) => c.id.endsWith("k8"));
    expect(l[0].heuresParReseau.linkedin).toBe("2026-10-25T00:30:00.000Z");
  });
  it("même clé mais autre heure, autre jour, autre réseau ou autre vidéo : erreur, pas un faux succès", async () => {
    expect((await ajouterEntree({ ...base, heure: "09:00", cle: "k10" })).ok).toBe(true);
    expect(await ajouterEntree({ ...base, heure: "10:00", cle: "k10" })).toMatchObject({ ok: false });
    expect(await ajouterEntree({ ...base, jour: "2026-12-04", cle: "k10" })).toMatchObject({ ok: false });
    expect(await ajouterEntree({ ...base, reseau: "tiktok", cle: "k10" })).toMatchObject({ ok: false });
    expect(await ajouterEntree({ ...base, videoId: "v2", cle: "k10" })).toMatchObject({ ok: false });
    expect(await ajouterEntree({ ...base, heure: "09:00", cle: "k10" })).toMatchObject({ ok: true });
    expect(await d.creneauxEditoriaux.lister()).toHaveLength(1);
  });
  it("un jour impossible dans le passé est refusé sur le format, sans demande de confirmation", async () => {
    expect(await ajouterEntree({ ...base, jour: "2026-02-30", cle: "k11" })).toEqual({ ok: false, message: "Jour invalide (AAAA-MM-JJ attendu)." });
    expect(await ajouterEntree({ ...base, jour: "2026-02-30", cle: "k11", confirmerPasse: true })).toMatchObject({ ok: false });
  });
});

describe("rien ne part avant validerEntree", () => {
  it("l'ajout laisse « propose » ; validerEntree passe à « valide » sans programmer ni publier", async () => {
    const r = await ajouterEntree({ ...base, cle: "k9" });
    const id = r.ok ? r.donnees.id : "";
    expect((await d.creneauxEditoriaux.obtenir(id))!.statut).toBe("propose");
    const v = await validerEntree(id);
    expect(v.ok).toBe(true);
    expect((await d.creneauxEditoriaux.obtenir(id))!.statut).toBe("valide");
  });
  it("validerEntree d'un créneau inconnu échoue proprement", async () => {
    expect(await validerEntree("absent")).toMatchObject({ ok: false });
  });
});

describe("proximité et quota : avertir, puis confirmer d'un clic, jamais bloquer", () => {
  const creneau = (id: string, heureUtc: string, reseau: "linkedin" | "tiktok" = "linkedin") => ({
    id, jourVise: "2026-12-03", heuresParReseau: { [reseau]: `2026-12-03T${heureUtc}:00.000Z` }, compteCible: "compte-fictif-1", videoId: "v0", statut: "valide" as const, decalages: 0,
  });
  it("écart trop court (09:00 contre un créneau à 10:00) : à confirmer, rien d'écrit ; confirmé : ajouté", async () => {
    await d.creneauxEditoriaux.enregistrer(creneau("existant", "09:00"));
    const r = await ajouterEntree({ ...base, heure: "09:00", cle: "p1" });
    expect(r).toMatchObject({ ok: false, aConfirmer: "proximite" });
    expect(r.ok === false && r.avertissement).toBeTruthy();
    expect(await d.creneauxEditoriaux.lister()).toHaveLength(1);
    const c = await ajouterEntree({ ...base, heure: "09:00", cle: "p1", confirmerProximite: true });
    expect(c.ok).toBe(true);
    expect(await d.creneauxEditoriaux.lister()).toHaveLength(2);
  });
  it("quota atteint (un autre créneau le même jour, écart suffisant) : à confirmer, puis ajouté", async () => {
    await d.creneauxEditoriaux.enregistrer(creneau("existant", "07:00"));
    const r = await ajouterEntree({ ...base, heure: "18:00", cle: "p2" });
    expect(r).toMatchObject({ ok: false, aConfirmer: "quota" });
    expect(await d.creneauxEditoriaux.lister()).toHaveLength(1);
    expect((await ajouterEntree({ ...base, heure: "18:00", cle: "p2", confirmerProximite: true })).ok).toBe(true);
    expect(await d.creneauxEditoriaux.lister()).toHaveLength(2);
  });
  it("un créneau de la veille proche (23:00 la veille, 00:30 ce jour) est vu ; un autre réseau ne compte pas", async () => {
    await d.creneauxEditoriaux.enregistrer({ ...creneau("veille", "22:00"), jourVise: "2026-12-02", heuresParReseau: { linkedin: "2026-12-02T22:00:00.000Z" } });
    expect(await ajouterEntree({ ...base, jour: "2026-12-03", heure: "00:30", cle: "p3" })).toMatchObject({ ok: false, aConfirmer: "proximite" });
    await d.creneauxEditoriaux.enregistrer(creneau("autre", "09:00", "tiktok"));
    expect((await ajouterEntree({ ...base, heure: "09:00", cle: "p4" })).ok).toBe(true);
  });
  for (const statut of ["archive", "echec"] as const) {
    it(`un créneau « ${statut} » à 1 h d'écart ne déclenche aucun avertissement de proximité`, async () => {
      await d.creneauxEditoriaux.enregistrer({ ...creneau("ancien", "09:00"), statut });
      const r = await ajouterEntree({ ...base, heure: "09:00", cle: `s-${statut}` });
      expect(r.ok).toBe(true);
    });
    it(`un créneau « ${statut} » le même jour ne compte pas dans le quota`, async () => {
      await d.creneauxEditoriaux.enregistrer({ ...creneau("ancien", "07:00"), statut });
      expect((await ajouterEntree({ ...base, heure: "18:00", cle: `q-${statut}` })).ok).toBe(true);
    });
  }
  for (const statut of ["propose", "a_valider", "valide", "programme", "publie"] as const) {
    it(`un créneau « ${statut} » à 1 h d'écart avertit toujours`, async () => {
      await d.creneauxEditoriaux.enregistrer({ ...creneau("actif", "09:00"), statut });
      expect(await ajouterEntree({ ...base, heure: "09:00", cle: `a-${statut}` })).toMatchObject({ ok: false, aConfirmer: "proximite" });
    });
  }
  it("sans voisin, aucun avertissement ; le rejeu d'une entrée déjà créée n'est jamais redemandé", async () => {
    expect((await ajouterEntree({ ...base, cle: "p5" })).ok).toBe(true);
    expect((await ajouterEntree({ ...base, cle: "p5" })).ok).toBe(true);
    expect(await d.creneauxEditoriaux.lister()).toHaveLength(1);
  });
  it("rejeu sans confirmation d'une entrée créée dans le passé : reconnue, pas de nouvelle demande", async () => {
    expect((await ajouterEntree({ ...base, jour: "2026-11-01", cle: "p6", confirmerPasse: true })).ok).toBe(true);
    expect((await ajouterEntree({ ...base, jour: "2026-11-01", cle: "p6" })).ok).toBe(true);
    expect(await d.creneauxEditoriaux.lister()).toHaveLength(1);
  });
});

describe("cadence par COMPTE : les règles viennent du compte cible, plus du réseau seul", () => {
  const creneau = (id: string, compte: string, heureUtc: string) => ({
    id, jourVise: "2026-12-03", heuresParReseau: { linkedin: `2026-12-03T${heureUtc}:00.000Z` }, compteCible: compte, videoId: "v0", statut: "valide" as const, decalages: 0,
  });
  it("l'écart minimal du compte vient du registre : 3 h ne suffisent plus pour un profil LinkedIn (4 h)", async () => {
    await d.creneauxEditoriaux.enregistrer(creneau("existant", "linkedin:profil", "09:00"));
    // 3 h d'écart : le réseau LinkedIn conseille 3 h, l'objectif du compte en demande 4.
    expect(await ajouterEntree({ ...base, compteCible: "linkedin:profil", heure: "12:00", cle: "pc1" })).toMatchObject({ ok: false, aConfirmer: "proximite" });
  });
  it("deux comptes du même réseau ne se gênent plus : le créneau d'un autre compte ne compte pas", async () => {
    await d.creneauxEditoriaux.enregistrer(creneau("autre-compte", "compte-fictif-2", "09:00"));
    // Même réseau, 2 h d'écart, mais un autre compte : aucun avertissement.
    expect((await ajouterEntree({ ...base, compteCible: "compte-fictif-1", heure: "09:00", cle: "pc2" })).ok).toBe(true);
  });
});

describe("bouton AjouterEntree", () => {
  it("affiche le jour, propose « Ajouter » et ne parle jamais de publier directement", () => {
    const html = renderToStaticMarkup(createElement(AjouterEntree, { jour: "2026-12-03", compteCible: "compte-fictif-1" }));
    expect(html).toContain("2026-12-03");
    expect(html).toMatch(/Ajouter/);
    expect(html).not.toMatch(/Publier/);
  });
});

describe("découpage des actions du calendrier (CORRECTIF du 12/11)", () => {
  it("les actions de cette fiche vivent dans actions/ajouter.ts ; actions.ts ne garde que celles de la fiche d'entrée", async () => {
    const ajouter = await import("@/app/(studio)/calendrier/actions/ajouter");
    expect(Object.keys(ajouter).sort()).toEqual(["ajouterEntree", "validerEntree"]);
    const racine = await import("@/app/(studio)/calendrier/actions");
    expect(Object.keys(racine).sort()).toEqual(["enregistrerFicheEntreeAction", "lireFicheEntreeAction"]);
  });

  it("chaque action commence par la garde de session : sans session, rien n'est créé ni validé", async () => {
    const { exigerSession } = await import("@/services/auth");
    const refus = new Error("NEXT_REDIRECT");
    vi.mocked(exigerSession).mockRejectedValueOnce(refus).mockRejectedValueOnce(refus);
    await expect(ajouterEntree({ jour: "2030-01-01", compteCible: "c", reseau: "linkedin", videoId: "v1", cle: "sans-session" })).rejects.toBe(refus);
    await expect(validerEntree("manuel-sans-session")).rejects.toBe(refus);
    // La même demande avec une session crée bien l'entrée : le refus ci-dessus venait de la garde.
    expect(await ajouterEntree({ jour: "2030-01-01", compteCible: "c", reseau: "linkedin", videoId: "v1", cle: "sans-session" })).toMatchObject({ ok: true });
  });
});

describe("Lot D : type, titre lisible, créneaux proposés", () => {
  it("le type choisi est validé et écrit sur le créneau ; un type inconnu est refusé", async () => {
    expect((await ajouterEntree({ ...base, cle: "t1", type: "carrousel" })).ok).toBe(true);
    expect((await d.creneauxEditoriaux.lister())[0]).toMatchObject({ typeContenu: "carrousel" });
    expect(await ajouterEntree({ ...base, cle: "t2", type: "gif" as never })).toMatchObject({ ok: false });
    expect(await d.creneauxEditoriaux.lister()).toHaveLength(1);
  });
  it("le formulaire envoie le type, avec le message de succès « Proposée » (cartes, boutons 44 px, terracotta)", () => {
    const h = renderToStaticMarkup(createElement(AjouterEntree, { jour: "2026-12-03", compteCible: "c1" }));
    expect(h).toContain("jeudi 3 décembre");
    expect(h).toContain("« Proposée »");
    expect(h).not.toContain("À valider");
    expect(h).toContain("min-h-11");
    expect(h).toContain("bg-orange");
    expect(h).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });
  it("le titre du plan n'est jamais un identifiant, et le créneau proposé devient une carte en pointillé", async () => {
    vi.resetModules();
    vi.doMock("server-only", () => ({}));
    const { chargerPlanDuJour, chargerCreneauxProposes } = await import("@/app/(studio)/calendrier/charger-plan");
    await ajouterEntree({ ...base, videoId: undefined, cle: "p1", type: "infographie" });
    const plan = await chargerPlanDuJour("2026-12-03");
    expect(plan[0].titre).toBe("Publication LinkedIn de 09:00");
    expect(plan[0].titre).not.toMatch(/manuel-|^vid_|^vis_/);
    const cartes = await chargerCreneauxProposes("2026-12-01", "2026-12-07");
    expect(cartes).toHaveLength(1);
    expect(cartes[0]).toMatchObject({ jour: "2026-12-03", reseau: "linkedin", type: "infographie", etat: "idee", heure: "09:00" });
  });
});

describe("Lot 8 : importer et programmer", () => {
  const imp0 = { jour: "2026-12-03", compteCible: "compte-fictif-1", reseau: "linkedin" as const, fichierIds: ["f1"], textes: { linkedin: { texte: "Mon texte", premierCommentaire: "Lien en commentaire" } } };
  const visuel = { genre: "visuel", visuelId: "vis_imp_1", textesAlternatifs: ["Une image"], texte: "Mon texte", motsDiese: [] };
  beforeEach(() => { imp.importerContenuManuel.mockReset(); imp.importerContenuManuel.mockResolvedValue(visuel); });

  it("image : visuel importé rattaché au créneau, texte et premier commentaire gardés, « propose » sans « programmer »", async () => {
    const r = await ajouterEntree({ ...imp0, type: "image", textesAlternatifs: ["Une image"], cle: "i1" });
    expect(r.ok).toBe(true);
    const [c] = await d.creneauxEditoriaux.lister();
    expect(c).toMatchObject({ visuelId: "vis_imp_1", statut: "propose", typeContenu: "image", textesAlternatifs: ["Une image"] });
    expect(c.textes?.linkedin).toEqual({ texte: "Mon texte", premierCommentaire: "Lien en commentaire" });
    expect(imp.importerContenuManuel.mock.calls[0][0]).toMatchObject({ cle: "i1", entiteId: "i1", fichierIds: ["f1"], reseaux: ["linkedin"], format: "fil", textesAlternatifs: ["Une image"] });
    expect(r.ok && r.programme).toBeUndefined();
  });
  it("carrousel : plusieurs fichiers transmis dans l'ordre", async () => {
    await ajouterEntree({ ...imp0, fichierIds: ["f2", "f1", "f3"], type: "carrousel", cle: "i2" });
    expect(imp.importerContenuManuel.mock.calls[0][0].fichierIds).toEqual(["f2", "f1", "f3"]);
    expect((await d.creneauxEditoriaux.lister())[0]).toMatchObject({ visuelId: "vis_imp_1", typeContenu: "carrousel" });
  });
  it("PDF : même chemin que les images (le service décide du type)", async () => {
    const r = await ajouterEntree({ ...imp0, type: "infographie", cle: "i3" });
    expect(r.ok).toBe(true);
    expect((await d.creneauxEditoriaux.lister())[0]).toMatchObject({ visuelId: "vis_imp_1", typeContenu: "infographie" });
  });
  it("vidéo : la vidéo importée est rattachée au créneau", async () => {
    imp.importerContenuManuel.mockResolvedValue({ genre: "video", videoId: "vid_imp_9" });
    await ajouterEntree({ ...imp0, type: "video", format: "reel", cle: "i4" });
    const [c] = await d.creneauxEditoriaux.lister();
    expect(c).toMatchObject({ videoId: "vid_imp_9", typeContenu: "video" });
    expect(c.visuelId).toBeUndefined();
    expect(imp.importerContenuManuel.mock.calls[0][0].format).toBe("reel");
  });
  it("Short : format transmis, aucun premier commentaire gardé sans texte", async () => {
    imp.importerContenuManuel.mockResolvedValue({ genre: "video", videoId: "vid_imp_8" });
    await ajouterEntree({ ...imp0, reseau: "youtube-shorts", format: "short", textes: {}, type: "video", cle: "i5" });
    expect(imp.importerContenuManuel.mock.calls[0][0].format).toBe("short");
    expect((await d.creneauxEditoriaux.lister())[0].textes).toBeUndefined();
  });
  it("premier commentaire gardé même si le texte est vide", async () => {
    await ajouterEntree({ ...imp0, textes: { linkedin: { texte: "", premierCommentaire: "Seulement ceci" } }, cle: "i6" });
    expect((await d.creneauxEditoriaux.lister())[0].textes?.linkedin).toEqual({ texte: "", premierCommentaire: "Seulement ceci" });
  });
  it("story : refusée si les stories sont fermées, sinon créneau marqué story sans premier commentaire", async () => {
    const story = { ...imp0, reseau: "instagram" as const, format: "story" as const, textes: { instagram: { texte: "Mon texte", premierCommentaire: "À ignorer" } } };
    const ferme = await ajouterEntree({ ...story, cle: "i7" });
    expect(ferme).toMatchObject({ ok: false });
    expect(await d.creneauxEditoriaux.lister()).toHaveLength(0);
    expect(imp.importerContenuManuel).not.toHaveBeenCalled();
    const { ecrireParametre } = await import("@/services/_commun");
    await ecrireParametre("zernio.stories", true);
    const r = await ajouterEntree({ ...story, cle: "i7" });
    expect(r.ok).toBe(true);
    const [c] = await d.creneauxEditoriaux.lister();
    expect(c.story).toBe(true);
    expect(c.textes?.instagram?.premierCommentaire).toBe("");
  });
  it("story sur LinkedIn : refusée avant tout import", async () => {
    expect(await ajouterEntree({ ...imp0, format: "story", cle: "i8" })).toMatchObject({ ok: false, message: expect.stringMatching(/Instagram et Facebook/) });
    expect(imp.importerContenuManuel).not.toHaveBeenCalled();
  });
  it("TikTok : accord et niveau gardés sur le créneau, pour cette publication", async () => {
    imp.importerContenuManuel.mockResolvedValue({ genre: "video", videoId: "vid_imp_7" });
    await ajouterEntree({ ...imp0, reseau: "tiktok", format: "reel", tiktok: { consentement: true, confidentialite: "SELF_ONLY" }, cle: "i9" });
    expect((await d.creneauxEditoriaux.lister())[0]).toMatchObject({ consentementTiktok: true, niveauConfidentialiteTiktok: "SELF_ONLY" });
  });
  it("Pinterest : le créneau du lot d'épingles est repris, sans second créneau", async () => {
    await d.creneauxEditoriaux.enregistrer({ id: "cre_vis_ep-1", jourVise: "2026-12-10", heuresParReseau: { pinterest: "2026-12-10T08:00:00.000Z" }, compteCible: "compte-fictif-1", statut: "propose", decalages: 0, visuelId: "vis_ep-1" });
    imp.importerContenuManuel.mockResolvedValue({ genre: "epingle", creneauIds: ["cre_vis_ep-1"], resultat: {} });
    // Pinterest est fermé par défaut (zernio.pinterest_actif) : refus avant tout import, puis on l'ouvre.
    const ferme = await ajouterEntree({ ...imp0, reseau: "pinterest", cle: "i10" });
    expect(ferme).toMatchObject({ ok: false, message: expect.stringMatching(/Pinterest n'est pas ouvert/) });
    expect(imp.importerContenuManuel).not.toHaveBeenCalled();
    const { ecrireParametre } = await import("@/services/_commun");
    await ecrireParametre("zernio.pinterest_actif", true);
    const r = await ajouterEntree({ ...imp0, reseau: "pinterest", cle: "i10" });
    expect(r).toMatchObject({ ok: true, donnees: { id: "cre_vis_ep-1" } });
    expect(await d.creneauxEditoriaux.lister()).toHaveLength(1);
  });
  it("« Garder en proposé » : aucune validation ; « Programmer » valide, interrupteurs fermés : phrase claire et départ 6 jours avant", async () => {
    const garde = await ajouterEntree({ ...imp0, cle: "i11" });
    expect(garde.ok && garde.donnees.statut).toBe("propose");
    const r = await ajouterEntree({ ...imp0, jour: "2026-12-05", cle: "i12", programmer: true });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.donnees.statut).toBe("valide");
    expect(r.donnees.valideePar).toBe("s1");
    expect(r.programme?.libelle).toBe("Programmé dans le Studio, partira quand l'envoi sera ouvert.");
    expect(r.programme?.departDiffuseurLe).toBe("2026-11-29T08:00:00.000Z");
    expect(r.programme?.tropProche).toBeUndefined();
  });
  it("date à moins de 30 minutes : avertissement clair, contenu validé", async () => {
    const r = await ajouterEntree({ ...imp0, jour: "2026-11-20", heure: "11:10", cle: "i13", programmer: true });
    expect(r.ok && r.programme?.tropProche).toBe(true);
    expect(r.ok && r.programme?.libelle).toMatch(/moins de 30 minutes/);
  });
  it("rejeu (même clé) : un seul créneau, un seul import de contenu par appel, pas de doublon", async () => {
    const a = await ajouterEntree({ ...imp0, cle: "i14", programmer: true });
    const b = await ajouterEntree({ ...imp0, cle: "i14", programmer: true });
    expect(a.ok && b.ok).toBe(true);
    expect(await d.creneauxEditoriaux.lister()).toHaveLength(1);
    expect(b.ok && b.donnees.statut).toBe("valide");
  });
  it("fichiers ET contenu existant : refusé ; erreur du service d'import : message, aucun créneau", async () => {
    expect(await ajouterEntree({ ...imp0, videoId: "v1", cle: "i15" })).toMatchObject({ ok: false });
    imp.importerContenuManuel.mockRejectedValue(new Error("Un même fichier est déposé plusieurs fois."));
    expect(await ajouterEntree({ ...imp0, cle: "i16" })).toMatchObject({ ok: false, message: expect.stringMatching(/plusieurs fois/) });
    expect(await d.creneauxEditoriaux.lister()).toHaveLength(0);
  });
  it("aucun appel réseau pendant l'import et la programmation", async () => {
    const f = vi.spyOn(globalThis, "fetch");
    await ajouterEntree({ ...imp0, cle: "i17", programmer: true });
    expect(f).not.toHaveBeenCalled();
  });
});
