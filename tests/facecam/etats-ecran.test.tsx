/** X-10 : états, libellés, constats de la prise, phrases d'attente et les deux composants (données inventées). */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Mini-rendu : les composants sont appelés à la main pour pouvoir cliquer (jsdom n'est pas installé). */
const h = vi.hoisted(() => ({ actif: null as null | { cases: unknown[]; i: number; effets?: (() => void | (() => void))[] } }));
vi.mock("react", async (original) => {
  const vrai = await original<typeof import("react")>();
  const useState = (init: unknown) => {
    const a = h.actif;
    if (!a) return vrai.useState(init);
    const i = a.i++;
    if (i >= a.cases.length) a.cases.push(typeof init === "function" ? (init as () => unknown)() : init);
    return [a.cases[i], (v: unknown) => void (a.cases[i] = typeof v === "function" ? (v as (x: unknown) => unknown)(a.cases[i]) : v)];
  };
  const useRef = (init: unknown) => {
    const a = h.actif;
    if (!a) return vrai.useRef(init);
    const i = a.i++;
    if (i >= a.cases.length) a.cases.push({ current: init });
    return a.cases[i];
  };
  const useEffect = (effet: () => void | (() => void), deps?: unknown[]) => (h.actif ? void h.actif.effets?.push(effet) : vrai.useEffect(effet, deps));
  return { ...vrai, default: vrai, useState, useRef, useEffect };
});

import { EtatMontage } from "@/components/facecam/parcours/EtatMontage";
import { BoutonsPrise, VotrePrise } from "@/components/facecam/parcours/VotrePrise";
import { EtatFacecam, LIBELLES_ETAT_FACECAM, MENTION_PLAFOND_FACECAM } from "@/domaine/facecam";
import { constatsDeLaPrise, etatDuTravail, phraseAttente, type ConstatPrise } from "@/domaine/facecam-constats";
import { ETAPES_PARCOURS, etapeCourante, etapesParlantes, type EtapeMoteurVue } from "@/domaine/facecam-parcours";

const texte = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
type Travail = Parameters<typeof etatDuTravail>[0];
const etape = (cle: string, statut: string) => ({ cle, nom: cle, icone: "film", dependDe: [], statut, progression: 0, sortieFichierIds: [] });
const travail = (statut: string, extra: Record<string, unknown> = {}) => ({ statut, etapes: [etape("coupes", "en_cours")], ...extra }) as unknown as Travail;
const MAINTENANT = Date.parse("2026-01-01T12:00:00.000Z");
const ilYA = (minutes: number) => new Date(MAINTENANT - minutes * 60_000).toISOString();
const avecJeton = (minutes: number) => travail("en_cours", { parametres: { chaine: { travaux: { image: { attente: { depuis: ilYA(minutes), rang: 1, raison: "autre-calcul" } } } } } });
const arret = (motif: string) => travail("echec", { parametres: { chaine: { echec: { brique: "transcrire", motif } } } });

const NOUVEAUX = [
  "mise-en-texte-ratee", "aucune-voix", "prise-illisible", "sous-titres-manquants", "en-file", "annulee", "envoi-refuse",
  "controle-non-fait", "prise-signalee", "a-verifier", "log-converti", "reecoute-en-cours", "animations-en-cours",
  "animation-repliee", "apercu-pret",
];

describe("les états", () => {
  it("sont 27, chacun avec un libellé, un ton et une étape", () => {
    const etats = Object.values(EtatFacecam);
    expect(etats).toHaveLength(27);
    expect(etats).toEqual(expect.arrayContaining(NOUVEAUX));
    for (const e of etats) {
      expect(LIBELLES_ETAT_FACECAM[e].libelle.length, e).toBeGreaterThan(3);
      expect(["attente", "pret", "orange"], e).toContain(LIBELLES_ETAT_FACECAM[e].ton);
      // « texte » et « avant-de-filmer » sont les valeurs sans état : un état oublié y tomberait.
      const pose = etapeCourante({ etat: e, texteValide: false });
      expect(ETAPES_PARCOURS.map((x) => x.id), e).toContain(pose);
      expect(["texte", "avant-de-filmer", "je-lis"], e).not.toContain(pose);
    }
  });

  it("mènent à la bonne étape", () => {
    const etapeDe = (e: string) => etapeCourante({ etat: e as EtatFacecam, texteValide: true });
    for (const e of ["mise-en-texte-ratee", "aucune-voix", "prise-illisible", "en-file", "annulee", "reecoute-en-cours", "animations-en-cours"]) expect(etapeDe(e), e).toBe("montage");
    expect(etapeDe("envoi-refuse")).toBe("envoi");
    for (const e of ["sous-titres-manquants", "controle-non-fait", "prise-signalee", "a-verifier", "log-converti", "animation-repliee", "apercu-pret"]) expect(etapeDe(e), e).toBe("ma-video");
  });

  it("les trois phrases d'arrêt sont celles du moteur", () => {
    const phrases = {
      "mise-en-texte-ratee": "La mise en texte n'a pas abouti. Votre prise est gardée.",
      "aucune-voix": "Aucune voix entendue. Votre prise est gardée.",
      "prise-illisible": "Cette vidéo n'a pas pu être lue. Votre prise est gardée.",
    };
    for (const [e, p] of Object.entries(phrases)) expect(LIBELLES_ETAT_FACECAM[e as EtatFacecam].libelle).toBe(p);
    // Le domaine n'importe pas le moteur : dès que le module des arrêts existe, ses phrases doivent s'y retrouver.
    const moteur = join(process.cwd(), "src/moteurs/montage-facecam/arret-clair.ts");
    if (existsSync(moteur)) for (const p of Object.values(phrases)) expect(readFileSync(moteur, "utf8")).toContain(p);
  });

  it("le plafond ne promet plus de geste", () => {
    const p = LIBELLES_ETAT_FACECAM[EtatFacecam.PlafondAtteint];
    expect(p.libelle).toBe("Claude n'est pas disponible : la vidéo sort en version simple.");
    expect(p.geste).toBeUndefined();
    expect(MENTION_PLAFOND_FACECAM).toBe("Claude n'est pas disponible : version simple.");
  });
});

describe("les étapes parlantes", () => {
  const moteur = (cles: string[]) => cles.map((cle) => ({ cle, statut: "en_attente" })) as EtapeMoteurVue[];

  it("quatre lignes sans animations, cinq avec, après « L'image »", () => {
    expect(etapesParlantes(moteur(["son", "coupes", "image", "sous-titres"])).map((e) => e.nom)).toEqual(["Le son", "Les coupes", "L'image", "Les sous-titres et cartes"]);
    const cinq = etapesParlantes([...moteur(["son", "coupes", "image", "sous-titres"]), { cle: "animations", statut: "en_cours" }]);
    expect(cinq.map((e) => e.nom)).toEqual(["Le son", "Les coupes", "L'image", "Les animations", "Les sous-titres et cartes"]);
    expect(cinq.map((e) => e.statut)).toEqual(["a-venir", "a-venir", "a-venir", "en-cours", "a-venir"]);
  });

  it.each(["reecoute", "apercu", "inconnue"])("« %s » se range en dernière ligne", (cle) => {
    const lignes = etapesParlantes([{ cle, statut: "en_cours" }]);
    expect(lignes.map((e) => e.statut)).toEqual(["a-venir", "a-venir", "a-venir", "en-cours"]);
  });
});

describe("etatDuTravail", () => {
  it.each([["mise-en-texte", "mise-en-texte-ratee"], ["aucune-voix", "aucune-voix"], ["illisible", "prise-illisible"]])("arrêt « %s »", (motif, etat) => {
    expect(etatDuTravail(arret(motif))).toBe(etat);
  });

  it("annulé, en file, attente de jeton, animations, réécoute, sinon rien", () => {
    expect(etatDuTravail(travail("annule"))).toBe("annulee");
    expect(etatDuTravail(travail("en_file"))).toBe("en-file");
    expect(etatDuTravail(avecJeton(1))).toBe("en-file");
    expect(etatDuTravail(travail("en_cours", { etapes: [etape("animations", "en_cours")] }))).toBe("animations-en-cours");
    expect(etatDuTravail(travail("en_cours", { etapes: [etape("reecoute", "en_cours")] }))).toBe("reecoute-en-cours");
    expect(etatDuTravail(travail("en_cours"))).toBeNull();
    expect(etatDuTravail(travail("echec"))).toBeNull();
  });

  it("un motif resté après une reprise ne compte plus", () => {
    expect(etatDuTravail(travail("en_cours", { parametres: { chaine: { echec: { motif: "aucune-voix" } } } }))).toBeNull();
  });

  const ABIMEES = [undefined, 12, { chaine: null }, { chaine: 3 }, { chaine: { echec: "x", travaux: "y", constatsPrise: "x" } }, { chaine: { echec: { motif: "toString" }, travaux: { a: null }, constatsPrise: [null, 4, {}] } }];
  it.each(ABIMEES)("donnée abîmée (%j) : jamais d'erreur", (parametres) => {
    for (const statut of ["echec", "en_cours"]) expect(etatDuTravail(travail(statut, { parametres, etapes: undefined }))).toBeNull();
    expect(constatsDeLaPrise(parametres)).toEqual([]);
    expect(phraseAttente(travail("en_cours", { parametres }), MAINTENANT)).toBeNull();
  });
});

const constat = (source: ConstatPrise["source"], id: string = source, n = 2): ConstatPrise => ({
  id,
  source,
  message: `Défaut ${id}.`,
  gestes: Array.from({ length: n }, (_, i) => ({ id: `${id}-${i}`, libelle: `Geste ${id} ${i}` })),
});

describe("constatsDeLaPrise", () => {
  it("range arrêt, son, image, couleurs, découpe, et garde deux gestes au plus", () => {
    const lus = constatsDeLaPrise({ chaine: { echec: { motif: "mise-en-texte" }, constatsPrise: [constat("decoupe"), constat("couleurs"), constat("son", "son", 3), constat("image")] } });
    expect(lus.map((c) => c.source)).toEqual(["arret", "son", "image", "couleurs", "decoupe"]);
    expect(lus[0].gestes.map((g) => g.libelle)).toEqual(["Réessayer", "Livrer sans montage"]);
    expect(lus[1].gestes).toHaveLength(2);
  });

  it("une prise illisible ne se livre pas sans montage", () => {
    const [c] = constatsDeLaPrise({ chaine: { echec: { motif: "illisible" } } });
    expect(c.gestes.map((g) => g.libelle)).toEqual(["Choisir une autre vidéo"]);
  });
});

describe("phraseAttente", () => {
  it("dit le rang et l'heure de début", () => {
    expect(phraseAttente(travail("en_file", { rang: 3, debutVers: "15 h 40" }), MAINTENANT)).toBe("Votre vidéo est la n° 3 en file. Début vers 15 h 40. Vous pouvez fermer cette page.");
  });
  it("dit qu'un autre calcul passe, sans jamais parler de dépense", () => {
    expect(phraseAttente(avecJeton(5), MAINTENANT)).toBe("Un autre calcul est en cours sur le serveur. Vous pouvez fermer cette page.");
  });
  it("après deux heures, dit depuis quand", () => {
    expect(phraseAttente(avecJeton(125), MAINTENANT)).toBe("Un autre calcul est en cours sur le serveur. Elle attend depuis 2 heures. Rien n'est perdu. Vous pouvez fermer cette page.");
  });
  it("rien hors attente", () => {
    for (const statut of ["en_cours", "termine", "annule", "echec"]) expect(phraseAttente(travail(statut, { rang: 2 }), MAINTENANT)).toBeNull();
  });
});

const rendrePrise = (constats: ConstatPrise[], onGeste?: () => Promise<{ ok: boolean; message?: string }>) => renderToStaticMarkup(createElement(VotrePrise, { constats, onGeste }));
const agir = async () => ({ ok: true });

describe("encart « Votre prise »", () => {
  it("rien sans constat", () => {
    expect(rendrePrise([])).toBe("");
  });

  it("un message par constat, deux boutons au plus (ceux du premier qui en a), puis la phrase", () => {
    const html = rendrePrise([constat("couleurs"), constat("son", "son", 0), constat("image")], agir);
    const t = texte(html);
    expect(html).toMatch(/<aside\b/);
    expect(t).toContain("Votre prise");
    expect(t.indexOf("Défaut son.")).toBeLessThan(t.indexOf("Défaut image."));
    expect(t.indexOf("Défaut image.")).toBeLessThan(t.indexOf("Défaut couleurs."));
    expect(html.match(/<button\b/g)).toHaveLength(2);
    expect(t).toContain("Geste image 0");
    expect(t).not.toContain("Geste couleurs 0");
    expect(t).toContain("Sans réponse, votre vidéo se fait quand même.");
  });

  it("un arrêt ne dit pas que la vidéo se fait quand même", () => {
    expect(texte(rendrePrise([constat("arret")], agir))).not.toContain("se fait quand même");
  });

  it("sans action branchée, aucun bouton muet", () => {
    expect(rendrePrise([constat("son")])).not.toMatch(/<button\b/);
  });

  it("un constat n'appelle rien tout seul", () => {
    const onGeste = vi.fn(agir);
    rendrePrise([constat("son")], onGeste);
    expect(onGeste).not.toHaveBeenCalled();
  });
});

type Noeud = ReactElement<{ children?: ReactNode; onClick?: () => void; disabled?: boolean }>;
function boutons(n: ReactNode): Noeud[] {
  if (Array.isArray(n)) return n.flatMap(boutons);
  if (!n || typeof n !== "object" || !("props" in n)) return [];
  const e = n as Noeud;
  if (typeof e.type === "function") return boutons((e.type as (p: unknown) => ReactNode)(e.props));
  return [...(e.type === "button" ? [e] : []), ...boutons(e.props.children)];
}
const montrer = (composant: () => ReactNode) => {
  const etat = { cases: [] as unknown[], i: 0 };
  return () => {
    etat.i = 0;
    h.actif = etat;
    try {
      const arbre = composant();
      const liste = boutons(arbre);
      h.actif = null;
      return { liste, html: renderToStaticMarkup(arbre as ReactElement) };
    } finally {
      h.actif = null;
    }
  };
};
const attendre = () => new Promise((ok) => setTimeout(ok, 0));

describe("les boutons", () => {
  beforeEach(() => {
    h.actif = null;
  });

  it("deux clics de suite : une seule action, boutons grisés pendant ce temps", async () => {
    let finir: (r: { ok: boolean }) => void = () => undefined;
    const onGeste = vi.fn(() => new Promise<{ ok: boolean }>((ok) => (finir = ok)));
    const vue = montrer(() => BoutonsPrise({ gestes: constat("son").gestes, faire: onGeste }));
    const avant = vue();
    avant.liste[0].props.onClick?.();
    avant.liste[0].props.onClick?.();
    avant.liste[1].props.onClick?.();
    expect(onGeste).toHaveBeenCalledTimes(1);
    expect(vue().liste.every((b) => b.props.disabled)).toBe(true);
    finir({ ok: true });
    await attendre();
    expect(vue().liste.some((b) => b.props.disabled)).toBe(false);
  });

  it.each([
    ["refus", async () => ({ ok: false, message: "Le montage n'a pas redémarré." }), "Le montage n'a pas redémarré."],
    ["panne", async () => Promise.reject(new Error("réseau")), "L'action n'a pas abouti."],
  ])("%s : l'erreur est dite, avec « Réessayer » qui relance la même action", async (_cas, faire, phrase) => {
    const onGeste = vi.fn(faire as () => Promise<{ ok: boolean; message?: string }>);
    const vue = montrer(() => BoutonsPrise({ gestes: constat("son").gestes, faire: onGeste }));
    vue().liste[0].props.onClick?.();
    await attendre();
    const apres = vue();
    expect(texte(apres.html)).toContain(phrase);
    const reessayer = apres.liste.find((b) => texte(renderToStaticMarkup(b)) === "Réessayer");
    reessayer?.props.onClick?.();
    await attendre();
    expect(onGeste).toHaveBeenCalledTimes(2);
    expect(onGeste.mock.calls[1]).toEqual(onGeste.mock.calls[0]);
  });
});

describe("EtatMontage", () => {
  const rendre = (t: Travail, extra: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(EtatMontage, { travail: t, maintenantMs: MAINTENANT, ...extra }));

  it("rien quand l'état de la vidéo suffit", () => {
    expect(rendre(travail("en_cours"))).toBe("");
  });

  it("dit l'état, la file et l'heure", () => {
    const t = texte(rendre(travail("en_file", { rang: 2, finEstimee: "2026-01-01T13:18:00.000Z" })));
    expect(t).toContain("En file : votre vidéo attend son tour.");
    expect(t).toContain("n° 2 en file");
    expect(t).toContain("Vous pouvez fermer cette page.");
    expect(t).toContain("Prête vers 14 h 20");
  });

  it("sur une page laissée ouverte, l'horloge avance chaque minute puis s'arrête au démontage", () => {
    vi.useFakeTimers({ now: MAINTENANT });
    try {
      const etat = { cases: [] as unknown[], i: 0, effets: [] as (() => void | (() => void))[] };
      const rendu = () => {
        Object.assign(etat, { i: 0, effets: [] });
        h.actif = etat;
        try {
          return texte(renderToStaticMarkup(EtatMontage({ travail: avecJeton(120) }) as ReactElement));
        } finally {
          h.actif = null;
        }
      };
      expect(rendu()).not.toContain("Elle attend depuis");
      const demontages = etat.effets.map((effet) => effet());
      vi.advanceTimersByTime(60_000);
      expect(rendu()).toContain("Elle attend depuis 2 heures.");
      for (const demonter of demontages) if (demonter) demonter();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("un arrêt montre ses boutons quand l'action est branchée", () => {
    const t = texte(rendre(arret("mise-en-texte"), { onGeste: agir }));
    expect(t).toContain("Réessayer");
    expect(t).toContain("Livrer sans montage");
    const illisible = texte(rendre(arret("illisible"), { onGeste: agir }));
    expect(illisible).toContain("Choisir une autre vidéo");
    expect(illisible).not.toContain("Livrer sans montage");
    expect(rendre(arret("mise-en-texte"))).not.toMatch(/<button\b/);
  });
});
