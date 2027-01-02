/** X-22d : la barre « Lancer » (règle et boutons). Posée nulle part pour l'instant : aucune action, aucun appel. */
import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BarreLancer, corpsDeLaBarre } from "@/components/facecam/parcours/BarreLancer";
import { gestesDeLaBarre, type EtatBarre } from "@/domaine/barre-lancer";
import { controlerEcran } from "./garde-contrat-ecran";

const etat = (e: Partial<EtatBarre> = {}): EtatBarre => ({ changements: 2, enFabrication: false, premiereVideo: false, apercu: { possible: true }, enApercu: "aucun", perime: false, ...e });
/** [geste, libellé, principal, actif] */
const vus = (e: Partial<EtatBarre>) => gestesDeLaBarre(etat(e)).map((g) => [g.geste, g.libelle, g.principal, g.actif]);

describe("X-22d · la règle de la barre, ligne par ligne", () => {
  it("rien de changé : « Faire la vidéo », grisé", () => {
    for (const apercu of [null, { possible: true } as const]) expect(vus({ changements: 0, apercu })).toEqual([["video", "Faire la vidéo", true, false]]);
  });
  it("des choix, aperçu éteint ou première vidéo : un seul bouton", () => {
    expect(vus({ apercu: null })).toEqual([["video", "Faire la vidéo", true, true]]);
    expect(vus({ premiereVideo: true })).toEqual([["video", "Faire la vidéo", true, true]]);
    expect(vus({ premiereVideo: true, enApercu: "pret" })).toEqual([["video", "Faire la vidéo", true, true]]);
  });
  it("des choix, aperçu possible", () => {
    expect(vus({})).toEqual([["video", "Faire la vidéo", true, true], ["apercu", "Voir un aperçu d'abord", false, true]]);
  });
  it.each(["en-file", "en-cours"] as const)("aperçu %s", (enApercu) => {
    expect(vus({ enApercu })).toEqual([["video", "Faire la vidéo maintenant", true, true], ["annuler-apercu", "Annuler l'aperçu", false, true]]);
  });
  it("aperçu en cours et choix perdus au rechargement : on peut toujours l'annuler", () => {
    expect(vus({ enApercu: "en-cours", changements: 0 })).toEqual([["video", "Faire la vidéo maintenant", true, false], ["annuler-apercu", "Annuler l'aperçu", false, true]]);
  });
  it("aperçu prêt, à jour", () => {
    expect(vus({ enApercu: "pret" })).toEqual([["video", "C'est bon, faire la vidéo", true, true], ["annuler-apercu", "Changer autre chose", false, true]]);
  });
  it("aperçu prêt, choix changés depuis", () => {
    expect(vus({ enApercu: "pret", perime: true })).toEqual([["video", "Faire la vidéo", true, true], ["apercu", "Voir un nouvel aperçu", false, true]]);
  });
  it("aperçu raté", () => {
    expect(vus({ enApercu: "echec" })).toEqual([["video", "Faire la vidéo", true, true], ["reessayer-apercu", "Réessayer l'aperçu", false, true]]);
  });
  it("vraie vidéo en fabrication : tout grisé", () => {
    for (const enApercu of ["aucun", "en-cours", "pret", "echec"] as const) {
      const gestes = gestesDeLaBarre(etat({ enFabrication: true, enApercu }));
      expect(gestes.map((g) => g.actif), enApercu).not.toContain(true);
    }
  });
  it.each(["aucun", "echec"] as const)("aperçu impossible (%s) : bouton grisé avec SA phrase, la vraie reste possible", (enApercu) => {
    const raison = "Cette retouche se voit seulement sur la vidéo finale.";
    const [video, apercu] = gestesDeLaBarre(etat({ apercu: { possible: false, raison }, enApercu }));
    expect(video.actif).toBe(true);
    expect(apercu).toMatchObject({ actif: false, raison });
  });
  it("toujours un seul bouton principal : la vraie vidéo", () => {
    for (const apercu of [null, { possible: true } as const]) {
      for (const enApercu of ["aucun", "en-file", "en-cours", "pret", "echec"] as const) {
        for (const perime of [true, false]) {
          expect(gestesDeLaBarre(etat({ apercu, enApercu, perime })).filter((g) => g.principal).map((g) => g.geste)).toEqual(["video"]);
        }
      }
    }
  });
});

type Props = { children?: ReactNode; onClick?: () => void };
function boutons(noeud: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(noeud)) return noeud.flatMap(boutons);
  if (!isValidElement<Props>(noeud)) return [];
  if (noeud.type === "button") return [noeud];
  if (typeof noeud.type === "function") return boutons((noeud.type as (p: unknown) => ReactNode)(noeud.props));
  return boutons(noeud.props.children);
}

