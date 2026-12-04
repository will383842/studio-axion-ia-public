"use client";

/**
 * Textes par réseau d'un contenu importé à la main (CAL-27, lot 7 de l'import manuel) : un onglet par réseau, un bouton ✨
 * par réseau, un compteur de signes, un texte pour malvoyants proposé (images). Le premier commentaire n'existe que là où il
 * part vraiment (LinkedIn, Instagram, Facebook ; jamais pour une story).
 * Il PROPOSE seulement : tout reste modifiable, rien n'est écrit ni envoyé ici (validation du fondateur ailleurs).
 * Aucun bouton n'est obligatoire : les champs se remplissent aussi à la main, et une panne de l'assistant ne bloque rien.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { IdReseau } from "@/domaine/types";
import { controlerTexteSaisi } from "@/domaine/plan-editorial/controle-texte";
import { premierCommentairePermis, type FormatImport } from "@/domaine/calendrier/import-manuel";
import { compterLegende, phraseCompteur } from "@/components/visuels-texte/compteur";
import { nomDuReseau } from "@/reseaux/hors-video";
import type { DemandeTexteImporte, ResultatProposition, TypeImporte } from "@/services/texte-post";

export interface TexteReseau {
  texte: string;
  premierCommentaire: string;
  /** Texte pour malvoyants (images seulement). */
  texteAlternatif?: string;
}

export interface PropsProposerTexte {
  type: TypeImporte;
  reseaux: IdReseau[];
  /** Fournie par l'hôte (appel serveur). Jamais un appel direct depuis le navigateur. */
  proposer: (d: DemandeTexteImporte) => Promise<ResultatProposition>;
  /** Texte de description du carrousel ou de l'infographie, s'il existe. */
  texteDesPages?: string;
  /** Titre du contenu, s'il existe : il remplace la phrase de description. */
  titre?: string;
  /** Format choisi (« story » : aucun premier commentaire). Par défaut « fil », ou « story » si le type est « story ». */
  format?: FormatImport;
  onChange?: (parReseau: Record<string, TexteReseau>) => void;
}

export const MESSAGE_REPLI = "Texte automatique, l'assistant n'est pas branché : à réécrire. Rien n'est envoyé sans votre validation.";
export const MESSAGE_REPLI_ESSAI = "Texte d'essai automatique : le Studio est en simulation, l'assistant n'est pas branché. À réécrire.";

const LIBELLE_TYPE: Record<TypeImporte, string> = {
  video: "de votre vidéo",
  carrousel: "de votre carrousel",
  infographie: "de votre infographie",
  image: "de votre image",
  story: "de votre story",
};
const AVEC_IMAGES: readonly TypeImporte[] = ["image", "story", "carrousel", "infographie"];
const ALT_MAX = 300;

/** Réseau sans règle d'écriture connue (Pinterest, YouTube) : pas de compteur ni de contrôle, jamais d'exception. */
function sans<T>(f: () => T, repli: T): T {
  try {
    return f();
  } catch (e) {
    console.warn("ProposerTexte : règle d'écriture indisponible pour ce réseau, contrôle ignoré.", e);
    return repli;
  }
}

const VIDE: TexteReseau = { texte: "", premierCommentaire: "" };

const CHAMP = "mt-1 block min-h-11 w-full rounded-lg border border-trait-fort bg-surface-1 px-3 py-2 text-sm text-texte focus-visible:outline-2 focus-visible:outline-orange";
const BOUTON = "inline-flex min-h-11 items-center justify-center rounded-lg border border-trait-fort bg-surface-1 px-4 text-sm font-semibold text-texte hover:border-orange disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-orange";

