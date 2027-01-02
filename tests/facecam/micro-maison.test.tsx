/** X-19a : le micro maison. jsdom n'est pas installé : le rendu serveur et le contrôleur, avec un faux enregistreur. */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { controleurDictee, MicroMaison, PHRASES_DICTEE, type EtatMicro, type PortsMicro } from "@/components/facecam/parcours/MicroMaison";

function banc(reponse: Awaited<ReturnType<PortsMicro["transcrire"]>> = { ok: true, donnees: { etat: "texte", texte: "plus chaud" } }, plus: Partial<PortsMicro> = {}, taille = 100) {
  const etats: EtatMicro[] = [];
  const textes: string[] = [];
  const envois: { duree: number; taille: number }[] = [];
  const pistes = { arretees: 0 };
  const options: MediaRecorderOptions[] = [];
  let horloge = 0;
  let tic: (() => void) | undefined;
  let enregistreur!: { ondataavailable?: (e: { data: Blob }) => void; onstop?: () => void; state: string };
  const ports: PortsMicro = {
    micro: async () => ({ getTracks: () => [{ stop: () => void pistes.arretees++ }] }) as unknown as MediaStream,
    enregistreur: (_flux, o) => {
      options.push(o);
      enregistreur = {
        state: "inactive",
        start() {
          this.state = "recording";
        },
        stop() {
          this.state = "inactive";
          this.ondataavailable?.({ data: new Blob([new Uint8Array(taille)]) });
          this.onstop?.();
        },
      } as typeof enregistreur;
      return enregistreur as unknown as MediaRecorder;
    },
    horloge: () => horloge,
    chaqueSeconde: (f) => {
      tic = f;
      return () => (tic = undefined);
    },
    transcrire: async (son, duree) => {
      envois.push({ duree, taille: son.size });
      return reponse;
    },
    onTexte: (t) => void textes.push(t),
    onEtat: (e) => void etats.push(e),
    ...plus,
  };
  const c = controleurDictee(ports);
  const passer = (s: number) => {
    for (let i = 0; i < s; i++) {
      horloge += 1000;
      tic?.();
    }
  };
  /** Le téléphone coupe l'enregistrement tout seul (veille). */
  const veille = () => (enregistreur as unknown as { stop(): void }).stop();
  return { c, etats, textes, envois, pistes, options, passer, veille, dernier: () => etats.at(-1)! };
}
const attendre = () => new Promise((ok) => setTimeout(ok, 0));

