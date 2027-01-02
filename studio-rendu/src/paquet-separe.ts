/**
 * Paquet des compositions construit par un PROCESSUS À PART : la mémoire de la construction est rendue à la fin de
 * l'enfant, au lieu de rester dans le processus qui rend. Réglage `STUDIO_RENDU_PAQUET_SEPARE=1`, éteint par défaut.
 *
 * Même module des deux côtés : le parent le lance avec `STUDIO_RENDU_PAQUET_ENFANT=1` (`fork`, qui hérite du chargeur
 * tsx). Il n'importe Remotion que dans l'enfant.
 */
import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import { ErreurRendu } from "./contrat.js";

export function paquetSepareActif(env: Record<string, string | undefined> = process.env): boolean {
  return env.STUDIO_RENDU_PAQUET_SEPARE === "1";
}

/** Le strict nécessaire d'un processus enfant (un faux le remplace dans les essais). */
export interface EnfantPaquet {
  on(evenement: "message", ecoute: (m: unknown) => void): unknown;
  on(evenement: "close", ecoute: (code: number | null, signal: NodeJS.Signals | null) => void): unknown;
  on(evenement: "error", ecoute: (e: Error) => void): unknown;
  send(m: unknown): unknown;
  kill(signal: NodeJS.Signals): unknown;
}

const arretee = () => new ErreurRendu({ code: "indisponible", reessayable: true, message: "La construction du paquet des compositions a été arrêtée." });
const ratee = (cause: string) => new ErreurRendu({ code: "indisponible", reessayable: true, message: `Le paquet des compositions n'a pas pu être construit (${cause}).` });

function lancerParDefaut(): EnfantPaquet {
  return fork(fileURLToPath(import.meta.url), [], { env: { ...process.env, STUDIO_RENDU_PAQUET_ENFANT: "1" }, stdio: ["ignore", "inherit", "inherit", "ipc"] }) as unknown as EnfantPaquet;
}

/** Construit le paquet de `entree` dans un enfant et rend son adresse. `signal` arrêté : l'enfant est tué. */
export function construirePaquetSepare(entree: string, signal?: AbortSignal, options: { lancer?: () => EnfantPaquet } = {}): Promise<string> {
  return new Promise((ok, ko) => {
    if (signal?.aborted) return ko(arretee());
    const enfant = (options.lancer ?? lancerParDefaut)();
    let serveUrl: string | null = null;
    let cause: string | null = null;
    const arreter = () => {
      enfant.kill("SIGKILL");
    };
    const finir = (f: () => void) => {
      signal?.removeEventListener("abort", arreter);
      f();
    };
    signal?.addEventListener("abort", arreter, { once: true });
    enfant.on("message", (brut) => {
      const m = brut as { type?: string; serveUrl?: string; message?: string } | null;
      if (m?.type === "fini" && m.serveUrl) serveUrl = m.serveUrl;
      else if (m?.type === "erreur") cause = m.message ?? "erreur";
    });
    enfant.on("error", (e) => finir(() => ko(ratee(e.message))));
    enfant.on("close", (code, sig) =>
      finir(() => {
        if (signal?.aborted) return ko(arretee());
        if (code === 0 && serveUrl) return ok(serveUrl);
        ko(ratee(cause ?? (sig ? `signal ${sig}` : `code ${code}`)));
      }),
    );
    try {
      enfant.send({ type: "paquet", entree });
    } catch (e) {
      arreter();
      finir(() => ko(ratee(e instanceof Error ? e.message : String(e))));
    }
  });
}

/**
 * Une construction partagée et gardée. Chaque demandeur peut renoncer avec son signal ; la construction n'est arrêtée
 * que quand plus personne ne l'attend. Un échec ou un arrêt ne reste pas en cache.
 */
export function paquetPartage(construire: (signal: AbortSignal) => Promise<string>): (signal?: AbortSignal) => Promise<string> {
  let encours: { promesse: Promise<string>; controleur: AbortController; attentes: number; fini: boolean } | null = null;
  return (signal) => {
    if (signal?.aborted) return Promise.reject(arretee());
    if (!encours) {
      const controleur = new AbortController();
      const nouveau = { promesse: construire(controleur.signal), controleur, attentes: 0, fini: false };
      nouveau.promesse.then(
        () => {
          nouveau.fini = true;
        },
        () => {
          if (encours === nouveau) encours = null;
        },
      );
      encours = nouveau;
    }
    const e = encours;
    if (e.fini) return e.promesse;
    e.attentes++;
    return new Promise((ok, ko) => {
      const renoncer = () => {
        if (--e.attentes === 0 && !e.fini) {
          if (encours === e) encours = null;
          e.controleur.abort();
        }
        ko(arretee());
      };
      signal?.addEventListener("abort", renoncer, { once: true });
      e.promesse.then(
        (v) => {
          signal?.removeEventListener("abort", renoncer);
          ok(v);
        },
        (erreur) => {
          signal?.removeEventListener("abort", renoncer);
          ko(erreur);
        },
      );
    });
  };
}

if (process.env.STUDIO_RENDU_PAQUET_ENFANT === "1" && process.send) {
  // Parent disparu : plus personne ne lira le paquet.
  process.on("disconnect", () => process.exit(1));
  process.once("message", async (m: { type?: string; entree?: string }) => {
    if (m?.type !== "paquet" || !m.entree) return process.exit(2);
    const dire = (r: unknown, code: number) => process.send!(r, () => process.exit(code));
    try {
      const { bundle } = await import("@remotion/bundler");
      dire({ type: "fini", serveUrl: await bundle({ entryPoint: m.entree }) }, 0);
    } catch (e) {
      dire({ type: "erreur", message: e instanceof Error ? e.message : String(e) }, 1);
    }
  });
}
