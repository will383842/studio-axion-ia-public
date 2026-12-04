"use client";

/**
 * Formulaire d'ajout du calendrier (L7-11, CAL-26b) : quatre questions (réseaux, type, contenu, date), plus le choix du
 * compte pour un réseau à plusieurs comptes. Il crée des créneaux « propose » : il ne publie jamais directement.
 * Cocher N réseaux (ou N comptes) crée N publications. Un ajout n'est jamais bloqué, sauf format refusé (le fichier seul
 * est alors laissé de côté). Anti double clic : le bouton se désactive pendant l'envoi, les clés du formulaire restent les mêmes.
 */
import { useRef, useState } from "react";
import { ajouterEntree, type ResultatAjout } from "@/app/(studio)/calendrier/actions/ajouter";
import { casesEnvoi, type ComptesEnvoi } from "@/domaine/comptes-envoi";
import type { IdReseau } from "@/domaine/types";
import { RESEAUX } from "@/reseaux";
import { ProposerTexte, type PropsProposerTexte, type TexteReseau } from "./ProposerTexte";
import type { TypeImporte } from "@/services/texte-post";
import { DepotMedia, envoyerFichierChoisi, type FichierChoisi, type ResultatEnvoiChoisi } from "./DepotMedia";
import { TYPES_CONTENU, type TypeContenu } from "./CarteEntreeCalendrier";
import { Icone } from "@/components/ui/Icone";
import { dateLongue } from "@/lib/dates";

/** « jeudi 3 décembre » ; une saisie illisible est rendue telle quelle. */
function jourLisible(jour: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(jour) ? dateLongue(`${jour}T12:00:00Z`) : jour;
}

interface PropsAjouterEntree {
  /** Jour de Paris (AAAA-MM-JJ) déjà rempli à la question 4 ; le « + » d'une case y met le jour de la case. */
  jour: string;
  /** Compte d'envoi par défaut (réseau sans choix de compte, ou aucun compte coché). */
  compteCible: string;
  /** Réseau déjà coché à l'ouverture (le « + » d'une case y met le réseau de la case). */
  reseau?: IdReseau;
  proposer?: PropsProposerTexte["proposer"];
  type?: TypeImporte;
  /** Comptes à cocher par réseau (src/domaine/comptes-envoi.ts) ; aucun n'est coché par défaut. */
  comptesReseau?: ComptesEnvoi;
}

const CARTE = "flex flex-col gap-3 rounded-xl border border-trait bg-surface-1 p-4";
const LEGENDE = "mb-1 px-1 text-sm font-extrabold text-texte";
const CASE = "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-trait-fort bg-surface-1 px-3 text-sm text-texte has-[:checked]:border-accent has-[:checked]:bg-accent-doux has-[:checked]:font-semibold has-[:checked]:text-accent";
const CHAMP = "min-h-11 rounded-lg border border-trait-fort bg-surface-1 px-3 text-sm text-texte";

type Cible = { reseau: IdReseau; compteCible: string };