describe("le micro", () => {
  it("toucher pour commencer, toucher pour finir : le texte est rendu et le micro relâché", async () => {
    const b = banc();
    await b.c.commencer();
    expect(b.dernier()).toMatchObject({ phase: "ecoute", message: PHRASES_DICTEE.ecoute });
    b.passer(5);
    b.c.finir();
    await attendre();
    expect(b.textes).toEqual(["plus chaud"]);
    expect(b.envois).toEqual([{ duree: 5, taille: 100 }]);
    expect(b.pistes.arretees).toBe(1);
    expect(b.etats.map((e) => e.message)).toContain(PHRASES_DICTEE.ecriture);
    expect(b.dernier().phase).toBe("repos");
    expect(b.options[0]!.audioBitsPerSecond).toBe(32_000);
  });

  it("décompte à partir de 50 s et arrêt seul à 60 s", async () => {
    const b = banc();
    await b.c.commencer();
    b.passer(49);
    expect(b.dernier().reste).toBeUndefined();
    b.passer(1);
    expect(b.dernier().reste).toBe(10);
    b.passer(10);
    await attendre();
    expect(b.envois).toEqual([{ duree: 60, taille: 100 }]);
  });

  it("annuler : rien ne part, le micro est relâché", async () => {
    const b = banc();
    await b.c.commencer();
    b.c.annuler();
    await attendre();
    expect(b.envois).toEqual([]);
    expect(b.textes).toEqual([]);
    expect(b.pistes.arretees).toBe(1);
    expect(b.dernier().phase).toBe("repos");
  });

  it("page fermée pendant la demande du micro : il est relâché aussitôt", async () => {
    const b = banc();
    const demande = b.c.commencer();
    b.c.annuler();
    await demande;
    expect(b.pistes.arretees).toBe(1);
    expect(b.envois).toEqual([]);
  });

  it("le téléphone passe en veille : ce qui est enregistré n'est envoyé que sur demande", async () => {
    const b = banc();
    await b.c.commencer();
    b.passer(4);
    b.veille();
    expect(b.envois).toEqual([]);
    expect(b.dernier().phase).toBe("interrompu");
    b.c.envoyer();
    await attendre();
    expect(b.envois).toEqual([{ duree: 4, taille: 100 }]);
  });

  it.each<[string, Parameters<typeof banc>[0], string]>([
    ["incompris", { ok: true, donnees: { etat: "incompris" } }, PHRASES_DICTEE.incompris],
    ["occupé", { ok: true, donnees: { etat: "occupe" } }, PHRASES_DICTEE.occupe],
    ["refus du serveur", { ok: false, code: "X", message: "La dictée n'est pas disponible." }, "La dictée n'est pas disponible."],
  ])("%s : la phrase est dite, aucun texte n'est touché", async (_nom, reponse, phrase) => {
    const b = banc(reponse);
    await b.c.commencer();
    b.c.finir();
    await attendre();
    expect(b.dernier()).toMatchObject({ phase: "repos", message: phrase });
    expect(b.textes).toEqual([]);
  });

  it("texte coupé : il est rendu et c'est dit", async () => {
    const b = banc({ ok: true, donnees: { etat: "texte", texte: "long", coupe: true } });
    await b.c.commencer();
    b.c.finir();
    await attendre();
    expect(b.textes).toEqual(["long"]);
    expect(b.dernier().message).toBe(PHRASES_DICTEE.coupe);
  });

  it("plus de 900 000 octets : refus avant tout envoi", async () => {
    const b = banc(undefined, {}, 900_001);
    await b.c.commencer();
    b.c.finir();
    await attendre();
    expect(b.envois).toEqual([]);
    expect(b.dernier().message).toBe(PHRASES_DICTEE.lourd);
  });

  it("micro refusé par le navigateur", async () => {
    const b = banc(undefined, {
      micro: async () => {
        throw new Error("NotAllowedError");
      },
    });
    await b.c.commencer();
    expect(b.dernier()).toMatchObject({ phase: "repos", message: "Micro refusé par le navigateur" });
  });

  it("rend un bouton au clavier, des états annoncés, et jamais la dictée du navigateur", () => {
    const html = renderToStaticMarkup(createElement(MicroMaison, { onTexte: () => undefined, transcrire: async () => ({ ok: true as const, donnees: { etat: "occupe" as const } }) }));
    expect(html).toMatch(/<button[^>]*type="button"/);
    expect(html).toContain('aria-label="Dicter"');
    expect(html).toContain('aria-live="polite"');
    const source = readFileSync("src/components/facecam/parcours/MicroMaison.tsx", "utf8");
    expect(source).not.toMatch(/SpeechRecognition|useDictee|matieres\/Dictee/);
  });
});

describe("un enregistreur en panne", () => {
  const cas: [string, PortsMicro["enregistreur"]][] = [
    ["la création lève", () => { throw new Error("format refusé"); }],
    ["start lève", () => ({ state: "inactive", start() { throw new Error("refus"); }, stop() {} }) as unknown as MediaRecorder],
  ];
  it.each(cas)("%s : le micro est relâché, la panne est dite et on peut recommencer", async (_nom, enregistreur) => {
    const b = banc(undefined, { enregistreur });
    await expect(b.c.commencer()).resolves.toBeUndefined();
    expect(b.dernier()).toEqual({ phase: "repos", message: PHRASES_DICTEE.panne });
    expect(b.pistes.arretees).toBe(1);
    await b.c.commencer();
    expect(b.pistes.arretees).toBe(2);
  });
});
