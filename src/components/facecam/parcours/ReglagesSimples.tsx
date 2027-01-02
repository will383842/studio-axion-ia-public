"use client";

/**
 * RÉGLAGES SIMPLES (D-20a, D-20b) : trois lignes, puis « Plus de choix ». Un champ fermé n'est pas affiché.
 * Sans `videoId` (avant l'envoi) : les choix remontent par `onChange`, rien n'attend. Avec : « Appliquer » les envoie.
 * X-22d : avec `apercu` (réglage `facecam.apercuRapide`), la barre propose aussi un aperçu, montré dans un cadre à part
 * qui ne se télécharge, ne se partage et ne se publie pas. Les choix de l'écran ne sont pas appliqués par un aperçu.
 */
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { reglerVideoAction } from "@/app/(studio)/face-camera/actions-reglages";
import { annulerApercuAction, autreStyleAction, lancerApercuAction, lancerTemoinAction } from "@/app/(studio)/videos/actions-facecam";
import { useTravaux } from "@/hooks/useTravaux";
import type { VueTravail } from "@/services/vues";
import type { GesteBarre } from "@/domaine/barre-lancer";
import { BarreLancer } from "./BarreLancer";
import { NOMS_AMBIANCE, type Ambiance } from "@/domaine/ambiance-image";
import { RATIOS_FACECAM, type RatioFacecam } from "@/briques/formats-facecam/ratios";
import { NIVEAUX_ANIMATION } from "@/domaine/facecam-style/animation";
import { CRANS_VOLUME, type CleReglage, type ReglagesEcran } from "@/domaine/reglages-facecam-ecran";

type Simple = Exclude<keyof ReglagesEcran, "formats">;

const LIGNES: { cle: Simple; libelle: string; plus?: true; fin?: true; choix: readonly [string | number | boolean, string][] }[] = [
  { cle: "niveauAnimation", libelle: "Animations", choix: Object.entries(NIVEAUX_ANIMATION) },
  { cle: "retouche", libelle: "Visage", choix: [["aucun", "Aucun"], ["naturel", "Naturel"], ["soigne", "Soigné"]] },
  { cle: "placeSousTitres", libelle: "Sous-titres", choix: [["bas", "Sous la bouche"], ["milieu", "Au milieu"]] },
  { cle: "rythmePlans", libelle: "Rythme des plans", plus: true, choix: [["un-seul", "Un seul plan"], ["calme", "Calme"], ["normal", "Normal"], ["vif", "Vif"]] },
  { cle: "look", libelle: "Couleurs", plus: true, choix: Object.entries(NOMS_AMBIANCE) },
  { cle: "cadence", libelle: "Images par seconde", plus: true, choix: [[25, "25"], [30, "30"], ["comme-le-film", "Comme le film"]] },
  { cle: "rythmeCoupes", libelle: "Rythme des coupes", plus: true, choix: [["actuel", "Comme d'habitude"], ["serre", "Plus serrées"], ["naturel", "Naturelles"], ["pose", "Posées"]] },
  { cle: "profilSon", libelle: "Son", plus: true, choix: [["actuel", "Comme d'habitude"], ["clair", "Clair"], ["naturel", "Naturel"], ["aucun", "Ma voix telle quelle"]] },
  { cle: "lumiereStable", libelle: "Lumière stable", plus: true, fin: true, choix: [[true, "Oui"], [false, "Non"]] },
  { cle: "dents", libelle: "Dents", plus: true, fin: true, choix: [["aucune", "Aucune retouche"], ["naturelle", "Naturelles"], ["claire", "Claires"]] },
  { cle: "montrerVisage", libelle: "Me montrer le visage avant / après", plus: true, fin: true, choix: [[true, "Oui"], [false, "Non"]] },
  { cle: "volumeBruitages", libelle: "Volume des bruitages", plus: true, fin: true, choix: CRANS_VOLUME.map((c, i): [number, string] => [c, ["Très doux", "Doux", "Normal", "Fort", "Très fort"][i]]) },
];

