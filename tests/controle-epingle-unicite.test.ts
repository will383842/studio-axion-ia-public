/**
 * CONTRÔLE AVANT DÉPART — règles d'unicité des textes (15 à 19). Chaque règle a un test qui rougit sans elle.
 * Données fictives, aucun réseau.
 */
import { describe, expect, it } from "vitest";
import {
  controlerEpingleAvantDepart, similarite, trigrammes, GABARITS_GENERIQUES, MOTS_JARGON, METIERS_COURANTS, MOTS_GABARIT,
  SEUIL_AUTRES_AVERTISSEMENT, SEUIL_AUTRES_BLOQUANT, SEUIL_PAGE_AVERTISSEMENT, SEUIL_PAGE_BLOQUANT, SEUIL_INCLUSION_PAGE_BLOQUANT,
  type EntreeControleDepart, type PageLue,
} from "@/domaine/epingles/controle-avant-depart";
import { controlerEpingleEdge } from "@/services/epingles/controle-epingle-depart";

const LIEN = "https://axion-ia.com/fr/blog/formation-ia-dirigeants";
const TITRE = "Formation IA 2026 : le guide pour dirigeants de PME";
const ALT = `Visuel vertical bleu et orange montrant un dirigeant devant un tableau de bord, avec le titre ${TITRE} inscrit en grand au centre.`;
const MAINTENANT = "2026-11-10T08:00:00Z";
const META = "Découvrez comment une formation IA aide les dirigeants de PME à gagner du temps : méthode, étapes, erreurs à éviter et exemples concrets à appliquer.";
const LD = (t: string, extra = "") => `<script type="application/ld+json">{"@context":"https://schema.org","@type":"${t}"${extra}}</script>`;

/** Phrase de n mots tous différents (trigrammes tous distincts). */
const texteUnique = (prefixe: string, n: number): string => Array.from({ length: n }, (_, i) => `${prefixe}${i}`).join(" ");
/** Variante : garde les k premiers mots de `base`, remplace le reste. */
const MOTS = (n: number, p = "m") => texteUnique(p, n);

function page(texteMain: string, meta = META): PageLue {
  const h2 = [1, 2, 3].map((i) => `<h2>Partie ${i}</h2>`).join("");
  const tete = `<title>Formation IA pour dirigeants : le guide complet</title><meta name="description" content="${meta}"><link rel="canonical" href="${LIEN}"><meta property="og:image" content="https://axion-ia.com/og.png"><meta property="og:image:width" content="1200"><meta property="og:type" content="article"><meta property="article:published_time" content="2026-10-01">${LD("Organization")}${LD("BreadcrumbList")}${LD("BlogPosting", `,"dateModified":"2026-10-01"`)}`;
  const corps = texteMain.length >= 3000 ? texteMain : `${texteMain} ${"formation dirigeants entreprise ".repeat(150)}`;
  return { etat: "lue", statut: 200, redirigee: false, html: `<!doctype html><html><head>${tete}</head><body><main><h1>Formation IA 2026 pour dirigeants</h1><time datetime="2026-10-01">1 octobre 2026</time>${h2}<p>${corps}</p></main></body></html>` };
}

const entree = (description: string | undefined, p: Partial<EntreeControleDepart> = {}): EntreeControleDepart => ({
  reseau: "pinterest",
  epingle: { id: "vis_a", titre: TITRE, texteAlternatif: ALT, lien: LIEN, dateEnvoi: "2026-11-12T08:00:00Z", ...(description !== undefined ? { description } : {}) },
  page: page("Texte de la page sans rapport avec la description testée."),
  sitemaps: { pages: [LIEN], pagesAvecImage: [LIEN] },
  autres: [],
  maintenant: MAINTENANT,
  ...p,
});
const autre = (description: string, dateEnvoi = "2026-11-13T08:00:00Z", extra: object = {}) => ({ id: "vis_b", titre: "Un autre titre complet sur les agents IA", lien: "https://axion-ia.com/fr/blog/autre", dateEnvoi, description, ...extra });
const regles = (e: EntreeControleDepart, liste: "bloquants" | "avertissements") => controlerEpingleAvantDepart(e)[liste].map((c) => c.regle);

