/**
 * CAL-26b · formulaire d'ajout en quatre questions, carte en trois lignes avec la pastille du compte, légende.
 * Sans DOM (mini-moteur de crochets). Aucun appel réel : l'action serveur est simulée.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ComptesEnvoi } from "@/domaine/comptes-envoi";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
type Saisie = Record<string, unknown>;
const ajouterEntree = vi.fn(async (s: Saisie): Promise<unknown> => ({ ok: true as const, donnees: { id: "c1", ...s } }));
vi.mock("@/app/(studio)/calendrier/actions/ajouter", () => ({ ajouterEntree: (s: Saisie) => ajouterEntree(s) }));
const envoyerFichier = vi.fn(async (_f: File, d: { typeEntite: string; entiteId: string }) => ({ fichierId: `fic-${d.entiteId}` }));
vi.mock("@/lib/envoi-multipart", () => ({ envoyerFichier: (f: File, d: { typeEntite: string; entiteId: string }) => envoyerFichier(f, d) }));

const { monter, trouver, texteDe, attendre } = await import("../aides/crochets-factices");
const { AjouterEntree } = await import("@/components/calendrier/AjouterEntree");
const carte = await import("@/components/calendrier/CarteEntreeCalendrier");
const { LegendeCalendrier } = await import("@/components/calendrier/LegendeCalendrier");
const { ChoixReseauxImport, raisonGrisee } = await import("@/components/calendrier/ChoixReseauxImport");
const { DepotMedia } = await import("@/components/calendrier/DepotMedia");
const { ProposerTexte } = await import("@/components/calendrier/ProposerTexte");

const COMPTES: ComptesEnvoi = {
  linkedin: { choix: [{ id: "li-profil", nom: "Fondateur", genre: "profile" }, { id: "li-page", nom: "Entreprise", genre: "page" }] },
};
const COMPTES_PIN: ComptesEnvoi = { pinterest: { choix: [{ id: "pin-1", nom: "Studio", genre: "account" }] } };
const base = { jour: "2026-12-10", compteCible: "compte-fictif" };
const soumettre = async (m: ReturnType<typeof monter>) => {
  const f = trouver(m.rendre(), (e) => e.type === "form")[0]!;
  (f.props.onSubmit as (e: unknown) => void)({ preventDefault: () => undefined });
  await attendre();
};
const champ = (m: ReturnType<typeof monter>, nom: string, valeur: string) =>
  trouver(m.rendre(), (e) => e.type === "input" && e.props.name === nom && e.props.value === valeur)[0]!;
type Monte = ReturnType<typeof monter>;
/** Coche ou décoche une pastille de réseau (la liste est dans ChoixReseauxImport). */
const basculer = (m: Monte, r: string, coche: boolean) => (trouver(m.rendre(), (e) => e.type === ChoixReseauxImport)[0]!.props.onBasculer as (r: string, c: boolean) => void)(r, coche);
const cliquer = async (m: Monte, nom: RegExp) => {
  (trouver(m.rendre(), (e) => e.type === "button" && nom.test(texteDe(e)))[0]!.props.onClick as () => void)();
  await attendre();
};
/** Dépose des fichiers : DepotMedia remonte ses fichiers à l'hôte, comme au vrai écran. */
const deposer = (m: Monte, ...fichiers: { nom: string; mime: string; mesure?: Record<string, number> }[]) => {
  const liste = fichiers.map((f, i) => ({ id: `f${i}`, nom: f.nom, mime: f.mime, taille: 1000, fichier: new File(["x"], f.nom, { type: f.mime }), ...(f.mesure ? { mesure: f.mesure } : {}) }));
  (trouver(m.rendre(), (e) => e.type === DepotMedia)[0]!.props.onFichiers as (l: unknown) => void)(liste);
};
const ecrire = (m: Monte, textes: Record<string, unknown>) => (trouver(m.rendre(), (e) => e.type === ProposerTexte)[0]!.props.onChange as (t: unknown) => void)(textes);
const proposer = vi.fn();
const avecTexte = { texte: "Mon texte relu", premierCommentaire: "" };
const JPG = { nom: "a.jpg", mime: "image/jpeg", mesure: { largeur: 1080, hauteur: 1350 } };
const VIDEO = { nom: "v.mp4", mime: "video/mp4", mesure: { largeur: 1080, hauteur: 1920, dureeSec: 20 } };