export function ProposerTexte({ type, reseaux, proposer, texteDesPages, titre, format, onChange }: PropsProposerTexte) {
  const [description, setDescription] = useState("");
  const [valeurs, setValeurs] = useState<Record<string, TexteReseau>>({});
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [choisi, setChoisi] = useState<string | null>(null);
  // Mots-dièse et titre de la proposition : le contrôle se refait à chaque rendu, sur le texte tel qu'il est maintenant.
  const [aConfirmer, setAConfirmer] = useState<IdReseau[] | null>(null);
  const [proposition, setProposition] = useState<Record<string, { motsDiese: string[]; titreDocument?: string }>>({});

  const fmt: FormatImport = format ?? (type === "story" ? "story" : "fil");
  const avecImages = AVEC_IMAGES.includes(type);
  const actif = (choisi && reseaux.includes(choisi as IdReseau) ? choisi : reseaux[0]) as IdReseau | undefined;
  // La phrase de description n'est pas exigée quand un titre existe ; le texte des pages passe tel quel au service.
  const phraseEffective = description.trim() || titre?.trim() || "";

  // Valeurs et format « du moment » : lus après un await, ils ne sont jamais ceux du clic.
  const valeursRef = useRef<Record<string, TexteReseau>>({});
  const fmtRef = useRef<FormatImport>(fmt);
  // eslint-disable-next-line react-hooks/refs -- le format du moment doit être lisible après un await, avant tout effet
  fmtRef.current = fmt;
  // Dernier texte proposé par réseau : sert à savoir si le texte actuel a été retouché ou écrit à la main.
  const proposes = useRef<Record<string, string>>({});
  const fmtPrecedent = useRef<FormatImport>(fmt);

  /** Applique un changement sur les valeurs COURANTES ; jamais de premier commentaire là où il ne part pas (story, TikTok…). */
  function majeur(modifier: (courant: Record<string, TexteReseau>) => Record<string, TexteReseau>) {
    const brut = modifier(valeursRef.current);
    const suivant: Record<string, TexteReseau> = {};
    for (const [r, t] of Object.entries(brut)) suivant[r] = premierCommentairePermis(r as IdReseau, fmtRef.current) || !t.premierCommentaire ? t : { ...t, premierCommentaire: "" };
    valeursRef.current = suivant;
    setValeurs(suivant);
    onChange?.(suivant);
  }
  const modifierChamp = (r: string, champ: Partial<TexteReseau>) => majeur((c) => ({ ...c, [r]: { ...(c[r] ?? VIDE), ...champ } }));

  // Le format change (type/story) : on remonte à nouveau, pour que l'hôte ne garde aucun commentaire de story.
  useEffect(() => {
    if (fmtPrecedent.current === fmt) return;
    fmtPrecedent.current = fmt;
    majeur((c) => c);
  });

  const retouches = (cibles: IdReseau[]) => cibles.filter((r) => {
    const t = valeursRef.current[r]?.texte ?? "";
    return t.trim() !== "" && t !== proposes.current[r];
  });

  function proposerPour(cibles: IdReseau[]) {
    const aRisque = retouches(cibles);
    if (aRisque.length > 0) {
      setAConfirmer(cibles);
      return;
    }
    void demander(cibles);
  }

  async function demander(cibles: IdReseau[]) {
    if (enCours || cibles.length === 0) return;
    setAConfirmer(null);
    setEnCours(true);
    setMessage(null);
    const avant = valeursRef.current; // instantané du clic : sert seulement à repérer ce que l'utilisateur change ensuite
    try {
      const r = await proposer({ type, description: phraseEffective, reseaux: cibles, ...(texteDesPages ? { texteDesPages } : {}) });
      if (!r.ok) {
        setMessage(r.demande);
        return;
      }
      const sujet = (phraseEffective || texteDesPages?.trim().split("\n")[0] || "").slice(0, ALT_MAX);
      const recues = r.propositions.filter((p) => cibles.includes(p.reseau)); // seulement les réseaux demandés
      const meta = { ...proposition };
      for (const p of recues) {
        meta[p.reseau] = { motsDiese: p.motsDiese, ...(p.titreDocument ? { titreDocument: p.titreDocument } : {}) };
        proposes.current[p.reseau] = p.texte;
      }
      setProposition(meta);
      // Fusion dans l'état COURANT : un champ modifié depuis le clic garde la saisie de l'utilisateur.
      majeur((courant) => {
        const suivant = { ...courant };
        for (const p of recues) {
          const maintenant = courant[p.reseau] ?? VIDE;
          const clic = avant[p.reseau] ?? VIDE;
          const intact = (champ: keyof TexteReseau) => (maintenant[champ] ?? "") === (clic[champ] ?? "");
          const alt = maintenant.texteAlternatif?.trim() ? maintenant.texteAlternatif : sujet;
          suivant[p.reseau] = {
            texte: intact("texte") ? p.texte : maintenant.texte,
            premierCommentaire: intact("premierCommentaire") ? (premierCommentairePermis(p.reseau, fmtRef.current) ? (p.premierCommentaire ?? "") : "") : maintenant.premierCommentaire,
            ...(avecImages ? { texteAlternatif: intact("texteAlternatif") ? alt : maintenant.texteAlternatif } : {}),
          };
        }
        return suivant;
      });
      // Un texte de repli n'est jamais présenté comme une proposition de l'assistant : il est dit automatique, à réécrire.
      const repli = r.propositions.some((p) => p.source === "repli");
      setMessage(repli && r.essai ? MESSAGE_REPLI_ESSAI : repli ? MESSAGE_REPLI : r.essai ? "Texte d'essai : le Studio est en simulation, ce texte n'est pas écrit par l'assistant. À relire et modifier." : "Proposition à relire et modifier : rien n'est envoyé sans votre validation.");
    } catch {
      setMessage("La proposition n'est pas disponible pour le moment. Vous pouvez écrire le texte à la main : l'ajout n'est pas bloqué.");
    } finally {
      setEnCours(false);
    }
  }

  function clavier(e: KeyboardEvent, i: number) {
    const pas = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const cible = e.key === "Home" ? 0 : e.key === "End" ? reseaux.length - 1 : pas ? (i + pas + reseaux.length) % reseaux.length : -1;
    if (cible < 0) return;
    e.preventDefault();
    setChoisi(reseaux[cible]!);
    (document.getElementById(`${type}-onglet-${reseaux[cible]}`) as HTMLElement | null)?.focus();
  }

  const idDe = (r: string) => `${type}-onglet-${r}`;
  const reseau = actif;
  const v: TexteReseau = (reseau && valeurs[reseau]) || VIDE;
  const nom = reseau ? nomDuReseau(reseau) : "";
  const echecs = reseau && v.texte.trim() ? sans(() => controlerTexteSaisi({ reseau, texte: v.texte, ...proposition[reseau], description: phraseEffective, ...(texteDesPages ? { texteDesPages } : {}) }), []) : [];
  const compteur = reseau ? sans(() => compterLegende(v.texte, reseau), null) : null;

  return (
    <fieldset className="grid gap-3">
      <legend className="font-semibold text-texte">Texte et premier commentaire</legend>
      <label className="block text-sm text-texte">
        Une phrase qui décrit {LIBELLE_TYPE[type]}
        {titre?.trim() || texteDesPages?.trim() ? " (facultatif : le titre sert déjà)" : ""}
        <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} className={CHAMP} />
      </label>
      <button type="button" disabled={enCours} onClick={() => proposerPour(reseaux)} className={`${BOUTON} justify-self-start`}>
        Proposer le texte et le premier commentaire
      </button>
      {aConfirmer && (
        <div role="group" aria-label="Confirmation" className="grid gap-2 rounded-lg border border-trait-fort p-3 text-sm text-texte">
          <p>Vous avez déjà écrit ou modifié un texte : le remplacer par la proposition ?</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void demander(aConfirmer)} className={BOUTON}>Remplacer mon texte</button>
            <button type="button" onClick={() => setAConfirmer(null)} className={BOUTON}>Garder mon texte</button>
          </div>
        </div>
      )}
      {message && <p role="status" className="text-sm text-texte">{message}</p>}
      {reseau && (
        <>
          <div role="tablist" aria-label="Réseaux" className="flex flex-wrap gap-2">
            {reseaux.map((r, i) => {
              const selectionne = r === reseau;
              return (
                <button
                  key={r}
                  type="button"
                  role="tab"
                  id={idDe(r)}
                  aria-selected={selectionne}
                  aria-controls={selectionne ? `${idDe(r)}-panneau` : undefined}
                  tabIndex={selectionne ? 0 : -1}
                  onClick={() => setChoisi(r)}
                  onKeyDown={(e) => clavier(e, i)}
                  className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border px-4 text-sm ${selectionne ? "border-orange bg-orange-doux font-semibold text-orange-vif" : "border-trait-fort bg-surface-1 text-texte"} focus-visible:outline-2 focus-visible:outline-orange`}
                >
                  {nomDuReseau(r)}
                </button>
              );
            })}
          </div>
          <div role="tabpanel" id={`${idDe(reseau)}-panneau`} aria-labelledby={idDe(reseau)} className="grid gap-3">
            <label className="block text-sm text-texte">
              Texte du post ({nom})
              <textarea
                aria-label={`Texte du post (${nom})`}
                rows={5}
                value={v.texte}
                onChange={(e) => modifierChamp(reseau, { texte: e.target.value })}
                className={CHAMP}
              />
            </label>
            {compteur && (
              <p data-compteur="" className={`text-xs ${compteur.depasse ? "font-semibold text-brique" : "text-texte-doux"}`}>
                {phraseCompteur(compteur)}
                {compteur.depasse ? ` : trop long, ${(-compteur.restant).toLocaleString("fr-FR")} à retirer` : ""}
              </p>
            )}
            {/* Annonce vocale seulement au franchissement de la limite (texte fixe : rien n'est relu à chaque frappe). */}
            <p aria-live="polite" className="sr-only">{compteur?.depasse ? `Limite de signes dépassée pour ${nom}.` : ""}</p>
            {echecs.length > 0 && <p role="alert" className="text-sm text-brique">À corriger avant la validation : {echecs.join(" ; ")}.</p>}
            <button type="button" disabled={enCours} aria-label={`Proposer le texte pour ${nom}`} onClick={() => proposerPour([reseau])} className={`${BOUTON} justify-self-start`}>
              ✨ Proposer pour {nom}
            </button>
            {premierCommentairePermis(reseau, fmt) ? (
              <label className="block text-sm text-texte">
                Premier commentaire ({nom})
                <textarea
                  aria-label={`Premier commentaire (${nom})`}
                  rows={3}
                  value={v.premierCommentaire}
                  onChange={(e) => modifierChamp(reseau, { premierCommentaire: e.target.value })}
                  className={CHAMP}
                />
              </label>
            ) : (
              <p className="text-sm text-texte-doux">{fmt === "story" ? "Pas de premier commentaire sur une story." : `Pas de premier commentaire sur ${nom}.`}</p>
            )}
            {avecImages && (
              <details className="rounded-lg border border-trait-fort px-3">
                <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-texte focus-visible:outline-2 focus-visible:outline-orange">Texte pour malvoyants</summary>
                <label className="block pb-3 text-sm text-texte">
                  Décrivez l&apos;image en une phrase (lue par les lecteurs d&apos;écran)
                  <textarea
                    aria-label={`Texte pour malvoyants (${nom})`}
                    rows={2}
                    maxLength={ALT_MAX}
                    value={v.texteAlternatif ?? ""}
                    onChange={(e) => modifierChamp(reseau, { texteAlternatif: e.target.value })}
                    className={CHAMP}
                  />
                </label>
              </details>
            )}
          </div>
        </>
      )}
    </fieldset>
  );
}
