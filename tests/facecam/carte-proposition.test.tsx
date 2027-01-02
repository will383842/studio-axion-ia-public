/** Fiche D-25 (étape 3) : la carte « Voici ce que j'ai compris ». Sans DOM : rendue en texte, ou son arbre est lu. */
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CarteProposition, type ProprietesCarteProposition } from "@/components/facecam/CarteProposition";
import type { Proposition } from "@/domaine/proposition-monteur";
import { trouver } from "../aides/crochets-factices";
import { controlerEcran, ECRANS_SUIVIS } from "./garde-contrat-ecran";

const proposition = (plus: Partial<Proposition> = {}): Proposition => ({
  id: "p1",
  versionDepart: "v1",
  message: "m",
  etat: "prete",
  lignes: [
    { id: "l1", sorte: "fait", texte: "Images plus chaudes", source: { consigneId: "c1" } },
    { id: "l2", sorte: "fait", texte: "Musique plus forte", source: { consigneId: "c2" } },
    { id: "l3", sorte: "impossible", texte: "Je ne rajeunis pas un visage.", source: null },
  ],
  ...plus,
});
const rien = () => {};
const props = (plus: Partial<ProprietesCarteProposition> = {}): ProprietesCarteProposition => ({ proposition: proposition(), onLancer: rien, onRetirer: rien, onOublier: rien, ...plus });
const html = (plus: Partial<ProprietesCarteProposition> = {}) => renderToStaticMarkup(<CarteProposition {...props(plus)} />);
const boutons = (n: ReactNode) => trouver(n, (e) => e.type === "button") as { props: { onClick?: () => void; disabled?: boolean; children?: unknown; "aria-label"?: string } }[];
const texte = (b: ReturnType<typeof boutons>[number]) => b.props["aria-label"] ?? String(b.props.children);

describe("CarteProposition", () => {
  it("les listes vides sont absentes ; la durée seulement si elle est connue", () => {
    const h = html();
    expect(h).toContain("Je fais");
    expect(h).toContain("Je ne peux pas");
    expect(h).not.toContain("Précisez");
    expect(h).not.toMatch(/prête|minute/i);
    expect(html({ pretVers: "Prête vers 18 h 40" })).toContain("Prête vers 18 h 40");
  });
  it("« Retirer », « Lancer » et « Oublier » appellent leurs gestes", () => {
    const onLancer = vi.fn();
    const onRetirer = vi.fn();
    const onOublier = vi.fn();
    const b = boutons(CarteProposition(props({ onLancer, onRetirer, onOublier })));
    b.find((x) => texte(x) === "Retirer : Musique plus forte")!.props.onClick!();
    b.find((x) => texte(x) === "Lancer")!.props.onClick!();
    b.find((x) => texte(x) === "Oublier")!.props.onClick!();
    expect(onRetirer).toHaveBeenCalledWith("l2");
    expect(onLancer).toHaveBeenCalledTimes(1);
    expect(onOublier).toHaveBeenCalledTimes(1);
  });
  it("une ligne retirée disparaît ; plus rien à faire : pas de « Lancer »", () => {
    const p = proposition();
    p.lignes = p.lignes.map((l) => (l.sorte === "fait" ? { ...l, retiree: true } : l));
    const h = html({ proposition: p });
    expect(h).not.toContain("Images plus chaudes");
    expect(h).not.toContain("Je fais");
    expect(h).not.toContain(">Lancer<");
    expect(h).toContain("Oublier");
  });
  it("pendant le lancement : un seul clic possible", () => {
    const b = boutons(CarteProposition(props({ enCours: true })));
    expect(b.length).toBeGreaterThan(0);
    expect(b.every((x) => x.props.disabled)).toBe(true);
    expect(html({ enCours: true })).toContain("Je lance…");
  });
  it.each([
    ["lancee", "Nouvelle version en route"],
    ["remplacee", "Remplacée par une proposition plus récente."],
    ["perimee", "La vidéo a changé"],
  ] as const)("état %s : dit, sans aucun geste", (etat, dit) => {
    const h = html({ proposition: proposition({ etat }) });
    expect(h).toContain(dit);
    expect(h).not.toContain("<button");
  });
  it("un échec garde la proposition, dit pourquoi et offre « Réessayer »", () => {
    const h = html({ echec: "Aucune place pour le moment." });
    expect(h).toContain("Aucune place pour le moment.");
    expect(h).toContain(">Réessayer<");
    expect(h).not.toContain(">Lancer<");
  });
  it("en lecture seule (réglage éteint) : les listes restent, sans « Lancer » ni « Retirer »", () => {
    const h = html({ lectureSeule: true });
    expect(h).toContain("Images plus chaudes");
    expect(h).not.toContain("<button");
  });
  it("respecte le contrat d'écran et n'importe aucune action", () => {
    const chemin = "src/components/facecam/CarteProposition.tsx";
    const source = readFileSync(chemin, "utf8");
    expect(ECRANS_SUIVIS).toContain(chemin);
    expect(controlerEcran(source, chemin)).toEqual([]);
    expect(source).not.toMatch(/actions-facecam|@\/services\//);
  });
});