describe("formulaire d'ajout : quatre questions", () => {
  it("pose les quatre questions de la maquette, au vouvoiement, sans prix", () => {
    const html = renderToStaticMarkup(createElement(AjouterEntree, base));
    for (const q of ["1. Déposer", "2. Où et quand", "Glissez vos fichiers ici"]) expect(html).toContain(q);
    expect(renderToStaticMarkup(createElement(AjouterEntree, { ...base, proposer }))).toContain("3. Texte");
    for (const t of ["Vidéo", "Carrousel", "Infographie", "Image"]) expect(html).toContain(t);
    expect(html).toMatch(/Rien ne part sans votre validation/);
    expect(html).not.toMatch(/€|\$|euros?\b|\b(tu|ton|ta|tes)\b/i);
  });

  it("« 1 bis » : une case par compte, libellé « LinkedIn · Profil / Page », aucun compte coché par défaut", () => {
    const html = renderToStaticMarkup(createElement(AjouterEntree, { ...base, comptesReseau: COMPTES }));
    expect(html).toContain("Sur quel compte ?");
    expect(html).toContain("LinkedIn · Fondateur");
    expect(html).toContain("LinkedIn · Entreprise");
    expect(html).toMatch(/Profil/);
    expect(html).toMatch(/Page/);
    expect(html.match(/name="compte-linkedin"[^>]*checked/g) ?? []).toHaveLength(0);
    expect(renderToStaticMarkup(createElement(AjouterEntree, base))).not.toContain("Sur quel compte");
  });

  it("le « + » d'une case future : réseau et date arrivent déjà cochés", () => {
    const html = renderToStaticMarkup(createElement(AjouterEntree, { ...base, reseau: "instagram" }));
    expect(html).toMatch(/value="instagram"[^>]*checked|checked[^>]*value="instagram"/);
    expect(html).not.toMatch(/value="linkedin"[^>]*checked|checked[^>]*value="linkedin"/);
    expect(html).toContain('value="2026-12-10"');
  });

  it("cocher deux réseaux crée deux publications, chacune avec sa clé", async () => {
    ajouterEntree.mockClear();
    const m = monter(AjouterEntree, { ...base, reseau: "linkedin" as const });
    basculer(m, "instagram", true);
    await soumettre(m);
    expect(ajouterEntree).toHaveBeenCalledTimes(2);
    const [a, b] = ajouterEntree.mock.calls.map((c) => c[0]);
    expect([a!.reseau, b!.reseau].sort()).toEqual(["instagram", "linkedin"]);
    expect(a!.cle).not.toBe(b!.cle);
    expect(texteDe(m.rendre())).toMatch(/Proposée|à valider/);
  });

  it("deux comptes cochés sur LinkedIn : une publication par compte", async () => {
    ajouterEntree.mockClear();
    const m = monter(AjouterEntree, { ...base, reseau: "linkedin" as const, comptesReseau: COMPTES });
    for (const id of ["li-profil", "li-page"]) (champ(m, "compte-linkedin", id).props.onChange as (e: unknown) => void)({ target: { checked: true } });
    await soumettre(m);
    expect(ajouterEntree.mock.calls.map((c) => c[0]!.compteCible).sort()).toEqual(["li-page", "li-profil"]);
  });

  it("aucun compte coché : l'ajout n'est pas bloqué, il part sur le compte par défaut", async () => {
    ajouterEntree.mockClear();
    const m = monter(AjouterEntree, { ...base, reseau: "linkedin" as const, comptesReseau: COMPTES });
    await soumettre(m);
    expect(ajouterEntree).toHaveBeenCalledTimes(1);
    expect(ajouterEntree.mock.calls[0]![0]).toMatchObject({ compteCible: "compte-fictif" });
  });

  it("aucun réseau coché : rien n'est soumis, pas de succès, message au vouvoiement", async () => {
    ajouterEntree.mockClear();
    const m = monter(AjouterEntree, { ...base, reseau: "linkedin" as const });
    basculer(m, "linkedin", false);
    await soumettre(m);
    expect(ajouterEntree).not.toHaveBeenCalled();
    const texte = texteDe(m.rendre());
    expect(texte).toContain("Cochez au moins un réseau.");
    expect(texte).not.toMatch(/Ajouté|publications ajoutées|à valider avant tout envoi/);
  });

  it("une date passée : avertissement confirmable, jamais un refus", async () => {
    ajouterEntree.mockClear();
    ajouterEntree.mockResolvedValueOnce({ ok: false, message: "x", aConfirmer: "passe", avertissement: "Ce jour est passé." });
    const m = monter(AjouterEntree, { ...base, jour: "2026-11-01" });
    await soumettre(m);
    expect(texteDe(m.rendre())).toMatch(/Ce jour est passé\./);
    const bouton = trouver(m.rendre(), (e) => e.type === "button" && /quand même/.test(texteDe(e)))[0]!;
    (bouton.props.onClick as () => void)();
    await attendre();
    expect(ajouterEntree.mock.calls.at(-1)![0]).toMatchObject({ confirmerPasse: true });
  });

  it("un seul bouton d'envoi, et il ne publie rien", () => {
    const m = monter(AjouterEntree, base);
    expect(trouver(m.rendre(), (e) => e.type === "button" && e.props.type === "submit")).toHaveLength(1);
    expect(texteDe(m.rendre())).not.toMatch(/Publier/);
  });
});