const FOCUS = "focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-charte-orange";
const PASTILLE = `inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border px-4 text-sm font-semibold ${FOCUS}`;
const SIMPLE = `${PASTILLE} border-charte-noir/40 text-charte-noir`;
const PRIS = `${PASTILLE} border-charte-noir bg-charte-noir text-charte-ivoire`;

/** Les seuls champs de `choix` qui diffèrent de `valeurs`. */
export function changements(valeurs: ReglagesEcran, choix: ReglagesEcran): ReglagesEcran {
  return Object.fromEntries(Object.entries(choix).filter(([cle, v]) => JSON.stringify(v) !== JSON.stringify(valeurs[cle as keyof ReglagesEcran]))) as ReglagesEcran;
}

/** Ce que la page lit du serveur (X-22e) quand le réglage de l'aperçu est allumé. */
export interface ApercuEcran {
  possible: boolean;
  raison?: string;
  etat: "aucun" | "en-file" | "en-cours" | "pret" | "echec";
  adresse?: string;
  perime: boolean;
  /** X-37 : l'animation témoin ; absent (un réglage éteint, ou aucune animation) : rien n'est proposé. */
  temoin?: { etat: "aucun" | "en-file" | "en-cours" | "pret" | "echec"; adresse?: string };
  /** Le travail en route : la page se rafraîchit quand il finit. */
  travail?: VueTravail;
}

/** Les choix qui changent la piste montée : leur aperçu sort sans les animations (X-22c). */
const CHANGE_LA_PISTE: readonly string[] = ["rythmeCoupes", "rythmePlans"];

/** Suit le travail de l'aperçu, comme les autres travaux : aucune boucle de plus. */
function SuiviApercu({ travail }: { travail: VueTravail }) {
  const router = useRouter();
  useTravaux({ travailId: travail.id, initial: [travail], onTermine: () => router.refresh() });
  return null;
}

function CadreApercu({ adresse, sansAnimation, titre }: { adresse: string; sansAnimation: boolean; titre?: string }) {
  return (
    <section aria-label={titre ?? "Aperçu"} className="space-y-2 rounded-carte border-2 border-dashed border-(--ambre) bg-(--ambre-doux) p-3 text-charte-noir">
      <h3 className="text-sm font-semibold">{titre ?? "Aperçu : image réduite"}</h3>
      {sansAnimation && <p className="text-sm">Les animations ne sont pas dans cet aperçu.</p>}
      <video src={adresse} controls controlsList="nodownload" disablePictureInPicture disableRemotePlayback playsInline preload="metadata" onContextMenu={(e) => e.preventDefault()} className="mx-auto max-h-[60vh] w-full max-w-xs" />
    </section>
  );
}