export function AjouterEntree({ jour, compteCible, reseau = "linkedin", proposer, type = "video", comptesReseau }: PropsAjouterEntree) {
  const cle = useRef(crypto.randomUUID());
  const [reseaux, setReseaux] = useState<IdReseau[]>([reseau]);
  const [comptes, setComptes] = useState<Partial<Record<IdReseau, string[]>>>({});
  const [typeContenu, setTypeContenu] = useState<TypeContenu>(type in TYPES_CONTENU ? (type as TypeContenu) : "video");
  const [jourSaisi, setJourSaisi] = useState(jour);
  const [heure, setHeure] = useState("09:00");
  const [choisi, setChoisi] = useState<FichierChoisi | null>(null);
  const [textes, setTextes] = useState<Record<string, TexteReseau>>({});
  const [enCours, setEnCours] = useState(false);
  const [nonEnvoye, setNonEnvoye] = useState<string | null>(null);
  const [retour, setRetour] = useState<ResultatAjout | null>(null);
  const [nombre, setNombre] = useState(0);

  // Confirmations déjà données pour cette saisie (le passé, puis la proximité ou le quota).
  const dejaEnvoye = useRef<Record<string, { fichier: File; envoi: ResultatEnvoiChoisi }>>({});
  const confirme = useRef({ passe: false, proximite: false });

  const basculerReseau = (r: IdReseau, coche: boolean) => setReseaux((l) => (coche ? (l.includes(r) ? l : [...l, r]) : l.filter((x) => x !== r)));
  const basculerCompte = (r: IdReseau, id: string, coche: boolean) => setComptes((c) => ({ ...c, [r]: coche ? [...(c[r] ?? []).filter((x) => x !== id), id] : (c[r] ?? []).filter((x) => x !== id) }));

  /** Une publication par réseau coché, ou par compte coché pour un réseau à plusieurs comptes. Aucun compte coché : compte par défaut. */
  function cibles(): Cible[] {
    return reseaux.flatMap((r): Cible[] => {
      const cochesDuReseau = (comptesReseau?.[r]?.choix ?? []).filter((c) => comptes[r]?.includes(c.id));
      return cochesDuReseau.length ? cochesDuReseau.map((c) => ({ reseau: r, compteCible: c.id })) : [{ reseau: r, compteCible }];
    });
  }

  async function envoyer(confirmation?: "passe" | "proximite" | "quota") {
    if (enCours) return;
    if (cibles().length === 0) {
      setNombre(0);
      setNonEnvoye(null);
      setRetour({ ok: false, message: "Cochez au moins un réseau." } as ResultatAjout);
      return;
    }
    if (confirmation === "passe") confirme.current.passe = true;
    if (confirmation === "proximite" || confirmation === "quota") confirme.current.proximite = true;
    setEnCours(true);
    try {
      const liste = cibles();
      const fichier = choisi?.fichier;
      const messages: string[] = [];
      const avertissements: string[] = [];
      let premierEchec: ResultatAjout | null = null;
      let crees = 0;
      for (const [i, cible] of liste.entries()) {
        const cleCible = liste.length > 1 ? `${cle.current}-${i}` : cle.current;
        // Le fichier choisi part vraiment (dépôt existant) avant la création de l'entrée, qui le rattache.
        // Déjà envoyé pour cette cible (clic sur « Ajouter quand même ») : on ne le renvoie pas.
        // Un format refusé ou un envoi en échec n'empêche JAMAIS l'ajout.
        const memo = dejaEnvoye.current[cleCible];
        const envoi = fichier && memo?.fichier === fichier ? memo.envoi : await envoyerFichierChoisi(fichier, cible.reseau, `manuel-${cleCible}`);
        if (envoi.ok && fichier && !envoi.nonEnvoye) dejaEnvoye.current[cleCible] = { fichier, envoi };
        if (envoi.nonEnvoye && !messages.includes(envoi.nonEnvoye)) messages.push(envoi.nonEnvoye);
        const r = await ajouterEntree({ jour: jourSaisi, heure, compteCible: cible.compteCible, reseau: cible.reseau, type: typeContenu, videoId: envoi.videoId, ...(envoi.visuelId ? { visuelId: envoi.visuelId } : {}), ...(textes[cible.reseau]?.texte.trim() ? { textes } : {}), cle: cleCible, confirmerPasse: confirme.current.passe, confirmerProximite: confirme.current.proximite });
        if (r.ok) {
          crees += 1;
          if (r.avertissement) avertissements.push(r.avertissement);
        } else premierEchec ??= r;
      }
      setNonEnvoye(messages.length ? messages.join(" ") : null);
      setNombre(crees);
      setRetour(premierEchec ?? { ok: true, donnees: undefined as never, ...(avertissements.length ? { avertissement: avertissements.join(" ") } : {}) });
      // Succès complet : nouvelles clés, pour qu'un 2e ajout depuis ce formulaire crée bien de nouveaux créneaux.
      if (!premierEchec) {
        cle.current = crypto.randomUUID();
        dejaEnvoye.current = {};
        confirme.current = { passe: false, proximite: false };
      }
    } finally {
      setEnCours(false);
    }
  }

  const reseauxAvecComptes = reseaux.filter((r) => comptesReseau?.[r]?.choix?.length);

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); confirme.current = { passe: false, proximite: false }; void envoyer(); }} aria-label={`Ajouter une entrée le ${jour}`}>
      <div className="flex flex-col gap-1">
        <p className="text-base font-extrabold text-texte">Ajouter pour le {jourLisible(jourSaisi || jour)}</p>
        <p className="text-sm text-texte-doux">Elle arrive « Proposée ». Rien ne part sans votre validation.</p>
      </div>

      <fieldset className={CARTE}>
        <legend className={LEGENDE}>1. Sur quels réseaux ?</legend>
        <div className="flex flex-wrap gap-2">
          {RESEAUX.map((r) => (
            <label key={r.id} className={CASE}>
              <input type="checkbox" name="reseau" value={r.id} checked={reseaux.includes(r.id)} onChange={(e) => basculerReseau(r.id, e.target.checked)} className="size-5 accent-accent" /> {r.nom}
            </label>
          ))}
        </div>
      </fieldset>

      {reseauxAvecComptes.length > 0 && (
        <fieldset className={CARTE}>
          <legend className={LEGENDE}>1 bis. Sur quel compte ? (aucun n&apos;est coché d&apos;avance)</legend>
          <div className="flex flex-wrap gap-2">
            {reseauxAvecComptes.map((r) =>
              casesEnvoi([{ reseau: r, nom: RESEAUX.find((x) => x.id === r)?.nom ?? r }], comptesReseau).map((c) => (
                <label key={c.cle} className={CASE}>
                  <input type="checkbox" name={`compte-${r}`} value={c.canalId} checked={!!c.canalId && !!comptes[r]?.includes(c.canalId)} onChange={(e) => c.canalId && basculerCompte(r, c.canalId, e.target.checked)} className="size-5 accent-accent" /> {c.libelle}
                  {c.detail ? ` (${c.detail})` : ""}
                </label>
              )),
            )}
          </div>
        </fieldset>
      )}

      <fieldset className={CARTE}>
        <legend className={LEGENDE}>2. Quel type ?</legend>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(TYPES_CONTENU) as TypeContenu[]).map((t) => (
            <label key={t} className={CASE}>
              <input type="radio" name="type" value={t} checked={typeContenu === t} onChange={() => setTypeContenu(t)} className="size-5 accent-accent" />
              <Icone nom={TYPES_CONTENU[t].icone} size={18} aria-hidden /> {TYPES_CONTENU[t].libelle}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className={CARTE}>
        <legend className={LEGENDE}>3. Le contenu</legend>
        <DepotMedia reseau={reseaux[0] ?? reseau} onMedia={setChoisi} />
        {proposer && <ProposerTexte type={typeContenu === "image" ? type : typeContenu} reseaux={reseaux.length ? reseaux : [reseau]} proposer={proposer} onChange={setTextes} />}
      </fieldset>

      <fieldset className={CARTE}>
        <legend className={LEGENDE}>4. Quand ?</legend>
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 text-sm text-texte-doux">Jour <input type="date" name="jour" value={jourSaisi} onChange={(e) => setJourSaisi(e.target.value)} className={CHAMP} /></label>
          <label className="flex flex-col gap-1 text-sm text-texte-doux">Heure (Paris) <input type="time" name="heure" value={heure} onChange={(e) => setHeure(e.target.value)} className={CHAMP} /></label>
        </div>
      </fieldset>

      <button type="submit" disabled={enCours} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 text-sm font-extrabold text-sur-accent hover:brightness-110 disabled:opacity-60">Ajouter</button>
      {retour?.ok === false && retour.aConfirmer && (
        <p role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-trait-fort bg-surface-1 p-3 text-sm text-texte">{retour.avertissement} <button type="button" disabled={enCours} className="inline-flex min-h-11 items-center rounded-lg border border-accent px-4 text-sm font-semibold text-accent" onClick={() => void envoyer(retour.aConfirmer)}>Ajouter quand même</button></p>
      )}
      {retour?.ok === false && !retour.aConfirmer && <p role="alert" className="rounded-lg border border-trait-fort bg-surface-1 p-3 text-sm text-texte">{retour.message}</p>}
      {retour?.ok === true && <p role="status" className="rounded-lg border border-accent bg-accent-doux p-3 text-sm text-texte">{nombre > 1 ? `${nombre} publications ajoutées` : "Ajouté"} en « Proposée ». Vous le verrez dans la semaine, en pointillé. Rien ne part sans votre validation.{retour.avertissement ? ` ${retour.avertissement}` : ""}{nonEnvoye ? ` ${nonEnvoye}` : ""}</p>}
    </form>
  );
}