describe("import : pastilles de réseau", () => {
  const html = (type: Parameters<typeof raisonGrisee>[0], format: Parameters<typeof raisonGrisee>[1] = "fil") =>
    renderToStaticMarkup(createElement(ChoixReseauxImport, { reseaux: ["linkedin"], type, format, onBasculer: () => undefined }));

  it("Pinterest est proposé, et rien n'est grisé tant qu'aucun fichier n'est déposé", () => {
    const h = html(null);
    expect(h).toContain('value="pinterest"');
    expect(h).toContain("Pinterest");
    expect(h).not.toContain('aria-disabled="');
    expect(h).not.toContain("data-raison");
  });

  it("chaque pastille grisée est désactivée et affiche sa raison, reliée à la case", () => {
    const cas: [Parameters<typeof raisonGrisee>[0], Parameters<typeof raisonGrisee>[1]][] = [["carrousel-pdf", "fil"], ["image", "fil"], ["carrousel", "fil"], ["video", "fil"], ["video", "story"], ["video", "reel"], ["video", "short"], ["image", "story"]];
    let grisees = 0;
    for (const [type, format] of cas) {
      const h = html(type, format);
      for (const r of ["linkedin", "instagram", "facebook", "tiktok", "pinterest", "youtube"] as const) {
        const raison = raisonGrisee(type, format, r);
        const entree = new RegExp(`<input[^>]*value="${r}"[^>]*>`).exec(h)![0];
        if (!raison) { expect(entree).not.toContain('aria-disabled="'); continue; }
        grisees++;
        expect(raison.length).toBeGreaterThan(5);
        expect(entree).toContain('aria-disabled="true"');
        expect(entree).not.toMatch(/\sdisabled(=|\s|>)/);
        expect(entree).toContain(`aria-describedby="raison-reseau-${r}"`);
        expect(h).toMatch(new RegExp(`id="raison-reseau-${r}"[^>]*>${raison.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/'/g, "(?:'|&#x27;)")}<`));
      }
    }
    expect(grisees).toBeGreaterThan(20);
  });

  it("une pastille grisée reste atteignable au clavier et son changement ne fait rien", () => {
    const onBasculer = vi.fn();
    const el = trouver(ChoixReseauxImport({ reseaux: ["linkedin"], type: "carrousel-pdf", format: "fil", onBasculer }), (e) => e.type === "input" && e.props.value === "instagram")[0]!;
    expect(el.props["aria-disabled"]).toBe("true");
    expect(el.props.disabled).toBeUndefined();
    (el.props.onChange as (e: unknown) => void)({ target: { checked: true } });
    expect(onBasculer).not.toHaveBeenCalled();
    const lin = trouver(ChoixReseauxImport({ reseaux: [], type: "carrousel-pdf", format: "fil", onBasculer }), (e) => e.type === "input" && e.props.value === "linkedin")[0]!;
    (lin.props.onChange as (e: unknown) => void)({ target: { checked: true } });
    expect(onBasculer).toHaveBeenCalledWith("linkedin", true);
  });

  it("raisons en clair : PDF sur Instagram, photo TikTok, YouTube, Pinterest", () => {
    expect(raisonGrisee("carrousel-pdf", "fil", "instagram")).toBe("Instagram veut des images : déposez les pages en JPG.");
    expect(raisonGrisee("image", "fil", "tiktok")).toMatch(/TikTok/);
    expect(raisonGrisee("video", "fil", "youtube")).toMatch(/YouTube/);
    expect(raisonGrisee("carrousel", "fil", "pinterest")).toMatch(/Pinterest/);
    expect(raisonGrisee("video", "fil", "pinterest")).toBeNull();
  });

  it("l'écran grise les réseaux selon le dépôt : un PDF ne laisse que LinkedIn", () => {
    const m = monter(AjouterEntree, { ...base, proposer, reseau: "linkedin" as const });
    deposer(m, { nom: "d.pdf", mime: "application/pdf" });
    const liste = trouver(m.rendre(), (e) => e.type === ChoixReseauxImport)[0]!;
    expect(liste.props.type).toBe("carrousel-pdf");
    const raisons = liste.props.raisons as Record<string, string>;
    for (const r of ["instagram", "facebook", "tiktok", "pinterest", "youtube"]) {
      expect(raisons[r], r).toBeTruthy();
      if (r !== "pinterest") expect(raisons[r]).toBe(raisonGrisee("carrousel-pdf", "fil", r as never));
    }
    expect(raisons.linkedin).toBeUndefined();
  });

  it("Pinterest est grisé sans compte Pinterest relié, et ne l'est pas avec un compte", () => {
    const sans = monter(AjouterEntree, { ...base, proposer, reseau: "linkedin" as const, comptesReseau: COMPTES });
    expect((trouver(sans.rendre(), (e) => e.type === ChoixReseauxImport)[0]!.props.raisons as Record<string, string>).pinterest).toBe("Aucun compte Pinterest relié.");
    const avec = monter(AjouterEntree, { ...base, proposer, reseau: "linkedin" as const, comptesReseau: { ...COMPTES, ...COMPTES_PIN } });
    expect((trouver(avec.rendre(), (e) => e.type === ChoixReseauxImport)[0]!.props.raisons as Record<string, string>).pinterest).toBeUndefined();
  });
});