export function ReglagesSimples({ videoId, ouverts, valeurs, onChange, barre, conseilAmbiance, apercu }: { videoId?: string; ouverts: readonly CleReglage[]; valeurs: ReglagesEcran; onChange?: (choix: ReglagesEcran) => void; barre?: boolean; conseilAmbiance?: Ambiance; apercu?: ApercuEcran | null }) {
  const router = useRouter();
  const [choix, setChoix] = useState<ReglagesEcran>({});
  const [issue, setIssue] = useState<{ echec: boolean; message: string } | null>(null);
  const [envoi, demarrer] = useTransition();
  // Les choix que le dernier aperçu montre (perdus au rechargement), ceux que le serveur a refusés, le cadre fermé.
  const [vus, setVus] = useState<string | null>(null);
  const [refus, setRefus] = useState<{ choix: string; raison: string } | null>(null);
  const [ferme, setFerme] = useState(false);
  if (!ouverts.length) return null;

  const montres = { ...valeurs, ...choix };
  const aAppliquer = changements(valeurs, choix);
  const nombre = Object.keys(aAppliquer).length;
  const signes = JSON.stringify(aAppliquer);

  function choisir(suite: ReglagesEcran) {
    setChoix(suite);
    setIssue(null);
    onChange?.(changements(valeurs, suite));
  }

  function appliquer() {
    demarrer(async () => {
      setIssue(null);
      try {
        const r = await reglerVideoAction(videoId!, aAppliquer);
        if (!r.ok) return setIssue({ echec: true, message: r.message });
        const d = r.donnees;
        const suite = "rien" in d ? "Rien à changer." : [d.phrase, d.pretVers && `Prête vers ${d.pretVers}.`, "L'actuelle reste visible en attendant."].filter(Boolean).join(" ");
        setIssue({ echec: false, message: suite });
        router.refresh();
      } catch {
        setIssue({ echec: true, message: "La connexion a coupé." });
      }
    });
  }

  function voirApercu() {
    demarrer(async () => {
      setIssue(null);
      try {
        const r = await lancerApercuAction(videoId!, aAppliquer);
        if (!r.ok) {
          setRefus({ choix: signes, raison: r.message });
          return;
        }
        setVus(signes);
        setRefus(null);
        setFerme(false);
        router.refresh();
      } catch {
        setIssue({ echec: true, message: "La connexion a coupé." });
      }
    });
  }

  function voirTemoin(autre: boolean) {
    demarrer(async () => {
      setIssue(null);
      try {
        const r = autre ? await autreStyleAction(videoId!) : await lancerTemoinAction(videoId!, aAppliquer);
        if (!r.ok) return setIssue({ echec: true, message: r.message });
        setFerme(false);
        router.refresh();
      } catch {
        setIssue({ echec: true, message: "La connexion a coupé." });
      }
    });
  }

  /** « Annuler l'aperçu » et « Changer autre chose » : arrête s'il tourne, ferme le cadre. */
  function annulerLApercu() {
    demarrer(async () => {
      setIssue(null);
      try {
        const r = await annulerApercuAction(videoId!);
        if (!r.ok) return setIssue({ echec: true, message: r.message });
        setFerme(true);
        router.refresh();
      } catch {
        setIssue({ echec: true, message: "La connexion a coupé." });
      }
    });
  }

  function surGeste(g: GesteBarre) {
    if (g === "apercu" || g === "reessayer-apercu") return voirApercu();
    if (g === "annuler-apercu" || g === "annuler-temoin") return annulerLApercu();
    if (g === "temoin" || g === "reessayer-temoin") return voirTemoin(false);
    if (g === "autre-style") return voirTemoin(true);
    if (g !== "video") return;
    if (!apercu) return appliquer();
    // La vraie passe devant : l'aperçu est arrêté d'abord ; un arrêt raté ne la retient pas.
    demarrer(async () => {
      await annulerApercuAction(videoId!).catch(() => undefined);
      setFerme(true);
      appliquer();
    });
  }

  const enApercu = !apercu || ferme ? "aucun" : apercu.etat;
  const temoin = !apercu?.temoin ? undefined : ferme ? "aucun" : apercu.temoin.etat;
  const raison = refus?.choix === signes ? refus.raison : apercu && !apercu.possible ? apercu.raison : undefined;
  const etatApercu = !apercu ? null : raison === undefined ? ({ possible: true } as const) : ({ possible: false, raison } as const);
  const sansAnimation = vus !== null && Object.keys(JSON.parse(vus) as object).some((c) => CHANGE_LA_PISTE.includes(c));

  const ligne = (l: (typeof LIGNES)[number]) => (
    <fieldset key={l.cle} className="space-y-1">
      <legend className="text-sm font-semibold">{l.libelle}</legend>
      <div className="flex flex-wrap gap-2">
        {l.choix.map(([valeur, nom]) => (
          <button key={String(valeur)} type="button" aria-pressed={montres[l.cle] === valeur} className={montres[l.cle] === valeur ? PRIS : SIMPLE} onClick={() => choisir({ ...choix, [l.cle]: valeur })}>
            {nom}
            {l.cle === "look" && valeur === conseilAmbiance && <span className="ml-1 text-sm font-normal">· conseillé</span>}
          </button>
        ))}
      </div>
      {l.cle === "rythmePlans" && montres.rythmePlans === "un-seul" && <p className="text-sm">L&apos;image reste sur le même cadre du début à la fin.</p>}
      {l.cle === "rythmeCoupes" && <p className="text-sm">Vos choix sur les passages sont gardés.</p>}
    </fieldset>
  );

  const ouvertes = LIGNES.filter((l) => ouverts.includes(l.cle));
  const plus = ouvertes.filter((l) => l.plus);
  const formats = ouverts.includes("formats");
  const pris: readonly RatioFacecam[] = montres.formats ?? ["9:16"];

  return (
    <section aria-label="Réglages" className="space-y-3 rounded-carte border border-charte-noir/15 bg-charte-ivoire p-4 text-charte-noir">
      {ouvertes.filter((l) => !l.plus).map(ligne)}
      {(plus.length > 0 || formats) && (
        <details>
          <summary className={`flex min-h-11 cursor-pointer items-center text-sm font-semibold ${FOCUS}`}>Plus de choix</summary>
          <div className="space-y-3">
            {plus.filter((l) => !l.fin).map(ligne)}
            {formats && (
              <fieldset className="space-y-1">
                <legend className="text-sm font-semibold">Formats</legend>
                <div className="flex flex-wrap gap-2">
                  {RATIOS_FACECAM.map((r) => (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={pris.includes(r)}
                      disabled={r === "9:16"}
                      className={pris.includes(r) ? PRIS : SIMPLE}
                      onClick={() => choisir({ ...choix, formats: RATIOS_FACECAM.filter((x) => (x === r ? !pris.includes(r) : pris.includes(x) || x === "9:16")) })}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            {plus.filter((l) => l.fin).map(ligne)}
          </div>
        </details>
      )}

      {videoId && barre && (
        // X-22d : sans `apercu`, « Faire la vidéo » seul.
        <BarreLancer changements={nombre} etat={{ apercu: etatApercu, enFabrication: envoi, premiereVideo: false, enApercu, perime: !!apercu && (apercu.perime || (nombre > 0 && signes !== vus)), ...(temoin ? { temoin } : {}) }} onGeste={surGeste} />
      )}
      {videoId && barre && apercu?.travail && <SuiviApercu travail={apercu.travail} />}
      {videoId && barre && enApercu === "pret" && apercu?.adresse && <CadreApercu adresse={apercu.adresse} sansAnimation={sansAnimation} />}
      {videoId && barre && temoin === "pret" && apercu?.temoin?.adresse && <CadreApercu adresse={apercu.temoin.adresse} sansAnimation={false} titre="Une animation, pour voir" />}
      {videoId && !barre && (
        <div className="space-y-2">
          {nombre > 0 && (
            <p className="text-sm">
              {nombre > 1 ? `${nombre} changements à appliquer` : "1 changement à appliquer"}. Ils seront perdus si vous quittez la page sans les appliquer.
            </p>
          )}
          <button type="button" disabled={nombre === 0 || envoi} onClick={appliquer} className={`min-h-14 w-full rounded-full bg-charte-orange px-5 text-base font-semibold text-sur-orange disabled:opacity-60 ${FOCUS}`}>
            {issue?.echec ? "Réessayer" : "Appliquer"}
          </button>
        </div>
      )}
      {issue && (
        <p role={issue.echec ? "alert" : "status"} className={issue.echec ? "text-sm text-brique" : "text-sm"}>
          {issue.message}
        </p>
      )}
    </section>
  );
}
