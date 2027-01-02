/**
 * Fiche A-14a : un menu plus court, sans rien perdre. Masquer un format retire les PROPOSITIONS de création, jamais
 * l'accès à ce qui existe. Dépôts en mémoire, aucun réseau.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FORMAT_DES_IDEES, formatPourIdee, JAMAIS_MASQUES, lireFormatsMasques } from "@/domaine/formats-masques";
import { STYLE_NEUTRE } from "@/domaine/facecam-style";
import { adresseFicheVideo, adresseReprise, listerFormats, listerFormatsActifs, listerFormatsNavigation, obtenirFormat } from "@/formats";

vi.mock("@/services/auth", () => ({ exigerSession: async () => ({ id: "essai" }), sessionApi: async () => ({ id: "essai" }) }));

const { reinitialiserDepots } = await import("@/donnees/memoire");
const { depots, ecrireParametre } = await import("@/services/_commun");
const { formatsMasquesParReglage } = await import("@/services/formats-masques");
const { listerFormatsAvecCompteurs, obtenirFicheFormat } = await import("@/services/formats");
const { creerBrouillon, listerVideos } = await import("@/services/videos");
const { ajouterIdee, transformerIdeeEnVideo } = await import("@/services/idees");
const { ecrireStyle } = await import("@/services/style-facecam");
const { obtenirVideo } = await import("@/services/videos");
const { creerNotification, listerNotifications } = await import("@/services/notifications");
const { listerCalendrier } = await import("@/services/publications");
const { POST: chat } = await import("@/app/api/retouche-chat/route");
const { GET: telecharger } = await import("@/app/api/telechargements/video/route");

const CLE = "formats.masques";
const TROIS = ["image-video", "tutoriel-outil", "video-longue"];
const TOUS = listerFormats({ inclureMasques: true, inclureReservesAWill: true }).map((f) => f.id);
const idsMenu = async () => (await listerFormatsAvecCompteurs()).map((f) => f.id);

beforeEach(() => {
  vi.restoreAllMocks();
  reinitialiserDepots();
});

describe("A-14a · lecture du réglage (pur)", () => {
  it("ne garde que des formats connus, sans doublon, jamais la face caméra", () => {
    expect(JAMAIS_MASQUES).toEqual(["facecam"]);
    expect(lireFormatsMasques(["image-video", "inconnu", 3, null, "facecam", "image-video"])).toEqual(["image-video"]);
  });
  it.each([[undefined], [null], ["image-video"], [{}], [12]])("valeur qui n'est pas une liste (%j) : rien", (brut) => {
    expect(lireFormatsMasques(brut)).toEqual([]);
  });
  it("format d'une idée : le suggéré, sinon le défaut nommé, sinon la face caméra", () => {
    expect(FORMAT_DES_IDEES).toBe(listerFormatsActifs()[0].id);
    expect(formatPourIdee("facecam", [])).toBe("facecam");
    expect(formatPourIdee("podcast", [])).toBe("avocat");
    expect(formatPourIdee(undefined, [])).toBe("avocat");
    expect(formatPourIdee("inconnu", [])).toBe("avocat");
    expect(formatPourIdee("avocat", ["avocat"])).toBe("facecam");
    expect(formatPourIdee("tableau-anime", ["tableau-anime"])).toBe("avocat");
  });
});

describe("A-14a · le service", () => {
  it("lit la liste écrite en base", async () => {
    await ecrireParametre(CLE, TROIS);
    expect(await formatsMasquesParReglage()).toEqual(TROIS);
  });
  it("valeur abîmée : liste vide et une ligne au journal", async () => {
    const journal = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await ecrireParametre(CLE, "image-video");
    expect(await formatsMasquesParReglage()).toEqual([]);
    expect(journal).toHaveBeenCalledTimes(1);
  });
  it("panne de base : liste vide, jamais d'exception, menu d'aujourd'hui", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const avant = await listerFormatsAvecCompteurs();
    await ecrireParametre(CLE, TROIS);
    const lire = depots().parametres.obtenir.bind(depots().parametres);
    vi.spyOn(depots().parametres, "obtenir").mockImplementation(async (id: string) => {
      if (id === CLE || id === "facecam.styleVerrouille") throw new Error("panne");
      return lire(id);
    });
    expect(await formatsMasquesParReglage()).toEqual([]);
    expect(await listerFormatsAvecCompteurs()).toEqual(avant);
  });
});

describe("A-14a · menu, « Créer » et « Nouvelle vidéo »", () => {
  it.each(TROIS)("« %s » masqué n'est plus proposé", async (id) => {
    expect(await idsMenu()).toContain(id);
    await ecrireParametre(CLE, [id]);
    expect(await idsMenu()).not.toContain(id);
  });
  it.each([[[]], [null], ["image-video"], [{}]])("réglage %j : menu strictement égal à celui d'avant", async (valeur) => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const avant = await listerFormatsAvecCompteurs();
    expect(avant.map((f) => f.id)).toEqual(listerFormatsNavigation().map((f) => f.id));
    await ecrireParametre(CLE, valeur);
    expect(await listerFormatsAvecCompteurs()).toEqual(avant);
  });
  it("la face caméra ne se masque pas, même quand tout est masqué", async () => {
    await ecrireParametre(CLE, ["facecam"]);
    expect(await idsMenu()).toContain("facecam");
    await ecrireParametre(CLE, TOUS);
    expect(await idsMenu()).toEqual(["facecam"]);
  });
  it("aucun style enregistré : le nom du registre ne change pas", async () => {
    const carte = (await listerFormatsAvecCompteurs()).find((f) => f.id === "facecam")!;
    expect(carte.nom).toBe(obtenirFormat("facecam").nom);
    expect(carte.nom).not.toBe(STYLE_NEUTRE.nomAffiche);
  });
  it("style enregistré : son nom affiché", async () => {
    await ecrireStyle({ ...structuredClone(STYLE_NEUTRE), nomAffiche: "Nom choisi" }, STYLE_NEUTRE.numero);
    const cartes = await listerFormatsAvecCompteurs();
    expect(cartes.find((f) => f.id === "facecam")!.nom).toBe("Nom choisi");
    expect(cartes.find((f) => f.id === "avocat")!.nom).toBe(obtenirFormat("avocat").nom);
  });
});

describe("A-14a · idées (côté service)", () => {
  it("idée « avocat », « avocat » masqué : le brouillon s'ouvre en face caméra", async () => {
    const idee = await ajouterIdee("Une idée", "avocat");
    await ecrireParametre(CLE, ["avocat"]);
    const id = await transformerIdeeEnVideo(idee.id);
    expect((await depots().videos.obtenir(id))!.formatId).toBe("facecam");
  });
});

describe("A-14a · rien de perdu", () => {
  it("les adresses d'un brouillon et d'une fiche ne dépendent pas du réglage", async () => {
    const adresses = () => TROIS.flatMap((id) => [adresseReprise(id, "v1"), adresseFicheVideo({ id: "v1", statut: "brouillon", format: { id } }), adresseFicheVideo({ id: "v1", statut: "prete", format: { id } })]);
    const avant = adresses();
    await ecrireParametre(CLE, TROIS);
    expect(adresses()).toEqual(avant);
  });
  it.each(TROIS)("une vidéo prête de « %s » reste dans « Mes vidéos », la recherche et la page de son format", async (formatId) => {
    const id = await creerBrouillon("avocat");
    await depots().videos.modifier(id, { formatId, statut: "prete", titre: "Vidéo ancienne" });
    const lire = async () => ({ toutes: await listerVideos(), recherche: await listerVideos({ q: "ancienne" }), fiche: (await obtenirFicheFormat(formatId))!.videos });
    const avant = await lire();
    await ecrireParametre(CLE, TROIS);
    const apres = await lire();
    for (const liste of Object.values(apres)) expect(liste.map((v) => v.id)).toContain(id);
    expect(apres).toEqual(avant);
  });
});

describe("A-14a · les parcours d'une vidéo d'un format masqué", () => {
  const LE = "2027-03-10T09:00:00.000Z";

  it.each(TROIS)("« %s » : fiche, notification, chat, téléchargement et calendrier répondent comme avant", async (formatId) => {
    const id = await creerBrouillon("avocat");
    const t = { creeLe: LE, majLe: LE, modifieLe: LE };
    await depots().fichiers.enregistrer({ id: "fic-a14", cleStockage: "/medias/essai.mp4", nom: "essai.mp4", mime: "video/mp4", taille: 1, origine: "genere", statut: "pret", ...t } as never);
    await depots().versions.enregistrer({ id: "ver-a14", videoId: id, numero: 1, statut: "prete", choisie: true, commande: { formatId, entrees: {} }, ...t } as never);
    await depots().sorties.enregistrer({ id: "sor-a14", videoId: id, versionId: "ver-a14", ratio: "9:16", fichierId: "fic-a14", ...t } as never);
    await depots().videos.modifier(id, { formatId, statut: "prete", titre: "Vidéo ancienne", versionChoisieId: "ver-a14", estDemo: false });
    await depots().publications.enregistrer({ id: "pub-a14", videoId: id, reseau: "youtube", statut: "programmee", date: LE, texte: "t", ...t } as never);
    await creerNotification({ type: "publication", titre: "Vidéo prête", message: "m", lien: adresseFicheVideo({ id, statut: "prete", format: { id: formatId } }) }, { cloche: true });
    await ecrireParametre("retoucheChat.sansGenerateur", true);

    const parcours = async () => {
      const notification = (await listerNotifications()).find((n) => n.titre === "Vidéo prête")!;
      const reponse = await chat(new NextRequest("http://studio.test/api/retouche-chat", { method: "POST", body: JSON.stringify({ action: "apercu", videoId: id, demande: "plus court" }) }));
      const fichier = await telecharger(new NextRequest(`http://studio.test/api/telechargements/video?video=${id}`));
      return {
        fiche: await obtenirVideo(id),
        adresse: adresseFicheVideo((await listerVideos()).find((v) => v.id === id)!),
        notification: notification.lien,
        chat: [reponse.status, await reponse.json()],
        telechargement: [fichier.status, fichier.headers.get("location")],
        calendrier: await listerCalendrier("2027-03-01T00:00:00.000Z", "2027-03-31T23:59:59.999Z"),
      };
    };
    const avant = await parcours();
    await ecrireParametre(CLE, TROIS);
    const apres = await parcours();

    expect(apres.fiche?.video.id).toBe(id);
    expect(apres.notification).toContain(id);
    expect(apres.adresse).toContain(id);
    expect(apres.chat[0]).toBe(200);
    expect(apres.telechargement).toEqual([302, "http://studio.test/medias/essai.mp4"]);
    expect(apres.calendrier.flatMap((j) => j.publications.map((p) => p.video?.id))).toEqual([id]);
    expect(apres).toEqual(avant);
  });
});

const RACINE = join(__dirname, "../src");
function sources(dossier = RACINE): [string, string][] {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = join(dossier, e.name);
    if (e.isDirectory()) return sources(chemin);
    if (!/\.tsx?$/.test(e.name) || /\.test\./.test(e.name)) return [];
    const code = readFileSync(chemin, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    return [[relative(RACINE, chemin).split(sep).join("/"), code] as [string, string]];
  });
}

/** Chaque appelant de la liste des formats, classé : « oui » = les masqués en sont retirés ; « non » = lecture de l'existant, réglages ou essais. */
const APPELANTS: Record<string, "oui" | "non"> = {
  // Menu, « Créer », « Nouvelle vidéo ».
  "services/formats.ts": "oui",
  "app/(studio)/layout.tsx": "oui",
  "app/(studio)/nouvelle/page.tsx": "oui",
  // Onglets : sauf avec des vidéos ou onglet ouvert.
  "components/videos/OngletsMesVideos.tsx": "oui",
  // On y crée un sujet écrit seulement ; les formats visés y sont déjà refusés.
  "services/usine-sujet.ts": "non",
  "components/generateur/donnees.ts": "non",
  "components/ecrire/ListeScripts.tsx": "non",
  "services/memoire-ecriture.ts": "non",
  "services/videos.ts": "non",
  "app/(studio)/videos/page.tsx": "non",
  "app/(studio)/formats/[id]/page.tsx": "non",
  "services/bibliotheque.ts": "non",
  "services/B-personnages-bibliotheque.ts": "non",
  "components/personnages/OngletVisages.tsx": "non",
  "components/personnages/OngletVoix.tsx": "non",
  "services/reglages.ts": "non",
  "services/site-videos.ts": "non",
  "services/generateur-depenses.ts": "non",
  "fournisseurs/simulation/script.ts": "non",
};

