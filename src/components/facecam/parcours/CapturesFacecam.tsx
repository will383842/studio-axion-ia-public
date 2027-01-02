"use client";

/**
 * D-13 : « Vos captures d'écran ». Une capture à la fois : choisir, glisser le doigt pour cacher, regarder la copie
 * FINALE, puis « C'est bon ». L'original reste en mémoire de la page (jamais enregistré, jamais envoyé) et il est oublié
 * après « C'est bon ». Posé à l'écran par une fiche suivante.
 */
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ajouterCaptureAction, retirerCaptureAction } from "@/app/(studio)/face-camera/actions-captures";
import { Bouton } from "@/components/ui/Bouton";
import { Champ } from "@/components/ui/Champ";
import { CAPTURES_MAX, NOM_CAPTURE_MAX, PHRASE_CAPTURE_MAX, type Cadre01, type CaptureFacecam } from "@/domaine/captures-facecam";
import { envoyerFichier, MESSAGE_ENVOI_RATE } from "@/lib/envoi-multipart";
import { masquerCapture } from "./masquer-capture";
import { ZoneCapture } from "./ZoneCapture";

const PAS = 0.01;
const ZONE_NEUVE: Cadre01 = { x: 0.35, y: 0.45, l: 0.3, h: 0.1 };
const borne = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Flèches : déplacer ; avec Majuscule : redimensionner. La zone reste dans l'image. */
export function zoneAuClavier(z: Cadre01, touche: string, majuscule: boolean): Cadre01 {
  const dx = touche === "ArrowLeft" ? -PAS : touche === "ArrowRight" ? PAS : 0;
  const dy = touche === "ArrowUp" ? -PAS : touche === "ArrowDown" ? PAS : 0;
  if (majuscule) return { ...z, l: borne(z.l + dx, PAS, 1 - z.x), h: borne(z.h + dy, PAS, 1 - z.y) };
  return { ...z, x: borne(z.x + dx, 0, 1 - z.l), y: borne(z.y + dy, 0, 1 - z.h) };
}

interface Copie {
  fichier: File;
  adresse: string;
  largeur: number;
  hauteur: number;
}

