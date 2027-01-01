import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { sessionApi } from "@/services/auth";
import { apercevoirRetouche, appliquerRetouche, revenirAVersion } from "@/services/retouche-chat/service";
import { estGenerateurRetouche } from "@/services/retouche-chat/generateurs";
import { FABRIQUER_PAR_GENERATEUR, STATUT_REFUS_FABRIQUER } from "@/services/retouche-chat/tutoriel-fabriquer";
import { portsGenerateurStudio, retoucheChatActifServeur } from "@/services/retouche-chat/generateurs-studio";
import { portsStudio } from "@/services/retouche-chat/studio";
import { CLES_REGLAGE_LECTEUR } from "@/services/retouche-chat/lecteur-generateurs";
import { sansGenerateurActif, versionDeLaVideo, videoEnDiffusion } from "@/services/retouche-chat/garde-acces";
import { historiqueVersions, versionARetablir } from "@/services/retouche-chat/historique";
import { apercevoirRetoucheTutoriel, appliquerRetoucheTutoriel, etapeIdsDuFilm, type PortsFilm } from "@/services/retouche-chat/tutoriel-retouche-film";
import { depots, ErreurStudio, lireParametre } from "@/services/_commun";
import { avecApercuCommun } from "@/services/retouche-chat/apercu-route";

/**
 * CHAT DE RETOUCHE (lot R1) : `apercu` (comprend la phrase, dit l'impact, n'écrit rien), `appliquer` (re-rend les seules
 * scènes touchées, nouvelle version), `revenir` (retour à une version d'avant). Session exigée. Ports du studio NON
 * branchés par défaut (lecture simple, aucun appel réel, rendu à brancher par chaque générateur) : voir `studio.ts`.
 */
export const dynamic = "force-dynamic";

const schemaCorps = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("apercu"), generateur: z.string().max(40).optional(), videoId: z.string().min(1).max(80), demande: z.string().max(1000), instantMs: z.unknown().optional() }),
  z.strictObject({ action: z.literal("appliquer"), generateur: z.string().max(40).optional(), videoId: z.string().min(1).max(80), demande: z.string().max(1000), operations: z.array(z.unknown()).max(40), reglagesFilm: z.unknown().optional() }),
  z.strictObject({ action: z.literal("revenir"), generateur: z.string().max(40).optional(), videoId: z.string().min(1).max(80), versionId: z.string().min(1).max(80) }),
  // G14-04 : liste des versions lue en base (lecture seule) et « rétablir » (refaire) ; rien n'est écrit ni effacé.
  z.strictObject({ action: z.literal("historique"), generateur: z.string().max(40).optional(), videoId: z.string().min(1).max(80) }),
  z.strictObject({ action: z.literal("retablir"), generateur: z.string().max(40).optional(), videoId: z.string().min(1).max(80) }),
  // T-EXT-46b : « fabriquer » la version du plan retouché ; `generateur` OBLIGATOIRE, aucun accord de prix ni autre champ.
  z.strictObject({ action: z.literal("fabriquer"), generateur: z.string().max(40), videoId: z.string().min(1).max(80), demande: z.string().max(1000), plan: z.unknown(), reglagesFilm: z.unknown().optional() }),
]);

/** X-32 : le refus d'une version non prête se répond avec sa phrase ; toute autre erreur remonte. */
function repondreRefus(erreur: unknown) {
  if (erreur instanceof ErreurStudio && erreur.code === "VERSION_NON_PRETE") return NextResponse.json({ erreur: erreur.message }, { status: 409 });
  throw erreur;
}