describe("A-14a · les appelants", () => {
  const fichiers = sources();
  it("aucun appelant de la liste des formats n'est oublié", () => {
    const appelants = fichiers.filter(([f, code]) => f !== "formats/index.ts" && /\b(listerFormats|listerFormatsActifs|listerFormatsNavigation|listerFormatsAvecCompteurs)\(/.test(code)).map(([f]) => f);
    expect(appelants.sort()).toEqual(Object.keys(APPELANTS).sort());
  });
  it("seuls les écrans de proposition lisent le réglage : fiches, recherche, notifications, retouche, téléchargement et calendrier l'ignorent", () => {
    const lecteurs = fichiers.filter(([, code]) => /from "(@\/(domaine|services)|\.)\/formats-masques"/.test(code)).map(([f]) => f);
    expect(lecteurs.sort()).toEqual(
      [
        "services/formats-masques.ts",
        "services/formats.ts",
        "services/idees.ts",
        "components/ecrire/OngletIdees.tsx",
        "app/(studio)/nouvelle/page.tsx",
        "app/(studio)/videos/page.tsx",
        "app/(studio)/formats/[id]/page.tsx",
        "app/(studio)/ecrire/page.tsx",
        "app/(studio)/face-camera-animee/page.tsx",
      ].sort(),
    );
  });
});