/** Le nom tel que le chat le relit : sans guillemets, qui couperaient la phrase. */
const nomPropre = (n: string) => n.replace(/[«»"“”]/g, " ").replace(/\s+/g, " ").trim();
/** Deux noms que le chat confondrait (accents, majuscules, apostrophes, traits d'union). */
const memeNom = (a: string, b: string) => {
  const plat = (t: string) => nomPropre(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’'-]/g, " ");
  return plat(a) === plat(b);
};

export function CapturesFacecam({
  varianteId,
  actif,
  initiales = [],
  pourLeChat,
}: {
  varianteId: string;
  actif: boolean;
  initiales?: CaptureFacecam[];
  /** D-25b : dans le chat, ni champ « phrase » ni grand titre, et le nom est obligatoire. */
  pourLeChat?: { onAjoutee: (c: CaptureFacecam) => void };
}) {
  const [captures, setCaptures] = useState(initiales);
  const [original, setOriginal] = useState<{ fichier: File; adresse: string } | null>(null);
  const [zones, setZones] = useState<Cadre01[]>([]);
  const [copie, setCopie] = useState<Copie | null>(null);
  const [rien, setRien] = useState(false);
  const [cadre, setCadre] = useState<Cadre01 | null>(null);
  const [grand, setGrand] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [nom, setNom] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string>();
  const depart = useRef<{ x: number; y: number } | null>(null);

  if (!actif) return null;

  const oublierOriginal = () => {
    if (original) URL.revokeObjectURL(original.adresse);
    setOriginal(null);
  };
  const recommencer = () => {
    oublierOriginal();
    if (copie) URL.revokeObjectURL(copie.adresse);
    setCopie(null);
    setZones([]);
    setRien(false);
    setCadre(null);
    setGrand(false);
    setPhrase("");
    setNom("");
  };

  function choisir(fichier: File | undefined) {
    if (!fichier) return;
    recommencer();
    setErreur(undefined);
    setOriginal({ fichier, adresse: URL.createObjectURL(fichier) });
  }

  async function regarder() {
    if (!original) return;
    setEnCours(true);
    setErreur(undefined);
    try {
      const r = await masquerCapture(original.fichier, zones);
      setCopie({ fichier: r.copie, adresse: URL.createObjectURL(r.copie), largeur: r.largeur, hauteur: r.hauteur });
    } catch (e) {
      setErreur(e instanceof Error ? e.message : MESSAGE_ENVOI_RATE);
    }
    setEnCours(false);
  }

  async function valider() {
    if (!copie || (!zones.length && !rien)) return;
    if (pourLeChat) {
      if (!nomPropre(nom)) return;
      if (captures.some((c) => memeNom(c.nom, nom))) return setErreur("Une image porte déjà ce nom.");
    }
    setEnCours(true);
    setErreur(undefined);
    oublierOriginal();
    try {
      const { fichierId } = await envoyerFichier(copie.fichier, { typeEntite: "element", entiteId: varianteId });
      const r = await ajouterCaptureAction(varianteId, { fichierId, nom: pourLeChat ? nomPropre(nom) : nom.trim() || `Capture ${captures.length + 1}`, phrase, rienACacher: zones.length === 0 && rien, zonesCachees: zones.length, largeur: copie.largeur, hauteur: copie.hauteur, ...(cadre ? { zone: cadre } : {}) });
      if (r.ok) {
        setCaptures(r.donnees);
        recommencer();
        const neuve = r.donnees.find((c) => c.fichierId === fichierId);
        if (neuve) pourLeChat?.onAjoutee(neuve);
      } else setErreur(r.message);
    } catch {
      setErreur(MESSAGE_ENVOI_RATE);
    }
    setEnCours(false);
  }

  async function retirer(id: string) {
    setErreur(undefined);
    const r = await retirerCaptureAction(varianteId, id);
    if (r.ok) setCaptures(r.donnees);
    else setErreur(r.message);
  }

  const point = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: borne((e.clientX - r.left) / r.width, 0, 1), y: borne((e.clientY - r.top) / r.height, 0, 1) };
  };
  const lacher = (e: PointerEvent<HTMLDivElement>) => {
    const d = depart.current;
    depart.current = null;
    if (!d) return;
    const f = point(e);
    const z = { x: Math.min(d.x, f.x), y: Math.min(d.y, f.y), l: Math.abs(f.x - d.x), h: Math.abs(f.y - d.y) };
    // Un simple toucher n'est pas une zone.
    if (z.l >= PAS && z.h >= PAS) setZones((a) => [...a, z]);
  };
  const clavier = (k: number) => (e: KeyboardEvent) => {
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    setZones((a) => a.map((z, j) => (j === k ? zoneAuClavier(z, e.key, e.shiftKey) : z)));
  };
  const pourcent = (v: number) => `${(v * 100).toFixed(2)}%`;

  return (
    <section aria-labelledby={pourLeChat ? undefined : "captures-titre"} aria-label={pourLeChat ? "Ajouter une image" : undefined} className="space-y-4 rounded-carte border border-charte-noir/15 bg-charte-ivoire p-4">
      {pourLeChat ? null : <h2 id="captures-titre" className="text-base font-semibold text-charte-noir">Vos captures d&apos;écran</h2>}
      <p className="text-sm text-charte-noir">Cachez les noms, les adresses, les montants et les visages. Ce que vous cachez ne quitte pas votre appareil.</p>

      {captures.length === 0 ? <p className="text-sm text-charte-noir">Aucune capture pour l&apos;instant.</p> : (
        <ul className="space-y-2">
          {captures.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3">
              <span className="min-w-0 break-words text-sm text-charte-noir">{c.nom}{c.phrase ? ` : « ${c.phrase} »` : ""}</span>
              <Bouton variante="discret" onClick={() => retirer(c.id)} disabled={enCours} aria-label={`Retirer ${c.nom}`}>Retirer</Bouton>
            </li>
          ))}
        </ul>
      )}

      {captures.length >= CAPTURES_MAX ? <p className="text-sm text-charte-noir">{CAPTURES_MAX} captures au plus. Retirez-en une pour en ajouter.</p> : (
        <label className="block text-sm font-semibold text-charte-noir">
          Choisir une capture
          <input type="file" accept="image/*" className="mt-1.5 block w-full text-sm" disabled={enCours} onChange={(e) => { choisir(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      )}

      {original && !copie ? (
        <div className="space-y-3">
          <p className="text-sm text-charte-noir">Glissez le doigt sur ce qu&apos;il faut cacher.</p>
          <div className="relative w-full touch-none select-none" onPointerDown={(e) => { depart.current = point(e); e.currentTarget.setPointerCapture(e.pointerId); }} onPointerUp={lacher} onPointerCancel={() => { depart.current = null; }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={original.adresse} alt="Votre capture, avant masquage" draggable={false} className="block w-full" />
            {zones.map((z, k) => (
              <div key={k} tabIndex={0} role="group" aria-label={`Zone cachée ${k + 1} : flèches pour déplacer, Majuscule et flèches pour redimensionner`} onKeyDown={clavier(k)} onPointerDown={(e) => e.stopPropagation()}
                className="absolute bg-charte-noir" style={{ left: pourcent(z.x), top: pourcent(z.y), width: pourcent(z.l), height: pourcent(z.h) }}>
                <button type="button" aria-label={`Enlever la zone ${k + 1}`} onClick={() => setZones((a) => a.filter((_, j) => j !== k))} className="absolute -right-3 -top-3 flex h-7 w-7 items-center justify-center rounded-full border border-charte-noir/40 bg-charte-ivoire text-charte-noir">×</button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-3">
            <Bouton variante="contour" onClick={() => setZones((a) => [...a, ZONE_NEUVE])}>Ajouter une zone</Bouton>
            <Bouton onClick={regarder} chargement={enCours}>Voir la copie</Bouton>
          </div>
        </div>
      ) : null}

      {copie ? (
        <div className="space-y-3">
          <p className="text-sm text-charte-noir">Voici ce qui sera envoyé. Agrandissez pour vérifier.</p>
          {/* Pas de dessin pendant « Agrandir » : le doigt sert alors à se déplacer. */}
          {grand ? (
            <div className="max-h-[70vh] overflow-auto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={copie.adresse} alt="La copie masquée, telle qu'elle sera envoyée" className="block max-w-none" />
            </div>
          ) : <ZoneCapture adresse={copie.adresse} zone={cadre} onZone={setCadre} />}
          <Bouton variante="discret" onClick={() => setGrand((g) => !g)}>{grand ? "Réduire" : "Agrandir"}</Bouton>
          {pourLeChat ? null : <Champ libelle="À montrer quand je dis…" value={phrase} maxLength={PHRASE_CAPTURE_MAX} onChange={(e) => setPhrase(e.target.value)} />}
          <Champ libelle="Nom" value={nom} placeholder={pourLeChat ? "Devis" : `Capture ${captures.length + 1}`} maxLength={NOM_CAPTURE_MAX} onChange={(e) => setNom(e.target.value)} />
          {zones.length === 0 ? <Bouton variante="contour" aria-pressed={rien} onClick={() => setRien((r) => !r)}>Rien à cacher sur cette image</Bouton> : null}
          <div className="flex flex-wrap gap-3">
            <Bouton variante="fantome" onClick={recommencer} disabled={enCours}>Annuler</Bouton>
            <Bouton onClick={valider} chargement={enCours} disabled={enCours || (!zones.length && !rien) || (!!pourLeChat && !nomPropre(nom))}>C&apos;est bon</Bouton>
          </div>
        </div>
      ) : null}

      {enCours && copie ? <p role="status" className="text-sm text-charte-noir">Envoi en cours…</p> : null}
      {erreur ? <p role="alert" className="text-sm text-brique">{erreur}</p> : null}
    </section>
  );
}