export async function POST(requete: NextRequest) {
  if (!(await sessionApi())) return NextResponse.json({ erreur: "Connexion requise." }, { status: 401 });
  const corps = schemaCorps.safeParse(await requete.json().catch(() => null));
  if (!corps.success) return NextResponse.json({ erreur: "Demande illisible." }, { status: 400 });
  const c = corps.data;
  // Lot R3 : un générateur nommé n'est servi que si son réglage `retoucheChat.*` est allumé (éteint par défaut).
  if (c.generateur !== undefined && !estGenerateurRetouche(c.generateur)) return NextResponse.json({ erreur: "Générateur inconnu." }, { status: 400 });
  if (c.generateur !== undefined && !(await retoucheChatActifServeur(c.generateur))) return NextResponse.json({ erreur: "La retouche par chat n'est pas activée pour ce générateur." }, { status: 403 });
  // C7-02 : sans générateur nommé, la voie reste fermée (403) tant que `retoucheChat.sansGenerateur` n'est pas `true`.
  if (c.generateur === undefined && !(await sansGenerateurActif((id, defaut) => lireParametre<unknown>(id, defaut)))) return NextResponse.json({ erreur: "La retouche par chat n'est pas activée." }, { status: 403 });
  // C7-02 : `revenir` ne vise qu'une version de la même vidéo (avant tout port).
  if (c.action === "revenir" && !(await versionDeLaVideo(c.videoId, c.versionId, (id) => depots().versions.obtenir(id)))) return NextResponse.json({ erreur: "Cette version n'appartient pas à cette vidéo." }, { status: 404 });
  // N-22 : une vidéo programmée ou publiée ne se retouche pas (`appliquer`, `revenir`, `retablir`) ; `apercu` et `historique` n'écrivent rien.
  if ((c.action === "revenir" || c.action === "appliquer" || c.action === "retablir" || c.action === "fabriquer") && (await videoEnDiffusion(c.videoId, (id) => depots().videos.obtenir(id)))) return NextResponse.json({ erreur: "Cette vidéo est programmée ou publiée : elle ne se retouche pas ici." }, { status: 409 });
  // T-EXT-46b (SENSIBLE ARGENT) : action COMMUNE, table FERMÉE par générateur (le tutoriel seul) ; mêmes gardes que `appliquer`
  // ci-dessus (session, réglage du générateur, N-22). Les refus du fabricant tombent avant toute réservation.
  if (c.action === "fabriquer") {
    const fabricant = Object.hasOwn(FABRIQUER_PAR_GENERATEUR, c.generateur) ? FABRIQUER_PAR_GENERATEUR[c.generateur] : undefined;
    if (!fabricant) return NextResponse.json({ erreur: "La fabrication depuis le chat n'est pas encore branchée pour ce générateur." }, { status: 409 });
    const issue = await fabricant(c.videoId, c.plan, c.demande, c.reglagesFilm);
    if (issue.statut === "refusee") return NextResponse.json({ erreur: issue.raison }, { status: STATUT_REFUS_FABRIQUER[issue.motif] });
    return NextResponse.json({ statut: "lancee", travailId: issue.travailId });
  }
  // G14-04 : `historique` lit les seules versions de cette vidéo ; `retablir` en calcule la cible sur ces mêmes versions (C7-02 tenu).
  let cible: string | null = null;
  if (c.action === "historique" || c.action === "retablir") {
    const versions = await depots().versions.lister((x) => x.videoId === c.videoId);
    if (c.action === "historique") return NextResponse.json({ versions: historiqueVersions(versions, c.videoId) });
    const choisie = versions.find((v) => v.choisie);
    cible = choisie ? versionARetablir(versions, choisie.id) : null;
    if (cible === null) return NextResponse.json({ erreur: "Rien à rétablir." }, { status: 409 });
  }
  const ports = c.generateur !== undefined ? portsGenerateurStudio(c.generateur) : portsStudio();
  // T-EXT-53c : le tutoriel passe par `tutoriel-retouche-film.ts` (plan + film, « plan-pret » rendu au navigateur) ; mêmes gardes que
  // ci-dessus. Les autres générateurs : code d'aujourd'hui. // en attendant T-EXT-53b : règles seules, aucun lecteur ni appel Claude.
  if (c.generateur === "tutoriel-outil" && (c.action === "apercu" || c.action === "appliquer")) {
    const versionChoisie = async (videoId: string) => {
      const video = await depots().videos.obtenir(videoId);
      return video?.versionChoisieId ? await depots().versions.obtenir(video.versionChoisieId) : null;
    };
    const film: PortsFilm = {
      // Les étapes du film sont les cibles de la navigation filmée de la version choisie (pas les scènes du plan).
      etapesFilm: async (videoId) => etapeIdsDuFilm((await versionChoisie(videoId))?.commande?.entrees),
      reglagesAvant: async (videoId) => ((await versionChoisie(videoId))?.projetMontage as { tutoriel?: { reglagesFilm?: unknown } } | undefined)?.tutoriel?.reglagesFilm,
    };
    if (c.action === "apercu") return NextResponse.json(await apercevoirRetoucheTutoriel(c.videoId, c.demande, ports, film));
    return NextResponse.json(await appliquerRetoucheTutoriel(c.videoId, { demande: c.demande, operations: c.operations, ...(c.reglagesFilm !== undefined ? { reglagesFilm: c.reglagesFilm } : {}) }, ports, film));
  }
  // N-26 / D4-F3 : la démo face caméra LANCE sa retouche, seulement gratuite (reprise + planScenes + estimation 0) ; le chat n'écrit aucune version.
  if (c.action === "appliquer" && c.generateur === "demo-facecam") {
    const [{ appliquerRetoucheDemo }, { lancerRetoucheDemo }, { depsLancerDemoStudio }] = await Promise.all([import("@/services/retouche-chat/appliquer-demo"), import("@/services/retouche-chat/lancer-demo"), import("@/services/retouche-chat/deps-demo-studio")]);
    return NextResponse.json(await appliquerRetoucheDemo(c.videoId, { demande: c.demande, operations: c.operations }, ports, (d) => lancerRetoucheDemo(d, depsLancerDemoStudio(d.videoId, d.versionId))));
  }
  const avecCommun = (r: Awaited<ReturnType<typeof apercevoirRetouche>>) => c.action === "apercu" ? avecApercuCommun(r, { generateur: c.generateur, videoId: c.videoId, instantMs: c.instantMs }, { lire: (id, defaut) => lireParametre<unknown>(id, defaut), lireVersionChoisie: (v) => ports.lireVersionChoisie(v) }) : Promise.resolve(r);
  // S-05-b : l'aperçu d'un générateur à clé de lecteur passe par le lecteur commun (clé éteinte : les MÊMES ports).
  if (c.action === "apercu" && c.generateur !== undefined && Object.hasOwn(CLES_REGLAGE_LECTEUR, c.generateur)) {
    const { avecLecteurStudio } = await import("@/services/retouche-chat/lecteur-studio");
    return NextResponse.json(await avecCommun(await apercevoirRetouche(c.videoId, c.demande, await avecLecteurStudio(c.generateur, c.videoId, ports))));
  }
  if (c.action === "apercu") return NextResponse.json(await avecCommun(await apercevoirRetouche(c.videoId, c.demande, ports)));
  if (c.action === "appliquer") return NextResponse.json(await appliquerRetouche(c.videoId, { demande: c.demande, operations: c.operations }, ports));
  if (c.action === "retablir" && cible !== null) {
    try {
      await revenirAVersion(c.videoId, cible, ports);
    } catch (erreur) {
      return repondreRefus(erreur);
    }
    return NextResponse.json({ statut: "retablie", versionId: cible });
  }
  if (c.action !== "revenir") return NextResponse.json({ erreur: "Demande illisible." }, { status: 400 });
  try {
    await revenirAVersion(c.videoId, c.versionId, ports);
  } catch (erreur) {
    return repondreRefus(erreur);
  }
  return NextResponse.json({ statut: "revenue", versionId: c.versionId });
}