describe("import : volets conditionnels", () => {
  const volets = (m: Monte) => trouver(m.rendre(), (e) => e.type === "details").map((e) => e.props["data-volet"]);
  const tous = (m: Monte, ...r: string[]) => r.forEach((x) => basculer(m, x, true));

  it("aucun volet de réseau sans le réseau", () => {
    expect(volets(monter(AjouterEntree, { ...base, proposer, reseau: "linkedin" as const }))).toEqual([]);
  });
  it("TikTok et Pinterest ouvrent leur volet quand le réseau est coché", () => {
    const m = monter(AjouterEntree, { ...base, proposer, reseau: "linkedin" as const, comptesReseau: COMPTES_PIN });
    deposer(m, VIDEO);
    tous(m, "tiktok", "pinterest");
    expect(volets(m)).toEqual(["tiktok", "pinterest"]);
    const ouverts = trouver(m.rendre(), (e) => e.type === "details").map((e) => e.props.open);
    expect(ouverts).toEqual([true, true]);
    basculer(m, "tiktok", false);
    expect(volets(m)).toEqual(["pinterest"]);
  });
  it("le volet LinkedIn PDF n'existe que pour un PDF sur LinkedIn", () => {
    const m = monter(AjouterEntree, { ...base, proposer, reseau: "linkedin" as const });
    expect(volets(m)).not.toContain("linkedin-pdf");
    deposer(m, { nom: "d.pdf", mime: "application/pdf" });
    expect(volets(m)).toContain("linkedin-pdf");
    basculer(m, "linkedin", false);
    expect(volets(m)).not.toContain("linkedin-pdf");
  });
});