const DESC = `${MOTS(60, "propre")}`;

describe("mesure : trigrammes et Jaccard", () => {
  it("textes identiques = 1, sans rapport = 0, accents et ponctuation ignorés", () => {
    expect(similarite("Gagner du temps, chaque semaine !", "gagner du temps chaque semaine")).toBe(1);
    expect(similarite(MOTS(30, "a"), MOTS(30, "b"))).toBe(0);
    expect(similarite("Éléphant été à l'école ici", "elephant ete a l ecole ici")).toBe(1);
  });
  it("texte trop court (moins de 3 mots) : rien à comparer", () => {
    expect(trigrammes("deux mots").size).toBe(0);
    expect(similarite("deux mots", "deux mots")).toBeUndefined();
  });
  it("seuils cohérents", () => {
    expect(SEUIL_AUTRES_AVERTISSEMENT).toBeLessThan(SEUIL_AUTRES_BLOQUANT);
    expect(SEUIL_PAGE_AVERTISSEMENT).toBeLessThan(SEUIL_PAGE_BLOQUANT);
    expect([SEUIL_AUTRES_BLOQUANT, SEUIL_AUTRES_AVERTISSEMENT, SEUIL_PAGE_BLOQUANT, SEUIL_PAGE_AVERTISSEMENT]).toEqual([0.7, 0.5, 0.8, 0.6]);
  });
});

describe("règle 15 — ressemblance avec les autres épingles", () => {
  // 30 mots identiques puis des mots propres : trigrammes communs = 28 ; on dose pour viser un indice précis.
  const proche = (communs: number, total = 40) => `${MOTS(communs, "c")} ${texteUnique("x", total - communs)}`;
  const base = proche(40, 40);
  it("identique ou presque : bloquant (>= 0,70)", () => {
    const r = regles(entree(base, { autres: [autre(`${MOTS(36, "c")} ${texteUnique("z", 4)}`)] }), "bloquants");
    expect(r).toContain(15);
  });
  it("entre 0,50 et 0,70 : avertissement seulement", () => {
    // 28 mots communs sur 40 : 26 trigrammes communs sur 38 + 38 - 26 = 50 -> 0,52
    const a = entree(MOTS(28, "c") + " " + texteUnique("p", 12), { autres: [autre(MOTS(28, "c") + " " + texteUnique("q", 12))] });
    expect(regles(a, "avertissements")).toContain(15);
    expect(regles(a, "bloquants")).not.toContain(15);
  });
  it("texte propre : aucune alerte", () => {
    const e = entree(DESC, { autres: [autre(MOTS(60, "autre"))] });
    expect([...regles(e, "avertissements"), ...regles(e, "bloquants")]).not.toContain(15);
  });
  it("semaine ET mois : une épingle d'un autre mois n'est pas comparée, celle du même mois (autre semaine) l'est", () => {
    const copie = DESC;
    expect(regles(entree(DESC, { autres: [autre(copie, "2026-12-20T08:00:00Z")] }), "bloquants")).not.toContain(15);
    expect(regles(entree(DESC, { autres: [autre(copie, "2026-11-25T08:00:00Z")] }), "bloquants")).toContain(15);
    expect(regles(entree(DESC, { autres: [autre(copie, "2026-11-12T10:00:00Z")] }), "bloquants")).toContain(15);
  });
  it("l'épingle contrôlée n'est pas comparée à elle-même ; l'interrupteur éteint = avertissement", () => {
    expect(regles(entree(DESC, { autres: [autre(DESC, undefined, { id: "vis_a" })] }), "bloquants")).not.toContain(15);
    const e = entree(DESC, { autres: [autre(DESC)], reglages: { bloquantes: false } });
    expect(regles(e, "bloquants")).not.toContain(15);
    expect(regles(e, "avertissements")).toContain(15);
  });
  it("donnée absente : pas de blocage (description absente, autre sans description)", () => {
    expect(regles(entree(undefined, { autres: [autre(DESC)] }), "bloquants")).not.toContain(15);
    expect(regles(entree("", { autres: [autre(DESC)] }), "bloquants")).not.toContain(15);
    expect(regles(entree(DESC, { autres: [{ ...autre(DESC), description: undefined }] }), "bloquants")).not.toContain(15);
  });
  it("une épingle publiée le même mois (textes seulement) ne déclenche pas la règle 9", () => {
    const e = entree(DESC, { autres: [{ ...autre(MOTS(60, "z")), titre: TITRE, textesSeulement: true }] });
    expect(regles(e, "bloquants")).not.toContain(9);
  });
  it("à l'envoi : avertissement, jamais un refus d'une épingle déjà validée", () => {
    const e = entree(DESC, { moment: "envoi", autres: [autre(DESC)] });
    expect(regles(e, "bloquants")).not.toContain(15);
    expect(regles(e, "avertissements")).toContain(15);
  });
});

