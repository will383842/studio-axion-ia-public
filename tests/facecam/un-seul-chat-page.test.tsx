/**
 * X-43 : la fiche `/videos/[id]` rend un seul chat quand `retoucheChat.facecamMonteur` est allumé, et exactement ce
 * qu'elle rend aujourd'hui quand il est éteint. La vraie page, sur les dépôts en mémoire ; on lit son onglet « Retouches ».
 */
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockHeaders, mockNavigation, reinitialiserRequete } from "../helpers/next-mocks";
import { preparerMotDePasse } from "../helpers/g1a";

vi.mock("next/headers", () => mockHeaders);
vi.mock("next/navigation", () => mockNavigation);
const discuter = vi.fn();
vi.mock("@/services/monteur-facecam", async (original) => ({
  ...(await original<typeof import("@/services/monteur-facecam")>()),
  discuterAvecMonteur: discuter,
}));

const { reinitialiserDepots, depots } = await import("@/donnees/memoire");
const auth = await import("@/services/auth");
const { ecrireParametre } = await import("@/services/_commun");
const { PorteUniqueChat } = await import("@/components/retouche-chat/PorteUniqueChat");
const { AnciennesDemandes } = await import("@/components/videos/fiche/AnciennesDemandes");
const { listerFormats } = await import("@/formats");
const { proposerModification } = await import("@/services/modifications");
const { default: PageVideo } = await import("@/app/(studio)/videos/[id]/page");

const MDP = "essai-x43-page";
const VIDEO = "v-04";
const CLE = "retoucheChat.facecamMonteur";

const demande = (n: number, statut: string) => ({ id: `m${n}`, date: `2026-12-0${n}T10:00:00.000Z`, demande: `ancienne demande ${n}`, resume: `ancienne réponse ${n}`, operations: [], planIds: [], plansTouches: [], cout: { centimes: 0, devise: "EUR" }, statut, versionId: "v" });
const HISTORIQUE = [demande(1, "confirmee"), demande(2, "hors-capacite"), demande(3, "proposee")];

/** Le contenu de l'onglet « Retouches », composants serveur résolus. */
async function ongletRetouches(): Promise<string> {
  const page = await PageVideo({ params: Promise.resolve({ id: VIDEO }) });
  const onglets = trouver(page, (p) => Array.isArray(p.onglets))!.props as { onglets: { valeur: string; contenu: ReactNode }[] };
  const contenu = onglets.onglets.find((o) => o.valeur === "retouches")!.contenu as ReactElement<{ className: string; children: ReactNode[] }>;
  const enfants = await Promise.all(
    contenu.props.children.map(async (e) => (isValidElement(e) && e.type === PorteUniqueChat ? await PorteUniqueChat(e.props as Parameters<typeof PorteUniqueChat>[0]) : e)),
  );
  return renderToStaticMarkup(createElement("div", { className: contenu.props.className }, ...enfants));
}

function trouver(noeud: unknown, oui: (props: Record<string, unknown>) => boolean): ReactElement | null {
  if (Array.isArray(noeud)) return noeud.map((n) => trouver(n, oui)).find(Boolean) ?? null;
  if (!isValidElement(noeud)) return null;
  const props = noeud.props as Record<string, unknown>;
  if (oui(props)) return noeud;
  return Object.values(props).map((v) => trouver(v, oui)).find(Boolean) ?? null;
}

/** Zones de saisie d'une demande : celles des formulaires et de l'ancien chat (les champs de la miniature n'en sont pas). */
const champs = (html: string) => html.match(/<textarea|placeholder="Que voulez-vous changer \?"/g)?.length ?? 0;

async function poser(formatId: string, historique: unknown[] = []) {
  await depots().videos.modifier(VIDEO, { formatId, statut: "prete", estDemo: false });
  const version = (await depots().versions.obtenir((await depots().videos.obtenir(VIDEO))!.versionChoisieId!))!;
  await depots().versions.modifier(version.id, { commande: { ...version.commande, formatId }, statut: "prete" });
  await ecrireParametre(`modifications.${VIDEO}`, historique);
}

beforeAll(async () => {
  await preparerMotDePasse(MDP);
});
beforeEach(async () => {
  reinitialiserDepots();
  reinitialiserRequete();
  discuter.mockClear();
  await auth.seConnecter(MDP, false);
});

describe("X-43 · ancienne vidéo animée : son chat, un seul", () => {
  it("éteint : les deux chats d'aujourd'hui", async () => {
    await poser("facecam-animee");
    const html = await ongletRetouches();
    expect(html).toContain("Retoucher par message");
    expect(html).toContain("Demander une modification");
    // « Demander une modification » et l'ancien chat.
    expect(champs(html)).toBe(2);
  });

  it("allumé : un seul champ, celui de « Demander une modification », et le monteur n'est pas appelé", async () => {
    await poser("facecam-animee", HISTORIQUE);
    await ecrireParametre(CLE, true);
    const html = await ongletRetouches();
    expect(html).not.toContain("Retoucher par message");
    expect(html).toContain("Demander une modification");
    expect(html).toContain("ancienne demande 1");
    expect(champs(html)).toBe(1);
    expect(discuter).not.toHaveBeenCalled();
  });
});