describe("import : « Programmer » et « Garder en proposé »", () => {
  const programmer = async (m: Monte) => { await soumettre(m); };
  beforeEach(() => { ajouterEntree.mockClear(); envoyerFichier.mockClear(); });

  it("« Programmer » est désactivé sans fichier, avec une phrase qui le dit", () => {
    const m = monter(AjouterEntree, { ...base, proposer });
    const b = trouver(m.rendre(), (e) => e.type === "button" && e.props.type === "submit")[0]!;
    expect(b.props.disabled).toBe(true);
    expect(texteDe(b)).toBe("Programmer");
    expect(texteDe(m.rendre())).toContain("Déposez un fichier pour programmer.");
  });

  it("appelle l'action existante avec les fichiers, le format, le texte et programmer", async () => {
    const m = monter(AjouterEntree, { ...base, proposer, reseau: "linkedin" as const });
    deposer(m, JPG);
    ecrire(m, { linkedin: avecTexte });
    await programmer(m);
    expect(envoyerFichier).toHaveBeenCalledTimes(1);
    expect(ajouterEntree).toHaveBeenCalledTimes(1);
    expect(ajouterEntree.mock.calls[0]![0]).toMatchObject({
      jour: "2026-12-10", heure: "09:00", reseau: "linkedin", type: "image", format: "fil", programmer: true,
      fichierIds: [expect.stringMatching(/^fic-/)], entiteId: expect.any(String), textes: { linkedin: avecTexte },
    });
  });

  it("« Garder en proposé » n'envoie pas programmer", async () => {
    const m = monter(AjouterEntree, { ...base, proposer, reseau: "linkedin" as const });
    deposer(m, JPG);
    await cliquer(m, /Garder en proposé/);
    expect(ajouterEntree).toHaveBeenCalledTimes(1);
    expect(ajouterEntree.mock.calls[0]![0]).not.toHaveProperty("programmer");
    expect(ajouterEntree.mock.calls[0]![0]).toHaveProperty("fichierIds");
  });

  it("deux réseaux : le fichier part une seule fois, rattaché aux deux publications", async () => {
    const m = monter(AjouterEntree, { ...base, proposer, reseau: "linkedin" as const });
    deposer(m, JPG);
    basculer(m, "facebook", true);
    ecrire(m, { linkedin: avecTexte, facebook: { ...avecTexte, texteAlternatif: "Une photo" } });
    await programmer(m);
    expect(envoyerFichier).toHaveBeenCalledTimes(1);
    expect(ajouterEntree).toHaveBeenCalledTimes(2);
    const [a, b] = ajouterEntree.mock.calls.map((c) => c[0]);
    expect(a!.fichierIds).toEqual(b!.fichierIds);
    expect(a!.cle).not.toBe(b!.cle);
    expect(b).toMatchObject({ reseau: "facebook", textesAlternatifs: ["Une photo"] });
  });

  it("texte vide : rien n'est envoyé, on le dit", async () => {
    const m = monter(AjouterEntree, { ...base, proposer, reseau: "linkedin" as const });
    deposer(m, JPG);
    await programmer(m);
    expect(ajouterEntree).not.toHaveBeenCalled();
    expect(envoyerFichier).not.toHaveBeenCalled();
    expect(texteDe(m.rendre())).toMatch(/LinkedIn : écrivez ou proposez un texte/);
  });

  it("Instagram : texte pour malvoyants obligatoire avant de programmer", async () => {
    const m = monter(AjouterEntree, { ...base, proposer, reseau: "instagram" as const });
    deposer(m, JPG);
    ecrire(m, { instagram: avecTexte });
    await programmer(m);
    expect(ajouterEntree).not.toHaveBeenCalled();
    expect(texteDe(m.rendre())).toMatch(/Instagram : décrivez l'image/);
  });

  it("TikTok : accord et confidentialité obligatoires, puis transmis", async () => {
    const m = monter(AjouterEntree, { ...base, proposer, reseau: "tiktok" as const });
    deposer(m, VIDEO);
    ecrire(m, { tiktok: avecTexte });
    await programmer(m);
    expect(ajouterEntree).not.toHaveBeenCalled();
    expect(texteDe(m.rendre())).toMatch(/TikTok : cochez votre accord/);
    const sur = (nom: string, e: unknown) => (trouver(m.rendre(), (x) => x.props.name === nom)[0]!.props.onChange as (e: unknown) => void)(e);
    sur("tiktok-accord", { target: { checked: true } });
    sur("tiktok-confidentialite", { target: { value: "SELF_ONLY" } });
    await programmer(m);
    expect(ajouterEntree.mock.calls[0]![0]).toMatchObject({ reseau: "tiktok", tiktok: { consentement: true, confidentialite: "SELF_ONLY" }, programmer: true });
  });

  it("Pinterest : lien, tableau et texte pour malvoyants obligatoires, puis l'épingle est transmise", async () => {
    const m = monter(AjouterEntree, { ...base, proposer, reseau: "pinterest" as const, compteCible: "compte-linkedin", comptesReseau: COMPTES_PIN });
    deposer(m, JPG);
    ecrire(m, { pinterest: { texte: "Titre\nDescription", premierCommentaire: "" } });
    await programmer(m);
    expect(ajouterEntree).not.toHaveBeenCalled();
    expect(texteDe(m.rendre())).toMatch(/Pinterest : indiquez le lien/);
    const sur = (nom: string, v: string) => (trouver(m.rendre(), (x) => x.props.name === nom)[0]!.props.onChange as (e: unknown) => void)({ target: { value: v } });
    sur("epingle-url", "https://exemple.fr/page");
    sur("epingle-tableau", "Idées");
    sur("epingle-alt", "Un bureau");
    await programmer(m);
    expect(ajouterEntree.mock.calls[0]![0]).toMatchObject({
      reseau: "pinterest", programmer: true, textesAlternatifs: ["Un bureau"],
      epingle: { compte: "pin-1", jourDepart: "2026-12-10", url: "https://exemple.fr/page", tableau: "Idées", texteAlternatif: "Un bureau", contenuIA: false },
    });
  });

  it("Pinterest : le compte envoyé est celui du compte Pinterest, jamais celui d'un autre réseau", async () => {
    const m = monter(AjouterEntree, { ...base, proposer, reseau: "pinterest" as const, compteCible: "compte-linkedin", comptesReseau: COMPTES_PIN });
    deposer(m, JPG);
    await cliquer(m, /Garder en proposé/);
    expect(ajouterEntree.mock.calls[0]![0]).toMatchObject({ compteCible: "pin-1", epingle: { compte: "pin-1" } });
  });

  it("sans compte Pinterest relié : rien n'est envoyé pour Pinterest, et on le dit", async () => {
    const m = monter(AjouterEntree, { ...base, proposer, reseau: "pinterest" as const, compteCible: "compte-linkedin" });
    deposer(m, JPG);
    await cliquer(m, /Garder en proposé/);
    expect(ajouterEntree).not.toHaveBeenCalled();
    expect(texteDe(m.rendre())).toContain("Aucun réseau choisi n'accepte ce fichier : voir les raisons sous les réseaux.");
  });

  it("tous les réseaux cochés sont grisés : message clair, rien n'est envoyé", async () => {
    const m = monter(AjouterEntree, { ...base, proposer, reseau: "instagram" as const });
    deposer(m, { nom: "d.pdf", mime: "application/pdf" });
    await cliquer(m, /Garder en proposé/);
    expect(ajouterEntree).not.toHaveBeenCalled();
    expect(envoyerFichier).not.toHaveBeenCalled();
    expect(texteDe(m.rendre())).toContain("Aucun réseau choisi n'accepte ce fichier : voir les raisons sous les réseaux.");
  });

  it("« Garder en proposé » n'exige ni lien, ni tableau, ni texte pour malvoyants de Pinterest ; « Programmer » les exige", async () => {
    const m = monter(AjouterEntree, { ...base, proposer, reseau: "pinterest" as const, comptesReseau: COMPTES_PIN });
    deposer(m, JPG);
    await cliquer(m, /Garder en proposé/);
    expect(ajouterEntree).toHaveBeenCalledTimes(1);
    expect(ajouterEntree.mock.calls[0]![0]).not.toHaveProperty("programmer");
    ajouterEntree.mockClear();
    deposer(m, JPG);
    await soumettre(m);
    expect(ajouterEntree).not.toHaveBeenCalled();
    expect(texteDe(m.rendre())).toMatch(/Pinterest : (indiquez le lien|écrivez ou proposez)/);
  });

  it("les messages sont DANS la barre collante, au-dessus des boutons", async () => {
    const barre = (m: Monte) => trouver(m.rendre(), (e) => e.props.role === "group" && e.props["aria-label"] === "Valider l'entrée")[0]!;
    const m = monter(AjouterEntree, { ...base, proposer, reseau: "linkedin" as const });
    deposer(m, JPG);
    await soumettre(m); // texte vide : erreur
    expect(String(barre(m).props.className)).toContain("sticky");
    expect(String(barre(m).props.className)).not.toContain("-mx-1");
    expect(trouver(barre(m), (e) => e.props.role === "alert")).toHaveLength(1);
    expect(trouver(m.rendre(), (e) => e.props.role === "alert")).toHaveLength(1);
    // confirmation « Ajouter quand même »
    ajouterEntree.mockResolvedValueOnce({ ok: false, message: "x", aConfirmer: "passe", avertissement: "Ce jour est passé." });
    ecrire(m, { linkedin: avecTexte });
    await soumettre(m);
    expect(trouver(barre(m), (e) => e.props.role === "alert" && /Ce jour est passé/.test(texteDe(e)))).toHaveLength(1);
    expect(trouver(barre(m), (e) => e.type === "button" && /quand même/.test(texteDe(e)))).toHaveLength(1);
    // succès
    await cliquer(m, /quand même/);
    expect(trouver(barre(m), (e) => e.props.role === "status")).toHaveLength(1);
    expect(trouver(m.rendre(), (e) => e.props.role === "status")).toHaveLength(1);
    // le message vient avant les boutons dans la barre
    const enfants = (barre(m).props.children as unknown[]).flat();
    const rangs = enfants.map((x, i) => [x as { props?: Record<string, unknown> } | null, i] as const).filter(([x]) => x?.props?.role === "status" || x?.props?.role === "alert").map(([, i]) => i);
    expect(Math.max(...rangs)).toBeLessThan(enfants.length - 1);
  });

  it("un seul texte pour malvoyants Pinterest : la phrase « vaut pour toutes les images » est écrite sous le champ", () => {
    const m = monter(AjouterEntree, { ...base, proposer, reseau: "pinterest" as const, comptesReseau: COMPTES_PIN });
    deposer(m, JPG);
    expect(texteDe(m.rendre())).toContain("Cette description vaut pour toutes les images.");
    expect(texteDe(m.rendre())).toContain("Pour Pinterest, le Studio choisit la date de l'épingle.");
    expect(texteDe(m.rendre())).not.toContain("selon le lot d'épingles");
  });

  it("après « Programmer » : « Part chez le diffuseur le … » sous les raccourcis de date", async () => {
    ajouterEntree.mockResolvedValueOnce({ ok: true, donnees: { id: "c1" }, programme: { libelle: "Programmé.", departDiffuseurLe: "2026-12-04T08:00:00.000Z" } });
    const m = monter(AjouterEntree, { ...base, proposer, reseau: "linkedin" as const });
    deposer(m, JPG);
    ecrire(m, { linkedin: avecTexte });
    expect(trouver(m.rendre(), (e) => e.props["data-depart"] !== undefined)).toHaveLength(0);
    await programmer(m);
    const ligne = trouver(m.rendre(), (e) => e.props["data-depart"] !== undefined)[0]!;
    expect(texteDe(ligne)).toMatch(/^Part chez le diffuseur le .*décembre à \d{2}:\d{2}\.$/);
  });

  it("un réseau refusé pour le fichier est laissé de côté, les autres partent", async () => {
    const m = monter(AjouterEntree, { ...base, proposer, reseau: "linkedin" as const });
    deposer(m, JPG);
    basculer(m, "instagram", true);
    ecrire(m, { linkedin: avecTexte, instagram: { ...avecTexte, texteAlternatif: "Photo" } });
    deposer(m, { ...JPG, mesure: { largeur: 3000, hauteur: 1000 } });
    await programmer(m);
    expect(ajouterEntree.mock.calls.map((c) => c[0]!.reseau)).toEqual(["linkedin"]);
    expect(texteDe(m.rendre())).toMatch(/Instagram/);
  });

  it("après « Programmer », la phrase du Studio est affichée ; aucun envoi réel vers un réseau", async () => {
    ajouterEntree.mockResolvedValueOnce({ ok: true, donnees: { id: "c1" }, programme: { libelle: "Programmé dans le Studio, partira quand l'envoi sera ouvert." } });
    const m = monter(AjouterEntree, { ...base, proposer, reseau: "linkedin" as const });
    deposer(m, JPG);
    ecrire(m, { linkedin: avecTexte });
    await programmer(m);
    expect(texteDe(m.rendre())).toContain("Programmé dans le Studio, partira quand l'envoi sera ouvert.");
    expect(envoyerFichier.mock.calls.every((c) => c[1].typeEntite === "entree")).toBe(true);
  });
});

describe("« + » d'une case", () => {
  it("une case future a un « + » qui ouvre le formulaire avec réseau et date", () => {
    const ouvrir = vi.fn();
    const el = carte.PlusCase({ jour: "2026-12-10", aujourdhui: "2026-12-01", reseau: "facebook", onOuvrir: ouvrir }) as { props: Record<string, unknown> };
    (el.props.onClick as () => void)();
    expect(ouvrir).toHaveBeenCalledWith({ jour: "2026-12-10", reseau: "facebook" });
  });
  it("une case passée n'a pas de « + »", () => {
    expect(carte.PlusCase({ jour: "2026-11-01", aujourdhui: "2026-12-01", reseau: "facebook", onOuvrir: () => undefined })).toBeNull();
  });
  it("aujourd'hui garde son « + »", () => {
    expect(carte.PlusCase({ jour: "2026-12-01", aujourdhui: "2026-12-01", reseau: "facebook", onOuvrir: () => undefined })).not.toBeNull();
  });
});

describe("carte en trois lignes", () => {
  const entree = { cle: "a", jour: "2026-12-10", reseau: "linkedin", type: "video", etat: "valider", heure: "09:00", compte: "Page" } as const;
  it("ligne 1 : réseau, heure et pastille du compte ; ligne 2 : type ; ligne 3 : état", () => {
    const html = renderToStaticMarkup(createElement(carte.CarteEntreeCalendrier, { entree }));
    expect(html.match(/data-ligne="\d"/g)).toEqual(['data-ligne="1"', 'data-ligne="2"', 'data-ligne="3"']);
    const l1 = html.split('data-ligne="2"')[0]!;
    expect(l1).toContain("09:00");
    expect(l1).toContain("data-compte");
    expect(l1).toContain("Page");
    expect(html.split('data-ligne="2"')[1]!.split('data-ligne="3"')[0]).toContain("Vidéo");
  });
  it("sans compte (réseau à un seul compte) : pas de pastille ; le lecteur d'écran dit le compte quand il existe", () => {
    expect(renderToStaticMarkup(createElement(carte.CarteEntreeCalendrier, { entree: { ...entree, compte: undefined } }))).not.toContain("data-compte");
    expect(carte.libelleCarte(entree)).toContain("Page");
  });
});

describe("légende", () => {
  it("nomme les réseaux, les états, le verrou et le créneau attendu, sans prix", () => {
    const html = renderToStaticMarkup(createElement(LegendeCalendrier));
    for (const m of ["LinkedIn", "Instagram", "Facebook", "Repères : réseaux et formats", "partie : plus modifiable", "Manque", "À prévoir"]) expect(html).toContain(m);
    expect(html).not.toMatch(/À valider/);
    expect(html).not.toMatch(/€|\$|euros?\b/i);
  });
});