describe("règle 16 — ressemblance avec la page cible", () => {
  const debutPage = MOTS(60, "pg");
  it("description recopiée de la meta description : bloquant (>= 0,80)", () => {
    const meta = "Découvrez comment une formation IA aide les dirigeants de PME à gagner du temps avec une méthode claire en cinq étapes simples à suivre pas à pas dès cette semaine";
    expect(regles(entree(meta, { page: page("Texte neutre.", meta) }), "bloquants")).toContain(16);
  });
  it("description recopiée du début du texte de la page : bloquant", () => {
    expect(regles(entree(debutPage, { page: page(`${debutPage} suite du texte de la page`) }), "bloquants")).toContain(16);
  });
  it("entre 0,60 et 0,80 : avertissement seulement", () => {
    // 36 mots communs sur 40 -> (34)/(38+38-34)=0,81 : on en prend 30 sur 40 -> 28/(38+38-28)=0,58 ; 32 sur 40 -> 30/46=0,65
    const description = `${MOTS(32, "pg")} ${texteUnique("d", 8)}`;
    const e = entree(description, { page: page(`${MOTS(32, "pg")} ${texteUnique("e", 8)} fin`) });
    expect(regles(e, "avertissements")).toContain(16);
    expect(regles(e, "bloquants")).not.toContain(16);
  });
  it("description courte (moins de 40 mots) recopiée telle quelle dans la page : bloquant", () => {
    const courte = MOTS(20, "cp");
    expect(regles(entree(courte, { page: page(`${MOTS(10, "avant")} ${courte} ${MOTS(30, "apres")}`) }), "bloquants")).toContain(16);
  });
  it("description de 5 à 12 mots incluse dans une page où le Jaccard la dilue : bloquant par inclusion (> seuil)", () => {
    expect(SEUIL_INCLUSION_PAGE_BLOQUANT).toBe(0.8);
    const courte = MOTS(8, "ic");
    const e = entree(courte, { page: page(`${MOTS(10, "avant")} ${courte} ${MOTS(30, "apres")}`) });
    expect(regles(e, "bloquants")).toContain(16);
    expect(controlerEpingleAvantDepart(e).bloquants.find((c) => c.regle === 16)?.message).toContain("recopiée");
  });
  it("description de 5 à 12 mots à moitié reprise : pas de blocage par inclusion", () => {
    const courte = `${MOTS(5, "ic")} ${texteUnique("neuf", 3)}`;
    const e = entree(courte, { page: page(`${MOTS(10, "avant")} ${MOTS(5, "ic")} ${texteUnique("autre", 3)} ${MOTS(30, "apres")}`) });
    expect(regles(e, "bloquants")).not.toContain(16);
  });
  it("description courte sans rapport avec la page : rien", () => {
    const e = entree(MOTS(20, "cp"), { page: page(MOTS(80, "autre")) });
    expect([...regles(e, "avertissements"), ...regles(e, "bloquants")]).not.toContain(16);
  });
  it("texte propre : rien", () => {
    const e = entree(DESC, { page: page(debutPage) });
    expect([...regles(e, "avertissements"), ...regles(e, "bloquants")]).not.toContain(16);
  });
  it("page non lue : règle sautée, pas de blocage", () => {
    const e = entree(debutPage, { page: { etat: "incertaine", raison: "délai dépassé" } });
    expect(controlerEpingleAvantDepart(e).ok).toBe(true);
    expect(regles(e, "bloquants")).not.toContain(16);
  });
  it("interrupteur éteint : avertissement", () => {
    const e = entree(debutPage, { page: page(debutPage), reglages: { bloquantes: false } });
    expect(regles(e, "bloquants")).not.toContain(16);
    expect(regles(e, "avertissements")).toContain(16);
  });
});