describe("X-43 · ancienne vidéo animée : sa demande part toujours", () => {
  it("allumé : la demande est lue par le formulaire gardé, rangée avec les anciennes, jamais par le monteur", async () => {
    await poser("facecam-animee", HISTORIQUE);
    await ecrireParametre(CLE, true);
    const reponse = await proposerModification(VIDEO, "enlève le plan 2");
    const html = await ongletRetouches();
    expect(html).toContain("enlève le plan 2");
    expect(reponse.demande).toBe("enlève le plan 2");
    expect(discuter).not.toHaveBeenCalled();
  });
});

describe("X-43 · vidéo face caméra : les anciens messages en lecture", () => {
  it("allumé : lus dans l'ordre, sans bouton ni champ, données intactes", async () => {
    await poser("facecam", [HISTORIQUE[2], HISTORIQUE[0], HISTORIQUE[1]]);
    await ecrireParametre(CLE, true);
    const avant = JSON.stringify((await depots().parametres.obtenir(`modifications.${VIDEO}`))!.valeur);
    const html = await ongletRetouches();
    expect(html).toContain("Ces demandes datent de l&#x27;ancien chat.");
    const places = [1, 2, 3].map((n) => html.indexOf(`ancienne demande ${n}`));
    expect(places.every((p) => p >= 0)).toBe(true);
    expect([...places].sort((a, b) => a - b)).toEqual(places);
    expect(html).toContain("ancienne réponse 2");
    expect(html.match(/N&#x27;a pas été lancée\. Redites-la à votre monteur\./g)).toHaveLength(1);
    expect(html).not.toContain("Confirmer");
    expect(champs(html)).toBe(0);
    expect(JSON.stringify((await depots().parametres.obtenir(`modifications.${VIDEO}`))!.valeur)).toBe(avant);
  });

  it("allumé, sans la vue du monteur : la demande est dite non lancée, sans renvoyer à un monteur absent", async () => {
    await poser("facecam", HISTORIQUE);
    await ecrireParametre(CLE, true);
    const version = (await depots().versions.obtenir((await depots().videos.obtenir(VIDEO))!.versionChoisieId!))!;
    await depots().versions.modifier(version.id, { commande: { ...version.commande, formatId: "facecam-animee" } });
    const html = await ongletRetouches();
    expect(html).toContain("N&#x27;a pas été lancée.");
    expect(html).not.toContain("Redites-la à votre monteur");
  });

  it("allumé, sans ancienne demande : rien de plus", async () => {
    await poser("facecam");
    const eteint = await ongletRetouches();
    await ecrireParametre(CLE, true);
    expect(await ongletRetouches()).toBe(eteint);
  });

  it("le composant ne rend rien sans historique et ne pose aucun bouton", () => {
    expect(renderToStaticMarkup(createElement(AnciennesDemandes, { historique: [] }))).toBe("");
    const html = renderToStaticMarkup(createElement(AnciennesDemandes, { historique: HISTORIQUE as never }));
    expect(html).not.toMatch(/<button|<textarea|<input|<form/);
  });
});

describe("X-43 · éteint et autres formats : rien ne change", () => {
  it.each(["facecam", "facecam-animee"])("%s : « true », 1, false = réglage absent, au caractère près", async (formatId) => {
    await poser(formatId, HISTORIQUE);
    const aujourdHui = await ongletRetouches();
    expect(aujourdHui).not.toContain("ancien chat");
    for (const valeur of [false, "true", 1]) {
      await ecrireParametre(CLE, valeur);
      expect(await ongletRetouches(), String(valeur)).toBe(aujourdHui);
    }
  });

  it("aucun autre format ne change quand le réglage est allumé", async () => {
    const autres = listerFormats({ inclureMasques: true, inclureReservesAWill: true }).map((f) => f.id).filter((id) => !["facecam", "facecam-animee", "image-video"].includes(id));
    expect(autres).toEqual(expect.arrayContaining(["avocat", "tutoriel-outil", "video-longue", "demo-facecam", "tableau-anime", "cas-concret"]));
    for (const formatId of autres) {
      await poser(formatId, HISTORIQUE);
      await ecrireParametre(CLE, false);
      const eteint = await ongletRetouches();
      await ecrireParametre(CLE, true);
      expect(await ongletRetouches(), formatId).toBe(eteint);
    }
  });
});
