/**
 * S-14-b-v20l : la PORTE UNIQUE du chat de retouche est posée sur la fiche d'une vidéo, derrière le réglage
 * `retoucheChat.porteUnique`, ÉTEINT par défaut. Un test par changement :
 *  (a) le composant existe et la page des vidéos le pose à la place du chat d'aujourd'hui ;
 *  (b) éteinte (absent, null, false, "true", 1, lecture qui lève) : rendu identique à aujour d'hui, une seule lecture de la clé ;
 *  (c) allumée : un générateur garde son chat ET son propre réglage (cette porte n'allume rien) ;
 *  (d) allumée : un format sans chat rend la phrase simple du routeur ;
 *  (e) allumée : tableu animé, cas concrêt et monteur ne rendent rien et ne construisent aucan port ;
 *  (f) l'inventaire des interrupteurs porte la clé neuve, éteinte, avec son lecteur (R-9) ;
 *  (g) gardes du composant : aucan montant, une seule lecture de réglage, aucine écriture.
 * Doubles : `lireParametre` et les ports du studio. Aucan appel rézeau, aucine dépense, 0 €.
 */
import { existsSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { controler } from "../../outils/gardes/regles-de-fer.mjs";

const CLE_PORTE = "retoucheChat.porteUnique";
const COMPOSANT = "src/components/retouche-chat/PorteUniqueChat.tsx";
const PAGE_VIDEO = "src/app/(studio)/videos/[id]/page.tsx";
const INVENTAIRE = "tests/usine/inventaire/retouche-chat.test.ts";

const etat = vi.hoisted(() => ({
  porte: undefined as unknown,
  panne: false,
  allumes: [] as string[],
  lues: [] as string[],
  ports: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/services/_commun", () => ({
  lireParametre: async (id: string, defaut: unknown) => {
    etat.lues.push(id);
    if (id !== CLE_PORTE) return defaut;
    if (etat.panne) throw new Error("base en panne");
    // Même contrat que la vraie lecture : `null` vaut absent (`?? defaut`).
    return etat.porte ?? defaut;
  },
  depots: () => ({ versions: { obtenir: async () => null } }),
}));
vi.mock("@/services/retouche-chat/generateurs-studio", () => ({
  retoucheChatActifServeur: async (g: string) => etat.allumes.includes(g),
  portsGenerateurStudio: (g: string) => {
    etat.ports.push(g);
    return { lireVersionChoisie: async () => null };
  },
}));

const { PorteUniqueChat } = await import("@/components/retouche-chat/PorteUniqueChat");
const { RetoucheChatGenerateur } = await import("@/components/retouche-chat/RetoucheChatGenerateur");
const { PHRASE_SANS_CHAT } = await import("@/services/retouche-chat/routeur");

/** Ce que la porte rend : l'élément rendu, ou `null` si elle ne rend rien. */
const rendre = (formatId: string) => PorteUniqueChat({ videoId: "v-1", formatId });
/** Ce que la fiche d'une vidéo rend aujour d'hui, sans la porte. */
const rendreAujourDHui = (formatId: string) => RetoucheChatGenerateur({ videoId: "v-1", formatId });

beforeEach(() => {
  etat.porte = undefined;
  etat.panne = false;
  etat.allumes = [];
  etat.lues = [];
  etat.ports = [];
});

describe("S-14-b · la porte unique est posée et reste éteinte", () => {
  it("(a) le composant existe, et la page des vidéos le pose à la place du chat d'aujourd'hui", () => {
    expect(existsSync(COMPOSANT)).toBe(true);
    const page = readFileSync(PAGE_VIDEO, "utf8");
    expect(page).toContain('import { PorteUniqueChat } from "@/components/retouche-chat/PorteUniqueChat";');
    expect(page).toMatch(/<PorteUniqueChat videoId=\{v\.id\} formatId=\{v\.formatId\}/);
    expect(page).not.toContain("RetoucheChatGenerateur");
  });

  it("(b) éteinte (absent, null, false, « true », 1, lecture qui lève) : rendu identique à aujour d'hui, une seule lecture de la clé", async () => {
    etat.allumes = ["facecam-animee"];
    const aujourDHui = await rendreAujourDHui("facecam-animee");
    expect(aujourDHui).not.toBeNull();
    const valeurs: [string, unknown, boolean][] = [
      ["absent", undefined, false],
      ["null", null, false],
      ["false", false, false],
      ['"true"', "true", false],
      ["1", 1, false],
      ["lecture qui lève", undefined, true],
    ];
    for (const [nom, valeur, panne] of valeurs) {
      etat.porte = valeur;
      etat.panne = panne;
      etat.lues = [];
      expect(await rendre("facecam-animee"), nom).toEqual(aujourDHui);
      expect(etat.lues.filter((c) => c === CLE_PORTE).length, nom).toBe(1);
      expect(etat.lues[0], nom).toBe(CLE_PORTE);
    }
    // Un format sans chat : rien, comme aujour d'hui.
    expect(await rendre("podcast")).toBeNull();
  });

  it("(c) allumée : un générateur garde son chat, et c'est SON réglage qui décide (la porte n'allume rien)", async () => {
    etat.porte = true;
    etat.allumes = ["facecam-animee"];
    expect(await rendre("facecam-animee")).toEqual(await rendreAujourDHui("facecam-animee"));
    // Le réglage du générateur `avocat` reste éteint : la porte allumée ne rend rien pour lui.
    etat.allumes = [];
    expect(await rendre("avocat")).toBeNull();
  });

  it("(d) allumée : un format sans chat rend la phrase simple du routeur", async () => {
    etat.porte = true;
    const el = await rendre("podcast");
    expect(el).not.toBeNull();
    expect(el!.props.children).toBe(PHRASE_SANS_CHAT);
  });

  it("(e) allumée : tableu animé, cas concrêt et monteur ne rendent rien, sans construire aucan port", async () => {
    etat.porte = true;
    etat.allumes = ["facecam-animee"];
    for (const formatId of ["tableau-anime", "cas-concret", "facecam"]) {
      etat.lues = [];
      etat.ports = [];
      expect(await rendre(formatId), formatId).toBeNull();
      expect(etat.lues, formatId).toEqual([CLE_PORTE]);
      expect(etat.ports, formatId).toEqual([]);
    }
  });
});

describe("X-43 · la porte se cache quand la fiche garde un seul chat", () => {
  it("cachée : rien n'est rendu ni lu, porte éteinte ou allumée", async () => {
    etat.allumes = ["facecam-animee"];
    for (const porte of [false, true]) {
      etat.porte = porte;
      etat.lues = [];
      expect(await PorteUniqueChat({ videoId: "v-1", formatId: "facecam-animee", cache: true })).toBeNull();
      expect(etat.lues).toEqual([]);
    }
  });
});

describe("S-14-b · inventaire et gardes", () => {
  it("(f) l'inventaire des interrupteurs porte la clé neuve, éteinte, avec son lecteur (R-9)", () => {
    const inv = readFileSync(INVENTAIRE, "utf8");
    expect(inv).toMatch(/\{ cle: "retoucheChat\.porteUnique", etat: "eteint", appel: "src\/components\/retouche-chat\/PorteUniqueChat\.tsx", declare: "src\/services\/retouche-chat\/routeur\.ts"/);
    expect(inv).toMatch(/nombre: \{ litterales: 1, constantes: 7, gabarits: 0, planScenes: 0, retouche: 6, exclusCles: 0, parExpression: 3, env: 0 \}/);
    expect(inv).not.toMatch(/retoucheChat\.porteUnique", etat: "allume"/);
  });

  it("(g) le composant ne dit aucan montant et ne lit le réglage qu'une fois", () => {
    const src = readFileSync(COMPOSANT, "utf8");
    const r = controler([{ chemin: COMPOSANT, contenu: src }], { exceptions: {} }) as { defauts: { regle: string }[] };
    expect(r.defauts).toEqual([]);
    expect(src.match(/lireParametre</g)!.length).toBe(1);
    expect(src).toContain("choisirPorte(formatId");
    expect(src).not.toMatch(/ecrireParametre/);
  });
});