describe("règle 17 — gabarit recopié", () => {
  const debut = `${MOTS(MOTS_GABARIT, "g")}`;
  it("mêmes 12 premiers mots qu'une autre épingle : avertissement (même si la suite diffère)", () => {
    const e = entree(`${debut} ${texteUnique("u", 30)}`, { autres: [autre(`${debut} ${texteUnique("v", 30)}`)] });
    expect(regles(e, "avertissements")).toContain(17);
    expect(regles(e, "bloquants")).not.toContain(17);
  });
  it("un mot différent parmi les 12 premiers : pas de gabarit", () => {
    const e = entree(`${debut} ${texteUnique("u", 30)}`, { autres: [autre(`${debut.replace("g5", "autre")} ${texteUnique("v", 30)}`)] });
    expect(regles(e, "avertissements")).not.toContain(17);
  });
  it("description plus courte que 12 mots : rien", () => {
    expect(regles(entree("trois petits mots", { autres: [autre("trois petits mots")] }), "avertissements")).not.toContain(17);
  });
});

describe("règle 18 — jargon sans bénéfice", () => {
  const e = (d: string) => entree(d);
  it("automatisation, intégration, workflow, agent sans bénéfice dans la phrase : avertissement", () => {
    for (const m of ["automatisation", "intégration", "workflow", "agent"]) expect(regles(e(`Nous parlons d'${m === "automatisation" ? "automatisation" : m} en détail pour les PME.`), "avertissements"), m).toContain(18);
    expect(MOTS_JARGON).toEqual(["automatisation", "integration", "workflow", "agent"]);
  });
  it("avec un bénéfice nommé dans la même phrase : rien", () => {
    expect(regles(e("Une automatisation pour gagner deux heures par semaine sur vos devis."), "avertissements")).not.toContain(18);
  });
  it("le bénéfice doit être dans la MÊME phrase", () => {
    expect(regles(e("Un agent IA pour votre PME. Vous gagnez du temps ailleurs."), "avertissements")).toContain(18);
  });
  it("« chamboulement » : avertissement", () => {
    const r = controlerEpingleAvantDepart(e("Ce chamboulement change tout pour les équipes."));
    expect(r.avertissements.some((c) => c.regle === 18 && /chamboulement/.test(c.message))).toBe(true);
    expect(r.ok).toBe(true);
  });
  it("« agent » ou « intégration » dans un nom de métier courant : rien ; un autre « agent » dans la phrase : avertissement", () => {
    for (const m of METIERS_COURANTS) expect(regles(e(`Un ${m} de votre région vous reçoit en détail.`), "avertissements"), m).not.toContain(18);
    expect(regles(e("Les agents immobiliers de votre région vous reçoivent."), "avertissements")).not.toContain(18);
    expect(regles(e("Un agent immobilier et un agent IA pour votre PME."), "avertissements")).toContain(18);
    expect(regles(e("L'intégration de vos outils, c'est pour bientôt."), "avertissements")).toContain(18);
  });
  it("« agents généraux » (pluriel de général) : nom de métier, rien", () => {
    expect(regles(e("Les agents généraux de votre région vous reçoivent."), "avertissements")).not.toContain(18);
    expect(regles(e("Un agent général et un agent IA pour votre PME."), "avertissements")).toContain(18);
  });
  it("aucun mot de jargon : rien", () => {
    expect(regles(e("Trois exemples concrets pour répondre plus vite à vos clients."), "avertissements")).not.toContain(18);
  });
});

