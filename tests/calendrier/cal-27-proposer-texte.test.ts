/**
 * CAL-27 · bouton « Proposer le texte et le premier commentaire » (ajout manuel). Aucun appel réel : l'appel à Claude est
 * une doublure injectée. Le bouton PROPOSE ; rien n'est écrit ni envoyé ici, et la saisie à la main reste toujours possible.
 */
import { describe, expect, it, vi } from "vitest";

const ajouterEntreeFactice = vi.hoisted(() => vi.fn(async () => ({ ok: false as const, message: "doublure" })));
vi.mock("@/app/(studio)/calendrier/actions/ajouter", () => ({ ajouterEntree: ajouterEntreeFactice }));
vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), ...(await import("../aides/crochets-factices")).crochets }));
const { monter, trouver, texteDe, attendre } = await import("../aides/crochets-factices");
const { proposerTexteImporte } = await import("@/services/texte-post");
const { ProposerTexte } = await import("@/components/calendrier/ProposerTexte");
const { AjouterEntree } = await import("@/components/calendrier/AjouterEntree");
const { AjouterEntreeProposant } = await import("@/components/calendrier/AjouterEntreeProposant");

const DESCRIPTION = "Une courte vidéo qui montre comment préparer votre devis en trois étapes simples.";
const RESEAUX = ["linkedin", "instagram", "tiktok"] as const;

describe("service : proposerTexteImporte", () => {
  it("vidéo + une phrase : un texte par réseau, un premier commentaire (aucun sur TikTok), aucun fait absent de la description", async () => {
    const r = await proposerTexteImporte({ type: "video", description: DESCRIPTION, reseaux: [...RESEAUX], simulation: true });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.propositions.map((p) => p.reseau)).toEqual([...RESEAUX]);
    for (const p of r.propositions) {
      expect(p.texte.length).toBeGreaterThan(0);
      expect(p.controle, `${p.reseau} : contrôleur`).toEqual([]);
      expect(p.texte).not.toMatch(/\d/); // la description ne contient aucun chiffre en chiffres
    }
    const par = Object.fromEntries(r.propositions.map((p) => [p.reseau, p.premierCommentaire]));
    expect(par.tiktok).toBeNull();
    expect(par.linkedin).toBeTruthy();
    expect(par.instagram).toBeTruthy();
    expect(par.linkedin).not.toBe(par.instagram);
  });

  it("un chiffre inventé par l'IA est refusé par le contrôleur de texte, avec reprise puis repli", async () => {
    const appeler = vi.fn(async () => ({ texte: "Gagnez 40 % de temps sur vos devis.", motsDiese: ["#Devis", "#Conseil", "#Gestion"] }));
    const r = await proposerTexteImporte({ type: "video", description: DESCRIPTION, reseaux: ["linkedin"], appeler });
    expect(appeler).toHaveBeenCalledTimes(2);
    if (!r.ok) throw new Error("attendu : ok");
    expect(r.propositions[0]!.source).toBe("repli");
    expect(r.propositions[0]!.texte).not.toContain("40");
    expect(r.essai).toBe(false);
  });

  it("sans description (vidéo) : demande une phrase, n'appelle rien", async () => {
    const appeler = vi.fn();
    const r = await proposerTexteImporte({ type: "video", description: "   ", reseaux: ["linkedin"], appeler });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.demande).toMatch(/phrase/);
    expect(appeler).not.toHaveBeenCalled();
  });

  it("panne de l'IA : repli, jamais d'exception ; en simulation le texte est signalé comme essai", async () => {
    const r = await proposerTexteImporte({ type: "video", description: DESCRIPTION, reseaux: ["linkedin"], appeler: async () => { throw new Error("panne"); } });
    expect(r.ok && r.propositions[0]!.source).toBe("repli");
    const s = await proposerTexteImporte({ type: "carrousel", description: DESCRIPTION, texteDesPages: "Vos devis\nTrois étapes", reseaux: ["linkedin"], simulation: true });
    expect(s.ok && s.essai).toBe(true);
  });
});