const rendre = (changements: number, e: Partial<EtatBarre> = {}, finPrevue?: string) =>
  renderToStaticMarkup(<BarreLancer changements={changements} etat={etat(e)} onGeste={() => {}} {...(finPrevue ? { finPrevue } : {})} />);

describe("X-22d · BarreLancer", () => {
  it("sans aperçu : « Faire la vidéo », le nombre de changements, et aucun mot « aperçu »", () => {
    for (const enApercu of ["aucun", "en-cours", "pret", "echec"] as const) {
      const html = rendre(2, { apercu: null, enApercu, perime: true });
      expect(html).toContain("Faire la vidéo");
      expect(html).toContain("2 changements à appliquer");
      expect(html.toLowerCase()).not.toContain("aperçu");
      expect(html.match(/<button/g)).toHaveLength(1);
    }
    expect(rendre(1, { apercu: null })).toContain("1 changement à appliquer");
    expect(rendre(0, { apercu: null })).not.toContain("à appliquer");
    expect(rendre(0, { apercu: null })).toContain("disabled=\"\"");
  });

  it("états annoncés, et phrases de l'aperçu", () => {
    expect(rendre(2)).toContain('aria-live="polite"');
    expect(rendre(2, { enApercu: "echec" })).toContain("Votre vidéo n&#x27;est pas touchée.");
    expect(rendre(2, { enApercu: "pret", perime: true })).toContain("Vos choix ont changé depuis cet aperçu.");
    expect(rendre(2, { enApercu: "pret" })).not.toContain("Vos choix ont changé");
    expect(rendre(2, { enFabrication: true }, "14:32")).toContain("prête vers 14:32");
  });

  it("la phrase d'un bouton grisé est affichée et liée à lui", () => {
    const html = rendre(2, { apercu: { possible: false, raison: "Il n'y a rien à voir : rien n'a changé." } });
    const id = /aria-describedby="([^"]+)"/.exec(html)![1];
    expect(html).toContain(`id="${id}"`);
    expect(html).toContain("Il n&#x27;y a rien à voir : rien n&#x27;a changé.");
  });

  it("chaque bouton rend son geste ; 44 px au moins, 56 px pour le principal", () => {
    const onGeste = vi.fn();
    const vue = <BarreLancer changements={2} etat={etat({ enApercu: "pret" })} onGeste={onGeste} />;
    const html = renderToStaticMarkup(vue);
    expect(html.match(/min-h-11/g)).toHaveLength(1);
    expect(html.match(/min-h-14/g)).toHaveLength(1);
    for (const b of boutons(corpsDeLaBarre({ ...vue.props, idRaison: "r" }))) b.props.onClick!();
    expect(onGeste.mock.calls.map((c) => c[0])).toEqual(["video", "annuler-apercu"]);
  });

  it("respecte le contrat d'écran", () => {
    const fichier = "src/components/facecam/parcours/BarreLancer.tsx";
    expect(controlerEcran(readFileSync(fichier, "utf-8"), fichier)).toEqual([]);
  });
});

describe("X-37 · la barre et l'animation témoin", () => {
  const base = { changements: 1, enFabrication: false, premiereVideo: false, apercu: null, enApercu: "aucun" as const, perime: false };
  const libelles = (e: Parameters<typeof gestesDeLaBarre>[0]) => gestesDeLaBarre(e).map((g) => [g.libelle, g.principal]);

  it("sans témoin (réglage éteint), rien ne change", () => {
    expect(gestesDeLaBarre({ ...base, temoin: null })).toEqual(gestesDeLaBarre(base));
  });

  it("proposé en second, jamais pour une première vidéo", () => {
    expect(libelles({ ...base, temoin: "aucun" })).toEqual([["Faire la vidéo", true], ["Voir une animation d'abord", false]]);
    expect(libelles({ ...base, premiereVideo: true, temoin: "aucun" })).toEqual([["Faire la vidéo", true]]);
  });

  it("en route, prêt, raté", () => {
    expect(libelles({ ...base, temoin: "en-cours" })).toEqual([["Faire la vidéo maintenant", true], ["Annuler l'animation témoin", false]]);
    expect(libelles({ ...base, temoin: "pret" })).toEqual([["C'est bon, faire la vidéo", true], ["Autre style", false]]);
    expect(libelles({ ...base, temoin: "echec" })).toEqual([["Faire la vidéo", true], ["Réessayer", false]]);
  });
});