describe("règle 19 — formule générique", () => {
  const cas = [
    "Vous cherchez une formation à l'IA à Lyon pour vos salariés ? Voici comment faire.",
    "Choisir une formation IA à Nantes : les critères qui comptent.",
    "Former vos équipes à l'IA à Bordeaux sans perdre de temps.",
    "Formation IA à Lille : ce que vous allez apprendre en deux jours.",
  ];
  it.each(cas)("avertissement : %s", (d) => {
    const r = controlerEpingleAvantDepart(entree(d));
    expect(r.avertissements.some((c) => c.regle === 19)).toBe(true);
    expect(r.ok).toBe(true);
  });
  it("une accroche propre n'est pas signalée ; la formule au milieu du texte non plus", () => {
    expect(regles(entree("Trois erreurs qui coûtent cher quand on forme ses équipes sans méthode."), "avertissements")).not.toContain(19);
    expect(regles(entree("Notre avis : choisir une formation IA à Lyon demande de la méthode."), "avertissements")).not.toContain(19);
  });
  it("la liste de gabarits est exportée", () => { expect(GABARITS_GENERIQUES.length).toBeGreaterThanOrEqual(4); });
});

describe("mode dégradé, interrupteur et autres réseaux", () => {
  it("sans description : aucun constat d'unicité", () => {
    const r = controlerEpingleAvantDepart(entree(undefined, { autres: [autre(DESC)] }));
    expect(r.avertissements.map((c) => c.regle).filter((x) => x >= 15)).toEqual([]);
    expect(r.ok).toBe(true);
  });
  it("hors Pinterest : règles d'unicité non appliquées", () => {
    const r = controlerEpingleAvantDepart(entree("Choisir une formation IA à Lyon chamboulement.", { reseau: "linkedin" }));
    expect(r.avertissements.map((c) => c.regle).filter((x) => x >= 15)).toEqual([]);
  });
  it("chaque constat d'unicité porte un identifiant et un message sans mot interdit", () => {
    const r = controlerEpingleAvantDepart(entree(`${DESC}`, { autres: [autre(DESC)], page: page(DESC) }));
    const unicite = [...r.bloquants, ...r.avertissements].filter((c) => c.regle >= 15);
    expect(unicite.length).toBeGreaterThanOrEqual(2);
    for (const c of unicite) {
      expect(c.code).toMatch(/^unicite-/);
      expect(c.message).not.toMatch(/Williams seul|son équipe|lui-même|générée par IA|\bOU\b/);
    }
  });
});

describe("service : descriptions des autres épingles", () => {
  it("le service transmet la description et la règle 15 bloque à la validation", async () => {
    const r = await controlerEpingleEdge(
      { reseau: "pinterest", epingle: { id: "vis_a", titre: TITRE, texteAlternatif: ALT, lien: LIEN, dateEnvoi: "2026-11-12T08:00:00Z", description: DESC }, autres: [autre(DESC)] },
      { lirePage: async () => page("Texte neutre."), lireSitemaps: async () => ({ pages: [LIEN], pagesAvecImage: [LIEN] }), lireReglage: async () => undefined, maintenant: () => MAINTENANT },
    );
    expect(r.bloquants.map((c) => c.regle)).toContain(15);
  });
  it("interrupteur éteint côté service : avertissement", async () => {
    const r = await controlerEpingleEdge(
      { reseau: "pinterest", epingle: { id: "vis_a", titre: TITRE, texteAlternatif: ALT, lien: LIEN, dateEnvoi: "2026-11-12T08:00:00Z", description: DESC }, autres: [autre(DESC)] },
      { lirePage: async () => page("Texte neutre."), lireSitemaps: async () => undefined, lireReglage: async (c) => (c === "publication.controle_epingle_actif" ? false : undefined), maintenant: () => MAINTENANT },
    );
    expect(r.ok).toBe(true);
    expect(r.avertissements.map((c) => c.regle)).toContain(15);
  });
});