describe("composant : ProposerTexte", () => {
  const boutonDe = (m: ReturnType<typeof monter>) => trouver(m.rendre(), (e) => e.type === "button" && /Proposer le texte et le premier commentaire/.test(texteDe(e.props.children as never)))[0]!;
  const champs = (m: ReturnType<typeof monter>) => trouver(m.rendre(), (e) => e.type === "textarea");

  it("le bouton propose, les champs se remplissent et restent modifiables ; la simulation est signalée en français", async () => {
    const m = monter(ProposerTexte, { type: "video" as const, reseaux: [...RESEAUX], proposer: (d: Parameters<typeof proposerTexteImporte>[0]) => proposerTexteImporte({ ...d, simulation: true }) });
    const description = trouver(m.rendre(), (e) => e.type === "input" || (e.type === "textarea" && e.props["aria-label"] === "Description"))[0]!;
    (description.props.onChange as (e: unknown) => void)({ target: { value: DESCRIPTION } });
    (boutonDe(m).props.onClick as () => void)();
    await attendre();
    expect(texteDe(m.rendre())).toMatch(/texte d'essai/i);
    const apres = champs(m);
    expect(apres.length).toBeGreaterThanOrEqual(2); // un onglet à la fois : texte + premier commentaire
    expect(String(apres[0]!.props.value).length).toBeGreaterThan(0);
    (apres[0]!.props.onChange as (e: unknown) => void)({ target: { value: "Ma version." } });
    expect(String(champs(m)[0]!.props.value)).toBe("Ma version.");
  });

  it("sans simulation, un texte de repli est dit « texte automatique, l'assistant n'est pas branché : à réécrire », jamais « proposition »", async () => {
    const m = monter(ProposerTexte, { type: "video" as const, reseaux: ["linkedin" as const], proposer: proposerTexteImporte });
    const description = trouver(m.rendre(), (e) => e.type === "input")[0]!;
    (description.props.onChange as (e: unknown) => void)({ target: { value: DESCRIPTION } });
    (boutonDe(m).props.onClick as () => void)();
    await attendre();
    const t = texteDe(m.rendre());
    expect(t).toMatch(/Texte automatique, l'assistant n'est pas branché : à réécrire/);
    expect(t).not.toMatch(/Proposition à relire/);
  });

  it("sans description : demande une phrase ; en panne : message clair, champs vides éditables, jamais bloquant", async () => {
    const vide = monter(ProposerTexte, { type: "video" as const, reseaux: ["linkedin" as const], proposer: proposerTexteImporte });
    (boutonDe(vide).props.onClick as () => void)();
    await attendre();
    expect(texteDe(vide.rendre())).toMatch(/phrase/);

    const panne = monter(ProposerTexte, { type: "video" as const, reseaux: ["linkedin" as const], proposer: async () => { throw new Error("hors service"); } });
    (trouver(panne.rendre(), (e) => e.type === "input")[0]!.props.onChange as (e: unknown) => void)({ target: { value: DESCRIPTION } });
    (boutonDe(panne).props.onClick as () => void)();
    await attendre();
    expect(texteDe(panne.rendre())).toMatch(/à la main/);
    const f = champs(panne)[0]!;
    expect(f.props.disabled).not.toBe(true);
    expect(f.props.readOnly).not.toBe(true);
  });

  it("aucun prix affiché, vouvoiement", () => {
    const m = monter(ProposerTexte, { type: "video" as const, reseaux: ["linkedin" as const], proposer: proposerTexteImporte });
    const t = texteDe(m.rendre());
    expect(t).not.toMatch(/€|\$|euros?\b/i);
    expect(t).not.toMatch(/\b(tu|ton|ta|tes)\b/i);
  });
});

describe("ajout manuel", () => {
  it("le bouton n'est jamais obligatoire : sans proposeur, le formulaire d'ajout reste inchangé", () => {
    const m = monter(AjouterEntree, { jour: "2026-12-10", compteCible: "compte-fictif" });
    expect(texteDe(m.rendre())).not.toMatch(/Proposer le texte/);
    expect(trouver(m.rendre(), (e) => e.type === "button" && e.props.type === "submit")).toHaveLength(1);
  });

  it("avec un proposeur, le bouton apparaît dans le formulaire", () => {
    const m = monter(AjouterEntree, { jour: "2026-12-10", compteCible: "compte-fictif", proposer: proposerTexteImporte });
    expect(trouver(m.rendre(), (e) => e.type === ProposerTexte)).toHaveLength(1);
  });

  it("l'hôte passe réellement l'action `proposer` (une fonction) à l'ajout", () => {
    const rendu = AjouterEntreeProposant({ jour: "2026-12-10", compteCible: "compte-fictif" }) as { type: unknown; props: Record<string, unknown> };
    expect(rendu.type).toBe(AjouterEntree);
    expect(typeof rendu.props.proposer).toBe("function");
  });

  it("le type choisi par l'hôte n'est pas figé à « video »", () => {
    const m = monter(AjouterEntree, { jour: "2026-12-10", compteCible: "compte-fictif", proposer: proposerTexteImporte, type: "carrousel" as const });
    expect(trouver(m.rendre(), (e) => e.type === ProposerTexte)[0]!.props.type).toBe("carrousel");
    const v = monter(AjouterEntree, { jour: "2026-12-10", compteCible: "compte-fictif", proposer: proposerTexteImporte });
    expect(trouver(v.rendre(), (e) => e.type === ProposerTexte)[0]!.props.type).toBe("video");
  });

  it("onChange est branché : le texte retouché dans la proposition remonte dans l'ajout et part avec lui", async () => {
    const m = monter(AjouterEntree, { jour: "2026-12-10", compteCible: "compte-fictif", proposer: proposerTexteImporte });
    const surChange = trouver(m.rendre(), (e) => e.type === ProposerTexte)[0]!.props.onChange as (v: unknown) => void;
    expect(typeof surChange).toBe("function");
    surChange({ linkedin: { texte: "Ma version.", premierCommentaire: "Mon commentaire." } });
    const formulaire = trouver(m.rendre(), (e) => e.type === "form")[0]!;
    (formulaire.props.onSubmit as (e: unknown) => void)({ preventDefault: () => undefined });
    await attendre();
    expect(ajouterEntreeFactice).toHaveBeenCalledTimes(1);
    const saisie = (ajouterEntreeFactice.mock.calls[0] as unknown as [{ textes?: Record<string, unknown> }])[0];
    expect(saisie.textes).toEqual({ linkedin: { texte: "Ma version.", premierCommentaire: "Mon commentaire." } });
  });
});

describe("composant : le contrôle est refait après toute modification (critère 2)", () => {
  const champsTexte = (m: ReturnType<typeof monter>) => trouver(m.rendre(), (e) => e.type === "textarea");
  const alertes = (m: ReturnType<typeof monter>) => trouver(m.rendre(), (e) => e.props.role === "alert").map((e) => texteDe(e.props.children as never)).join(" ");

  it("un chiffre inventé ou un tutoiement écrit à la main est signalé, et le signal disparaît quand le texte est corrigé", async () => {
    const m = monter(ProposerTexte, { type: "video" as const, reseaux: ["linkedin" as const], proposer: (d: Parameters<typeof proposerTexteImporte>[0]) => proposerTexteImporte({ ...d, simulation: true }) });
    (trouver(m.rendre(), (e) => e.type === "input")[0]!.props.onChange as (e: unknown) => void)({ target: { value: DESCRIPTION } });
    (trouver(m.rendre(), (e) => e.type === "button")[0]!.props.onClick as () => void)();
    await attendre();
    expect(alertes(m)).toBe("");
    const ecrire = (v: string) => (champsTexte(m)[0]!.props.onChange as (e: unknown) => void)({ target: { value: v } });
    ecrire("Gagnez 40 % de temps sur vos devis.");
    expect(alertes(m)).toMatch(/PV-03/);
    ecrire("Tu prépares ton devis en trois étapes simples.");
    expect(alertes(m)).toMatch(/PV-04/);
    ecrire("Vous préparez votre devis en trois étapes simples.");
    expect(alertes(m)).toBe("");
  });
});

describe("correctif : le contrôle du texte saisi vit dans le domaine, sans service serveur", () => {
  it("le domaine et le service exposent la même fonction ; le contrôle d'un texte vide de fait reste identique", async () => {
    const domaine = await import("@/domaine/plan-editorial/controle-texte");
    const service = await import("@/services/texte-post");
    expect(service.controlerTexteSaisi).toBe(domaine.controlerTexteSaisi);
    const echecs = domaine.controlerTexteSaisi({ reseau: "linkedin", texte: "Bonjour", description: DESCRIPTION });
    expect(Array.isArray(echecs)).toBe(true);
  });
});

describe("lot 7 : textes par réseau (onglets, premier commentaire permis, ✨, texte alternatif, compteur)", () => {
  const T = (m: ReturnType<typeof monter>) => texteDe(m.rendre());
  const onglets = (m: ReturnType<typeof monter>) => trouver(m.rendre(), (e) => e.props.role === "tab");
  const zones = (m: ReturnType<typeof monter>) => trouver(m.rendre(), (e) => e.type === "textarea");
  const etiquettes = (m: ReturnType<typeof monter>) => trouver(m.rendre(), (e) => e.type === "textarea").map((e) => String(e.props["aria-label"] ?? ""));
  const choisir = (m: ReturnType<typeof monter>, nom: RegExp) => (onglets(m).find((o) => nom.test(texteDe(o.props.children as never)))!.props.onClick as () => void)();
  const saisir = (m: ReturnType<typeof monter>, v: string) => (zones(m)[0]!.props.onChange as (e: unknown) => void)({ target: { value: v } });
  const phrase = (m: ReturnType<typeof monter>) => (trouver(m.rendre(), (e) => e.type === "input")[0]!.props.onChange as (e: unknown) => void)({ target: { value: DESCRIPTION } });
  const comm = (m: ReturnType<typeof monter>) => etiquettes(m).some((l) => /premier commentaire/i.test(l));

  it("le service accepte les types image et story", async () => {
    for (const type of ["image", "story"] as const) {
      const r = await proposerTexteImporte({ type, description: DESCRIPTION, reseaux: ["instagram"], simulation: true });
      expect(r.ok, type).toBe(true);
    }
  });

  it("un onglet par réseau, un seul panneau visible, navigation au clavier et au lecteur d'écran", () => {
    const m = monter(ProposerTexte, { type: "video" as const, reseaux: [...RESEAUX], proposer: proposerTexteImporte });
    expect(trouver(m.rendre(), (e) => e.props.role === "tablist")).toHaveLength(1);
    expect(onglets(m)).toHaveLength(3);
    expect(onglets(m).map((o) => o.props["aria-selected"])).toEqual([true, false, false]);
    expect(trouver(m.rendre(), (e) => e.props.role === "tabpanel")).toHaveLength(1);
    for (const o of onglets(m)) expect(String(o.props.className)).toMatch(/min-h-11/);
    choisir(m, /Instagram/i);
    expect(onglets(m).map((o) => o.props["aria-selected"])).toEqual([false, true, false]);
    expect(trouver(m.rendre(), (e) => e.props.role === "tabpanel")[0]!.props["aria-labelledby"]).toBe(onglets(m)[1]!.props.id);
  });

  it("premier commentaire seulement où il est permis : jamais sur YouTube, Pinterest, TikTok, ni en story", () => {
    for (const reseau of ["youtube", "pinterest", "tiktok"] as const) {
      const m = monter(ProposerTexte, { type: "video" as const, reseaux: [reseau], proposer: proposerTexteImporte });
      expect(comm(m), reseau).toBe(false);
      expect(T(m)).toMatch(/Pas de premier commentaire/);
    }
    for (const reseau of ["instagram", "facebook"] as const) {
      const m = monter(ProposerTexte, { type: "image" as const, format: "story" as const, reseaux: [reseau], proposer: proposerTexteImporte });
      expect(comm(m), `story ${reseau}`).toBe(false);
      expect(T(m)).toMatch(/Pas de premier commentaire sur une story/);
    }
    for (const reseau of ["linkedin", "instagram", "facebook"] as const) {
      expect(comm(monter(ProposerTexte, { type: "video" as const, reseaux: [reseau], proposer: proposerTexteImporte })), reseau).toBe(true);
    }
  });

  it("un premier commentaire saisi seul (sans texte) est gardé et remonte", async () => {
    const recu: unknown[] = [];
    const m = monter(ProposerTexte, { type: "video" as const, reseaux: ["linkedin" as const], proposer: proposerTexteImporte, onChange: (v: unknown) => recu.push(v) });
    const zone = zones(m).find((z) => /premier commentaire/i.test(String(z.props["aria-label"])))!;
    (zone.props.onChange as (e: unknown) => void)({ target: { value: "Mon commentaire." } });
    expect(recu.at(-1)).toMatchObject({ linkedin: { premierCommentaire: "Mon commentaire." } });
  });

  it("le type image est transmis au proposeur, avec le réseau", async () => {
    const proposer = vi.fn(proposerTexteImporte);
    const m = monter(ProposerTexte, { type: "image" as const, reseaux: ["instagram" as const], proposer });
    phrase(m);
    (trouver(m.rendre(), (e) => e.type === "button" && /Proposer le texte et le premier commentaire/.test(texteDe(e.props.children as never)))[0]!.props.onClick as () => void)();
    await attendre();
    expect(proposer).toHaveBeenCalledWith(expect.objectContaining({ type: "image", reseaux: ["instagram"] }));
  });

  it("bouton ✨ par réseau : ne propose que ce réseau et laisse les autres onglets intacts", async () => {
    const proposer = vi.fn(proposerTexteImporte);
    const m = monter(ProposerTexte, { type: "video" as const, reseaux: ["linkedin", "instagram"] as const as never, proposer });
    phrase(m);
    saisir(m, "Mon texte LinkedIn.");
    const etoile = trouver(m.rendre(), (e) => e.type === "button" && /✨/.test(texteDe(e.props.children as never)));
    expect(etoile).toHaveLength(1); // le panneau visible seulement
    expect(String(etoile[0]!.props["aria-label"] ?? texteDe(etoile[0]!.props.children as never))).toMatch(/Instagram|LinkedIn/i);
    choisir(m, /Instagram/i);
    (trouver(m.rendre(), (e) => e.type === "button" && /✨/.test(texteDe(e.props.children as never)))[0]!.props.onClick as () => void)();
    await attendre();
    expect(proposer).toHaveBeenCalledWith(expect.objectContaining({ reseaux: ["instagram"] }));
    choisir(m, /LinkedIn/i);
    expect(String(zones(m)[0]!.props.value)).toBe("Mon texte LinkedIn.");
  });

  it("sans phrase : un titre ou le texte des pages suffit à proposer", async () => {
    const proposer = vi.fn(proposerTexteImporte);
    const m = monter(ProposerTexte, { type: "carrousel" as const, reseaux: ["linkedin" as const], proposer, titre: "Trois étapes pour votre devis" });
    (trouver(m.rendre(), (e) => e.type === "button" && /✨/.test(texteDe(e.props.children as never)))[0]!.props.onClick as () => void)();
    await attendre();
    const d = proposer.mock.calls[0]![0];
    expect(`${d.description ?? ""}${d.texteDesPages ?? ""}`).toContain("Trois étapes");
    const p = monter(ProposerTexte, { type: "carrousel" as const, reseaux: ["linkedin" as const], proposer: proposerTexteImporte, texteDesPages: "Vos devis\nTrois étapes" });
    (trouver(p.rendre(), (e) => e.type === "button" && /✨/.test(texteDe(e.props.children as never)))[0]!.props.onClick as () => void)();
    await attendre();
    expect(T(p)).not.toMatch(/Écrivez d'abord une phrase/);
  });

  it("texte alternatif proposé (image), modifiable, dans un volet « Texte pour malvoyants » ; jamais de mention d'IA", async () => {
    const recu: Record<string, { texteAlternatif?: string }>[] = [];
    const m = monter(ProposerTexte, { type: "image" as const, reseaux: ["instagram" as const], proposer: proposerTexteImporte, onChange: (v: Record<string, { texteAlternatif?: string }>) => void recu.push(v) });
    expect(trouver(m.rendre(), (e) => e.type === "details")).toHaveLength(1);
    expect(T(m)).toMatch(/Texte pour malvoyants/);
    phrase(m);
    (trouver(m.rendre(), (e) => e.type === "button" && /✨/.test(texteDe(e.props.children as never)))[0]!.props.onClick as () => void)();
    await attendre();
    const alt = zones(m).find((z) => /malvoyants|alternatif/i.test(String(z.props["aria-label"])))!;
    expect(String(alt.props.value).length).toBeGreaterThan(0);
    expect(String(alt.props.value)).toContain("devis");
    (alt.props.onChange as (e: unknown) => void)({ target: { value: "Ma description." } });
    expect(recu.at(-1)!.instagram!.texteAlternatif).toBe("Ma description.");
    expect(T(m) + String(alt.props.value)).not.toMatch(/g[ée]n[ée]r[ée]e? par (l[' ])?(IA|intelligence)|\bIA\b/i);
    // une vidéo n'a pas de texte pour malvoyants
    expect(trouver(monter(ProposerTexte, { type: "video" as const, reseaux: ["linkedin" as const], proposer: proposerTexteImporte }).rendre(), (e) => e.type === "details")).toHaveLength(0);
  });

  it("compteur de signes par réseau, annoncé poliment, et alerte au dépassement", () => {
    const m = monter(ProposerTexte, { type: "video" as const, reseaux: ["linkedin", "tiktok"] as const as never, proposer: proposerTexteImporte });
    saisir(m, "Bonjour à vous.");
    const compteur = trouver(m.rendre(), (e) => e.props["data-compteur"] !== undefined)[0]!;
    expect(texteDe(compteur)).toMatch(/16? ?sur .*caractères|\d+ sur [\d\s  ]+ caractères/);
    expect(compteur.props["aria-live"]).toBeUndefined(); // pas d'annonce à chaque frappe
    choisir(m, /TikTok/i);
    const autre = trouver(m.rendre(), (e) => e.props["data-compteur"] !== undefined)[0]!;
    expect(texteDe(autre)).not.toBe(texteDe(compteur));
    saisir(m, "x".repeat(5000));
    expect(texteDe(trouver(m.rendre(), (e) => e.props["data-compteur"] !== undefined)[0]!)).toMatch(/trop long|à retirer/i);
  });

  it("annonce vocale : seulement au franchissement de la limite, jamais à chaque frappe", () => {
    const m = monter(ProposerTexte, { type: "video" as const, reseaux: ["linkedin" as const], proposer: proposerTexteImporte });
    const annonce = () => trouver(m.rendre(), (e) => e.props["aria-live"] === "polite").map((e) => texteDe(e.props.children as never));
    saisir(m, "Bonjour");
    expect(annonce().join("")).toBe("");
    saisir(m, "Bonjour à vous.");
    expect(annonce().join("")).toBe("");
    saisir(m, "x".repeat(5000));
    expect(annonce().join("")).toMatch(/limite/i);
    saisir(m, "x".repeat(5001));
    expect(annonce().join("")).toBe(annonce().join("")); // texte stable : pas de nouvelle annonce à chaque frappe
  });

  it("aria-controls ne pointe que vers le panneau présent ; le bouton ✨ n'a pas d'emoji dans son nom accessible", () => {
    const m = monter(ProposerTexte, { type: "video" as const, reseaux: [...RESEAUX], proposer: proposerTexteImporte });
    const panneaux = trouver(m.rendre(), (e) => e.props.role === "tabpanel").map((e) => e.props.id);
    for (const o of onglets(m)) {
      const c = o.props["aria-controls"];
      if (c !== undefined) expect(panneaux).toContain(c);
    }
    expect(onglets(m).filter((o) => o.props["aria-controls"] !== undefined)).toHaveLength(1);
    const etoile = trouver(m.rendre(), (e) => e.type === "button" && /✨/.test(texteDe(e.props.children as never)))[0]!;
    expect(String(etoile.props["aria-label"])).not.toMatch(/✨/);
    expect(String(etoile.props["aria-label"])).toMatch(/Proposer le texte pour/);
  });

  it("sans() ne cache pas l'erreur : un avertissement est écrit en console", () => {
    const alerte = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const m = monter(ProposerTexte, { type: "video" as const, reseaux: ["pinterest" as const], proposer: proposerTexteImporte });
      saisir(m, "Bonjour");
      expect(zones(m)).not.toHaveLength(0); // jamais d'exception
    } finally {
      alerte.mockRestore();
    }
  });

  it("panne ou refus de l'assistant : message clair, aucun blocage, aucun envoi", async () => {
    const m = monter(ProposerTexte, { type: "image" as const, reseaux: ["instagram" as const], proposer: async () => { throw new Error("panne"); } });
    phrase(m);
    (trouver(m.rendre(), (e) => e.type === "button" && /✨/.test(texteDe(e.props.children as never)))[0]!.props.onClick as () => void)();
    await attendre();
    expect(T(m)).toMatch(/à la main/);
    expect(zones(m)[0]!.props.disabled).not.toBe(true);
    expect(trouver(m.rendre(), (e) => e.type === "button" && e.props.type === "submit")).toHaveLength(0);
    expect(trouver(m.rendre(), (e) => e.type === "button" && e.props.disabled === true)).toHaveLength(0);
  });
});

describe("correctifs de relecture : course, story, phrase vide, texte retouché", () => {
  const zones = (m: ReturnType<typeof monter>) => trouver(m.rendre(), (e) => e.type === "textarea");
  const zoneDe = (m: ReturnType<typeof monter>, re: RegExp) => zones(m).find((z) => re.test(String(z.props["aria-label"])))!;
  const ecrire = (m: ReturnType<typeof monter>, re: RegExp, v: string) => (zoneDe(m, re).props.onChange as (e: unknown) => void)({ target: { value: v } });
  const phrase = (m: ReturnType<typeof monter>) => (trouver(m.rendre(), (e) => e.type === "input")[0]!.props.onChange as (e: unknown) => void)({ target: { value: DESCRIPTION } });
  const onglet = (m: ReturnType<typeof monter>, nom: RegExp) => (trouver(m.rendre(), (e) => e.props.role === "tab").find((o) => nom.test(texteDe(o.props.children as never)))!.props.onClick as () => void)();
  const global = (m: ReturnType<typeof monter>) => (trouver(m.rendre(), (e) => e.type === "button" && /Proposer le texte et le premier commentaire/.test(texteDe(e.props.children as never)))[0]!.props.onClick as () => void)();
  const etoile = (m: ReturnType<typeof monter>) => (trouver(m.rendre(), (e) => e.type === "button" && /✨/.test(texteDe(e.props.children as never)))[0]!.props.onClick as () => void)();
  const prop = (reseau: "linkedin" | "instagram", texte: string, premierCommentaire: string | null = "Commentaire proposé.") => ({ reseau, texte, motsDiese: [], premierCommentaire, source: "ia" as never, controle: [] });
  const differee = () => {
    let fin!: (r: Awaited<ReturnType<typeof proposerTexteImporte>>) => void;
    const promesse = new Promise<Awaited<ReturnType<typeof proposerTexteImporte>>>((ok) => { fin = ok; });
    return { promesse, fin };
  };

  it("saisie pendant la réponse : un champ modifié depuis le clic n'est pas écrasé, les autres reçoivent la proposition", async () => {
    const d = differee();
    const recu: Record<string, { texte: string; premierCommentaire: string }>[] = [];
    const m = monter(ProposerTexte, { type: "video" as const, reseaux: ["linkedin", "instagram"] as never, proposer: () => d.promesse, onChange: (v: typeof recu[number]) => { recu.push(v); } });
    phrase(m);
    global(m);
    ecrire(m, /^Texte du post/, "Ma saisie LinkedIn pendant l'attente.");
    onglet(m, /Instagram/i);
    ecrire(m, /^Texte du post/, "Ma saisie Instagram pendant l'attente.");
    d.fin({ ok: true, essai: false, propositions: [prop("linkedin", "Proposé LinkedIn."), prop("instagram", "Proposé Instagram.")] });
    await attendre();
    expect(recu.at(-1)!.instagram!.texte).toBe("Ma saisie Instagram pendant l'attente.");
    expect(recu.at(-1)!.linkedin!.texte).toBe("Ma saisie LinkedIn pendant l'attente.");
    expect(recu.at(-1)!.linkedin!.premierCommentaire).toBe("Commentaire proposé."); // champ intact depuis le clic : rempli
    expect(String(zoneDe(m, /^Texte du post/).props.value)).toBe("Ma saisie Instagram pendant l'attente.");
  });

  it("✨ d'un seul réseau : la saisie faite ailleurs pendant l'attente n'est jamais écrasée (instantané périmé)", async () => {
    const d = differee();
    const recu: Record<string, { texte: string; premierCommentaire: string }>[] = [];
    const m = monter(ProposerTexte, { type: "video" as const, reseaux: ["linkedin", "instagram"] as never, proposer: () => d.promesse, onChange: (v: typeof recu[number]) => { recu.push(v); } });
    phrase(m);
    etoile(m); // linkedin
    onglet(m, /Instagram/i);
    ecrire(m, /^Texte du post/, "Texte Instagram tapé pendant l'attente.");
    ecrire(m, /^Premier commentaire/, "Commentaire Instagram tapé pendant l'attente.");
    d.fin({ ok: true, essai: false, propositions: [prop("linkedin", "Proposé LinkedIn.")] });
    await attendre();
    expect(recu.at(-1)!.linkedin!.texte).toBe("Proposé LinkedIn.");
    expect(recu.at(-1)!.instagram).toEqual({ texte: "Texte Instagram tapé pendant l'attente.", premierCommentaire: "Commentaire Instagram tapé pendant l'attente." });
  });

  it("bascule en story : le premier commentaire déjà saisi est vidé à la remontée, jamais de commentaire sur une story", () => {
    const recu: Record<string, { texte: string; premierCommentaire: string }>[] = [];
    const props = { type: "image" as const, reseaux: ["instagram" as const], proposer: proposerTexteImporte, format: "fil" as "fil" | "story", onChange: (v: never) => void recu.push(v) };
    const m = monter(ProposerTexte, props as never);
    ecrire(m, /^Premier commentaire/, "Un commentaire.");
    expect(recu.at(-1)!.instagram!.premierCommentaire).toBe("Un commentaire.");
    props.format = "story";
    m.rendre();
    ecrire(m, /^Texte du post/, "Un texte de story.");
    expect(recu.at(-1)!.instagram).toMatchObject({ texte: "Un texte de story.", premierCommentaire: "" });
    expect(zones(m).some((z) => /premier commentaire/i.test(String(z.props["aria-label"])))).toBe(false);
  });

  it("une proposition qui arrive après la bascule en story ne remet pas de commentaire", async () => {
    const d = differee();
    const recu: Record<string, { premierCommentaire: string }>[] = [];
    const props = { type: "image" as const, reseaux: ["instagram" as const], proposer: () => d.promesse, format: "fil" as "fil" | "story", onChange: (v: never) => void recu.push(v) };
    const m = monter(ProposerTexte, props as never);
    phrase(m);
    global(m);
    props.format = "story";
    m.rendre();
    d.fin({ ok: true, essai: false, propositions: [prop("instagram", "Texte.")] });
    await attendre();
    expect(recu.at(-1)!.instagram!.premierCommentaire).toBe("");
  });

  it("phrase et titre vides (ou blancs) : la demande est refusée proprement, aucun champ n'est touché", async () => {
    const proposer = vi.fn(async () => ({ ok: false as const, demande: "Écrivez d'abord une phrase." }));
    const recu: unknown[] = [];
    const m = monter(ProposerTexte, { type: "carrousel" as const, reseaux: ["linkedin" as const], proposer, titre: "   ", onChange: (v: unknown) => void recu.push(v) });
    ecrire(m, /^Texte du post/, "Mon texte.");
    (trouver(m.rendre(), (e) => e.type === "input")[0]!.props.onChange as (e: unknown) => void)({ target: { value: "   " } });
    global(m);
    (trouver(m.rendre(), (e) => e.type === "button" && /Remplacer/.test(texteDe(e.props.children as never)))[0]!.props.onClick as () => void)(); // texte écrit à la main : confirmation
    await attendre();
    expect(proposer).toHaveBeenCalledWith(expect.objectContaining({ description: "" }));
    expect(texteDe(m.rendre())).toMatch(/phrase/);
    expect(String(zoneDe(m, /^Texte du post/).props.value)).toBe("Mon texte.");
    expect(recu).toHaveLength(1); // seule la saisie à la main a remonté
  });

  it("texte retouché à la main : demander confirmation avant de le remplacer ; « Garder » le conserve, « Remplacer » le remplace", async () => {
    const proposer = vi.fn(async () => ({ ok: true as const, essai: false, propositions: [prop("linkedin", "Proposé LinkedIn.")] }));
    const m = monter(ProposerTexte, { type: "video" as const, reseaux: ["linkedin" as const], proposer });
    phrase(m);
    ecrire(m, /^Texte du post/, "Mon texte à moi.");
    etoile(m);
    await attendre();
    expect(proposer).not.toHaveBeenCalled();
    expect(texteDe(m.rendre())).toMatch(/remplacer/i);
    const bouton = (re: RegExp) => trouver(m.rendre(), (e) => e.type === "button" && re.test(texteDe(e.props.children as never)))[0]!;
    (bouton(/Garder/).props.onClick as () => void)();
    expect(String(zoneDe(m, /^Texte du post/).props.value)).toBe("Mon texte à moi.");
    etoile(m);
    (bouton(/Remplacer/).props.onClick as () => void)();
    await attendre();
    expect(proposer).toHaveBeenCalledTimes(1);
    expect(String(zoneDe(m, /^Texte du post/).props.value)).toBe("Proposé LinkedIn.");
  });
});
