/**
 * Lot 6 · dépôt multi-fichiers (CAL-IMPORT-6). Sans DOM : mini-moteur de crochets (tests/aides/crochets-factices).
 * Mesures et envoi remplacés par des doublures ; rien ne part nulle part.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));

const mesures = new Map<string, Record<string, number>>();
const mesurer = vi.fn(async (f: File) => ({ mime: f.type, taille: f.size, ...(mesures.get(f.name) ?? {}) }));
const pngVersJpeg = vi.fn(async (f: File) => new File(["j"], f.name.replace(/\.png$/i, ".jpg"), { type: "image/jpeg" }));
vi.mock("@/lib/mesurer-media", () => ({ mesurer: (f: File) => mesurer(f), pngVersJpeg: (f: File) => pngVersJpeg(f) }));
const envoyerFichier = vi.fn(async (f: File, cible?: unknown) => {
  void cible;
  return { fichierId: `id-${f.name}`, simulation: false };
});
vi.mock("@/lib/envoi-multipart", () => ({ envoyerFichier: (f: File, o: unknown) => envoyerFichier(f, o) }));

const { monter, trouver, texteDe, attendre } = await import("../aides/crochets-factices");
const { DepotMedia, controlerFichiers, envoyerFichiersUneFois, mimeEffectif } = await import("@/components/calendrier/DepotMedia");
const { ApercuFichiers } = await import("@/components/calendrier/ApercuFichiers");

const img = (nom: string, type = "image/jpeg", taille = 2000) => new File([new Uint8Array(taille)], nom, { type });
type Props = Record<string, unknown>;

function monterDepot(reseaux: ("linkedin" | "instagram" | "facebook" | "tiktok" | "pinterest")[]) {
  const onFichiers = vi.fn();
  const onMedia = vi.fn();
  const m = monter(DepotMedia, { reseau: reseaux[0]!, reseaux, onMedia, onFichiers } as never);
  m.rendre();
  const entree = () => trouver(m.rendre(), (e) => e.type === "input" && e.props.type === "file")[0]!;
  const deposer = async (...fichiers: File[]) => {
    (entree().props.onChange as (e: unknown) => void)({ target: { files: fichiers } });
    await attendre();
  };
  const apercu = () => trouver(m.rendre(), (e) => e.type === ApercuFichiers)[0]?.props as Props | undefined;
  const dernier = () => onFichiers.mock.calls.at(-1)?.[0] as { nom: string; mime: string }[];
  return { m, entree, deposer, apercu, onFichiers, onMedia, dernier };
}

beforeEach(() => {
  mesures.clear();
  vi.clearAllMocks();
});

describe("zone de dépôt", () => {
  it("accepte plusieurs fichiers, y compris HEIC et WebP, et reste un champ fichier natif", async () => {
    const { entree } = monterDepot(["linkedin"]);
    expect(entree().props.multiple).toBe(true);
    expect(String(entree().props.accept)).toMatch(/heic/i);
  });

  it("1 image : une vignette, onMedia garde le premier fichier, LinkedIn est bon", async () => {
    mesures.set("a.jpg", { largeur: 1080, hauteur: 1350 });
    const d = monterDepot(["linkedin"]);
    await d.deposer(img("a.jpg"));
    expect(d.dernier().map((f) => f.nom)).toEqual(["a.jpg"]);
    expect((d.onMedia.mock.calls.at(-1)![0] as { nom: string }).nom).toBe("a.jpg");
    const c = (d.apercu()!.controles as { reseau: string; ok: boolean }[]).find((x) => x.reseau === "linkedin")!;
    expect(c.ok).toBe(true);
  });

  it("le dépôt par glisser (onDrop) marche comme le choix", async () => {
    const d = monterDepot(["linkedin"]);
    const zone = trouver(d.m.rendre(), (e) => typeof e.props.onDrop === "function")[0]!;
    (zone.props.onDrop as (e: unknown) => void)({ preventDefault: () => undefined, dataTransfer: { files: [img("g.jpg")] } });
    await attendre();
    expect(d.dernier()).toHaveLength(1);
  });

  it("12 images : un carrousel, accepté sur LinkedIn et Instagram, refusé sur Facebook (10 au plus)", async () => {
    const d = monterDepot(["linkedin", "instagram", "facebook"]);
    for (let i = 0; i < 12; i++) mesures.set(`p${i}.jpg`, { largeur: 1080, hauteur: 1080 });
    await d.deposer(...Array.from({ length: 12 }, (_, i) => img(`p${i}.jpg`)));
    expect(d.dernier()).toHaveLength(12);
    const c = d.apercu()!.controles as { reseau: string; ok: boolean; raisons: string[] }[];
    expect(c.find((x) => x.reseau === "linkedin")!.ok).toBe(true);
    expect(c.find((x) => x.reseau === "instagram")!.ok).toBe(true);
    const fb = c.find((x) => x.reseau === "facebook")!;
    expect(fb.ok).toBe(false);
    expect(fb.raisons.join(" ")).toMatch(/10 images au plus/);
  });

  it("1 PDF : bon sur LinkedIn, refusé sur Instagram avec la phrase « pages en JPG »", async () => {
    const d = monterDepot(["linkedin", "instagram"]);
    mesures.set("d.pdf", { pages: 8 });
    await d.deposer(img("d.pdf", "application/pdf"));
    const c = d.apercu()!.controles as { reseau: string; ok: boolean; raisons: string[] }[];
    expect(c.find((x) => x.reseau === "linkedin")!.ok).toBe(true);
    expect(c.find((x) => x.reseau === "instagram")!.raisons.join(" ")).toMatch(/pages en JPG/);
  });

  it("1 vidéo 9:16 : bonne sur TikTok et Instagram", async () => {
    const d = monterDepot(["tiktok", "instagram"]);
    mesures.set("v.mp4", { largeur: 1080, hauteur: 1920, dureeSec: 20 });
    await d.deposer(img("v.mp4", "video/mp4"));
    const c = d.apercu()!.controles as { reseau: string; ok: boolean }[];
    expect(c.every((x) => x.ok)).toBe(true);
  });

  it("HEIC sans type MIME : on se fie à l'extension, refus clair (conversion JPG), jamais « format non reconnu »", async () => {
    expect(mimeEffectif("IMG_0001.HEIC", "")).toBe("image/heic");
    expect(mimeEffectif("a.jpg", "")).toBe("image/jpeg");
    expect(mimeEffectif("a.png", "image/png")).toBe("image/png");
    const d = monterDepot(["instagram"]);
    await d.deposer(img("IMG_0001.HEIC", ""));
    expect(d.dernier()[0]!.mime).toBe("image/heic");
    const c = d.apercu()!.controles as { ok: boolean; raisons: string[] }[];
    expect(c[0]!.ok).toBe(false);
    expect(c[0]!.raisons.join(" ")).toMatch(/JPG/);
    expect(c[0]!.raisons.join(" ")).not.toMatch(/n'est ni une vidéo/);
  });
});

describe("PDF : le nombre de pages n'est qu'un avertissement", () => {
  it("400 pages : avertissement, mais LinkedIn reste ok", () => {
    const f = { nom: "d.pdf", mime: "application/pdf", taille: 1000, mesure: { mime: "application/pdf", taille: 1000, pages: 400 } };
    const [c] = controlerFichiers(["linkedin"], [f as never]);
    expect(c!.ok).toBe(true);
    expect(c!.avertissements.join(" ")).toMatch(/pages/);
  });
  it("pages inconnues : ni blocage ni avertissement", () => {
    const [c] = controlerFichiers(["linkedin"], [{ nom: "d.pdf", mime: "application/pdf", taille: 1000 } as never]);
    expect(c!.ok).toBe(true);
    expect(c!.avertissements).toEqual([]);
  });
});

describe("ordre des fichiers (clavier et lecteur d'écran)", () => {
  async function troisImages() {
    const d = monterDepot(["instagram"]);
    for (const n of ["a.jpg", "b.jpg", "c.jpg"]) mesures.set(n, { largeur: 1080, hauteur: 1080 });
    await d.deposer(img("a.jpg"), img("b.jpg"), img("c.jpg"));
    return d;
  }
  const noms = (d: Awaited<ReturnType<typeof troisImages>>) => d.dernier().map((f) => f.nom);

  it("onDeplacer fait descendre et monter, sans sortir de la liste", async () => {
    const d = await troisImages();
    (d.apercu()!.onDeplacer as (i: number, delta: number) => void)(0, 1);
    expect(noms(d)).toEqual(["b.jpg", "a.jpg", "c.jpg"]);
    (d.apercu()!.onDeplacer as (i: number, delta: number) => void)(0, -1);
    expect(noms(d)).toEqual(["b.jpg", "a.jpg", "c.jpg"]);
  });

  it("l'ordre est annoncé après un déplacement", async () => {
    const d = await troisImages();
    (d.apercu()!.onDeplacer as (i: number, delta: number) => void)(1, -1);
    expect(String(d.apercu()!.annonce)).toBe("b.jpg : position 1 sur 3.");
  });

  it("retirer un fichier le sort de la liste et l'annonce", async () => {
    const d = await troisImages();
    (d.apercu()!.onRetirer as (i: number) => void)(1);
    expect(noms(d)).toEqual(["a.jpg", "c.jpg"]);
    expect(String(d.apercu()!.annonce)).toMatch(/b\.jpg retiré/);
  });

  it("ApercuFichiers : flèches haut et bas sur la vignette, noms et positions annoncés, boutons de 44 px", async () => {
    const d = await troisImages();
    const onDeplacer = vi.fn();
    const arbre = ApercuFichiers({ ...(d.apercu() as Props), onDeplacer, annonce: "b.jpg : position 1 sur 3." } as never);
    const lignes = trouver(arbre, (e) => e.type === "li");
    expect(lignes).toHaveLength(3);
    expect(String(lignes[1]!.props["aria-label"])).toMatch(/b\.jpg.*2 sur 3/);
    expect(lignes[0]!.props.tabIndex).toBe(0);
    const preventDefault = vi.fn();
    (lignes[1]!.props.onKeyDown as (e: unknown) => void)({ key: "ArrowDown", preventDefault, target: lignes[1] , currentTarget: lignes[1] });
    expect(onDeplacer).toHaveBeenCalledWith(1, 1);
    expect(preventDefault).toHaveBeenCalled();
    (lignes[1]!.props.onKeyDown as (e: unknown) => void)({ key: "ArrowUp", preventDefault, target: lignes[1], currentTarget: lignes[1] });
    expect(onDeplacer).toHaveBeenCalledWith(1, -1);
    const boutons = trouver(arbre, (e) => e.type === "button");
    expect(boutons.length).toBeGreaterThanOrEqual(9);
    for (const b of boutons) expect(String(b.props.className)).toMatch(/min-h-11/);
    expect(trouver(arbre, (e) => e.props["aria-live"] === "polite").length).toBe(1);
    expect(texteDe(arbre)).toContain("b.jpg : position 1 sur 3.");
  });

  it("charte : accent terracotta, jamais de bleu", async () => {
    const d = await troisImages();
    const brut = JSON.stringify(trouver(ApercuFichiers(d.apercu() as never), () => true).map((e) => e.props.className));
    expect(brut).not.toMatch(/blue|bleu|indigo|sky|cyan/i);
  });
});

describe("PNG → JPEG pour Instagram", () => {
  it("un PNG est « à convertir » (pas refusé) ; le bouton le remplace par un JPG, puis tout est bon", async () => {
    const d = monterDepot(["instagram"]);
    mesures.set("p.png", { largeur: 1080, hauteur: 1080 });
    mesures.set("p.jpg", { largeur: 1080, hauteur: 1080 });
    await d.deposer(img("p.png", "image/png"));
    let c = (d.apercu()!.controles as { ok: boolean; aConvertir: boolean }[])[0]!;
    expect(c.aConvertir).toBe(true);
    await (d.apercu()!.onConvertir as () => Promise<void>)();
    await attendre();
    expect(pngVersJpeg).toHaveBeenCalledTimes(1);
    expect(d.dernier()[0]).toMatchObject({ nom: "p.jpg", mime: "image/jpeg" });
    c = (d.apercu()!.controles as { ok: boolean; aConvertir: boolean }[])[0]!;
    expect(c).toMatchObject({ ok: true, aConvertir: false });
  });

  it("conversion impossible : le PNG reste, une phrase le dit, rien ne casse", async () => {
    pngVersJpeg.mockResolvedValueOnce(null as never);
    const d = monterDepot(["instagram"]);
    mesures.set("p.png", { largeur: 1080, hauteur: 1080 });
    await d.deposer(img("p.png", "image/png"));
    await (d.apercu()!.onConvertir as () => Promise<void>)();
    await attendre();
    expect(d.dernier()[0]!.nom).toBe("p.png");
    expect(String(d.apercu()!.annonce)).toMatch(/conversion/i);
  });
});

describe("envoi au stockage : une seule fois par fichier (D11)", () => {
  const choisis = (...noms: string[]) => noms.map((n) => ({ nom: n, mime: "image/jpeg", taille: 2000, fichier: img(n), mesure: { mime: "image/jpeg", taille: 2000, largeur: 1080, hauteur: 1080 } }));

  it("2 fichiers × 3 réseaux = 2 envois, jamais 6 ; les mêmes identifiants servent à chaque réseau", async () => {
    const fichiers = choisis("a.jpg", "b.jpg");
    const r = await envoyerFichiersUneFois(fichiers as never, ["linkedin", "instagram", "facebook"], "e1", envoyerFichier as never);
    expect(envoyerFichier).toHaveBeenCalledTimes(2);
    expect(r.fichierIds).toEqual(["id-a.jpg", "id-b.jpg"]);
    expect(r.reseauxOk).toEqual(["linkedin", "instagram", "facebook"]);
  });

  it("un second appel avec les mêmes fichiers ne renvoie rien", async () => {
    const fichiers = choisis("c.jpg");
    await envoyerFichiersUneFois(fichiers as never, ["linkedin"], "e1", envoyerFichier as never);
    await envoyerFichiersUneFois(fichiers as never, ["linkedin", "facebook"], "e1", envoyerFichier as never);
    expect(envoyerFichier).toHaveBeenCalledTimes(1);
  });

  it("refusé par tous les réseaux cochés : rien n'est envoyé, la raison est donnée", async () => {
    const pdf = [{ nom: "d.pdf", mime: "application/pdf", taille: 2000, fichier: img("d.pdf", "application/pdf"), mesure: { mime: "application/pdf", taille: 2000 } }];
    const r = await envoyerFichiersUneFois(pdf as never, ["instagram", "facebook"], "e1", envoyerFichier as never);
    expect(envoyerFichier).not.toHaveBeenCalled();
    expect(r.fichierIds).toEqual([]);
    expect(r.nonEnvoye).toMatch(/pas été envoyé/);
  });

  it("un réseau refusé n'empêche pas les autres, et il est nommé comme refusé", async () => {
    const fichiers = choisis(...Array.from({ length: 12 }, (_, i) => `q${i}.jpg`));
    const r = await envoyerFichiersUneFois(fichiers as never, ["linkedin", "facebook"], "e1", envoyerFichier as never);
    expect(envoyerFichier).toHaveBeenCalledTimes(12);
    expect(r.reseauxOk).toEqual(["linkedin"]);
    expect(Object.keys(r.refuses)).toEqual(["facebook"]);
  });

  it("échec d'envoi : l'ajout continue sans fichier, avec la phrase de connexion ; un nouvel essai renvoie", async () => {
    envoyerFichier.mockRejectedValueOnce(new Error("réseau"));
    const fichiers = choisis("z.jpg");
    const r = await envoyerFichiersUneFois(fichiers as never, ["linkedin"], "e1", envoyerFichier as never);
    expect(r.fichierIds).toEqual([]);
    expect(r.nonEnvoye).toMatch(/connexion/);
    const r2 = await envoyerFichiersUneFois(fichiers as never, ["linkedin"], "e1", envoyerFichier as never);
    expect(r2.fichierIds).toEqual(["id-z.jpg"]);
  });

  it("aucun fichier : rien à faire, pas d'erreur", async () => {
    const r = await envoyerFichiersUneFois([], ["linkedin"], "e1", envoyerFichier as never);
    expect(r).toMatchObject({ fichierIds: [], reseauxOk: [] });
    expect(envoyerFichier).not.toHaveBeenCalled();
  });
});

describe("vignettes : une adresse locale par image, toujours libérée", () => {
  let n = 0;
  const cree = vi.spyOn(URL, "createObjectURL");
  const revoque = vi.spyOn(URL, "revokeObjectURL");
  beforeEach(() => {
    n = 0;
    cree.mockReset().mockImplementation(() => `blob:v${++n}`);
    revoque.mockReset().mockImplementation(() => undefined);
  });
  afterEach(() => { cree.mockReset(); revoque.mockReset(); });

  it("un seul createObjectURL par image déposée", async () => {
    const d = monterDepot(["instagram"]);
    await d.deposer(img("a.jpg"), img("b.jpg"));
    expect(cree).toHaveBeenCalledTimes(2);
  });

  it("retirer un fichier révoque sa vignette", async () => {
    const d = monterDepot(["instagram"]);
    await d.deposer(img("a.jpg"), img("b.jpg"));
    (d.apercu()!.onRetirer as (i: number) => void)(0);
    expect(revoque).toHaveBeenCalledTimes(1);
    expect(revoque).toHaveBeenCalledWith("blob:v1");
  });
});

describe("retrait pendant la conversion PNG → JPG", () => {
  async function conversionEnCours() {
    const d = monterDepot(["instagram"]);
    for (const nom of ["a.png", "b.png", "a.jpg", "b.jpg"]) mesures.set(nom, { largeur: 1080, hauteur: 1080 });
    await d.deposer(img("a.png", "image/png"), img("b.png", "image/png"));
    let ouvrir: () => void = () => undefined;
    pngVersJpeg.mockImplementationOnce(async (f: File) => {
      await new Promise<void>((r) => { ouvrir = r; });
      return new File(["j"], f.name.replace(/\.png$/i, ".jpg"), { type: "image/jpeg" });
    });
    const fin = (d.apercu()!.onConvertir as () => Promise<void>)();
    await attendre();
    return { d, fin, ouvrir: () => ouvrir() };
  }

  it("retirer et ajouter sont désactivés pendant la conversion : le fichier ne revient pas, aucun n'est perdu", async () => {
    const { d, fin, ouvrir } = await conversionEnCours();
    expect(d.apercu()!.occupe).toBe(true);
    (d.apercu()!.onRetirer as (i: number) => void)(1);
    await d.deposer(img("c.jpg"));
    expect(d.dernier().map((f) => f.nom)).toEqual(["a.png", "b.png"]);
    ouvrir();
    await fin;
    await attendre();
    expect(d.dernier().map((f) => f.nom)).toEqual(["a.jpg", "b.jpg"]);
    expect(d.apercu()!.occupe).toBe(false);
  });

  it("un déplacement pendant la conversion est conservé (fusion par identifiant)", async () => {
    const { d, fin, ouvrir } = await conversionEnCours();
    (d.apercu()!.onDeplacer as (i: number, delta: number) => void)(0, 1);
    ouvrir();
    await fin;
    await attendre();
    expect(d.dernier().map((f) => f.nom)).toEqual(["b.jpg", "a.jpg"]);
  });
});

describe("zone de dépôt : survol stable et accessibilité de la liste", () => {
  it("passer sur un enfant ne fait pas clignoter le survol (compteur d'entrées)", async () => {
    const d = monterDepot(["linkedin"]);
    const zone = () => trouver(d.m.rendre(), (e) => typeof e.props.onDrop === "function")[0]!;
    const appel = (nom: string) => (zone().props[nom] as (e: unknown) => void)({ preventDefault: () => undefined });
    appel("onDragEnter");
    appel("onDragEnter"); // entrée dans un enfant
    appel("onDragLeave"); // sortie du parent vers l'enfant : on reste en survol
    expect(String(zone().props.className)).toMatch(/bg-orange-doux/);
    appel("onDragLeave");
    expect(String(zone().props.className)).not.toMatch(/bg-orange-doux/);
  });

  it("taille et dimensions ne sont pas masquées aux lecteurs d'écran (aria-describedby)", async () => {
    const d = monterDepot(["instagram"]);
    mesures.set("a.jpg", { largeur: 1080, hauteur: 1080 });
    await d.deposer(img("a.jpg"));
    const arbre = ApercuFichiers(d.apercu() as never);
    const li = trouver(arbre, (e) => e.type === "li")[0]!;
    const cible = String(li.props["aria-describedby"]);
    expect(cible).toBeTruthy();
    expect(trouver(arbre, (e) => e.props.id === cible)[0]).toBeDefined();
  });
});
