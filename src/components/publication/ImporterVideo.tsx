"use client";

/** Bouton « Importer une vidéo déjà faite » + petit formulaire. Le fichier n'est envoyé qu'une fois la case cochée ; les contrôles décisifs sont côté serveur. */
import { useRouter } from "next/navigation";
import { useState } from "react";
import { importerVideoAction } from "@/app/(studio)/a-publier/actions-import";
import { Bouton } from "@/components/ui/Bouton";
import { SelecteurPastilles } from "@/components/ui/SelecteurPastilles";
import { envoyerFichier } from "@/lib/envoi-multipart";

const RESEAUX: { id: string; nom: string }[] = [
  { id: "instagram", nom: "Instagram" },
  { id: "tiktok", nom: "TikTok" },
  { id: "facebook", nom: "Facebook" },
  { id: "linkedin", nom: "LinkedIn" },
  { id: "youtube-shorts", nom: "YouTube Shorts" },
  { id: "youtube", nom: "YouTube" },
  { id: "pinterest", nom: "Pinterest" },
];

/** Durée et taille lues dans le navigateur (le serveur borne ensuite la durée annoncée). */
function lireMetadonnees(fichier: File): Promise<{ dureeSec: number; largeur: number; hauteur: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(fichier);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => {
      resolve({ dureeSec: v.duration, largeur: v.videoWidth, hauteur: v.videoHeight });
      URL.revokeObjectURL(url);
    };
    v.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("illisible"));
    };
    v.src = url;
  });
}

export function ImporterVideo() {
  const routeur = useRouter();
  const [ouvert, setOuvert] = useState(false);
  const [fichier, setFichier] = useState<File | null>(null);
  const [titre, setTitre] = useState("");
  const [reseaux, setReseaux] = useState<string[]>([]);
  const [valide, setValide] = useState(false);
  const [message, setMessage] = useState("");
  const [enCours, setEnCours] = useState(false);

  async function envoyer() {
    if (!valide) return setMessage("Cochez « Je valide cette vidéo » pour l'ajouter. Rien n'a été ajouté.");
    if (!fichier) return setMessage("Choisissez une vidéo (mp4, mov ou webm).");
    setEnCours(true);
    setMessage("");
    try {
      const meta = await lireMetadonnees(fichier).catch(() => ({ dureeSec: 0, largeur: 0, hauteur: 0 }));
      const entiteId = `imp-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      const { fichierId } = await envoyerFichier(fichier, { typeEntite: "video", entiteId });
      const r = await importerVideoAction({ fichierId, entiteId, titre, reseaux, valide, ...meta });
      if (!r.ok) return setMessage(r.message);
      setOuvert(false);
      setFichier(null);
      setTitre("");
      setReseaux([]);
      setValide(false);
      routeur.refresh();
    } catch {
      setMessage("Le fichier n'a pas pu être envoyé. Vérifiez la connexion et recommencez.");
    } finally {
      setEnCours(false);
    }
  }

  if (!ouvert) return <Bouton variante="secondaire" onClick={() => setOuvert(true)}>Importer une vidéo déjà faite</Bouton>;
  return (
    <form className="flex w-full max-w-xl flex-col gap-5 rounded-carte border border-trait bg-surface-1 p-4" onSubmit={(e) => { e.preventDefault(); void envoyer(); }}>
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold text-texte-doux">Vidéo (mp4, mov ou webm)</span>
        <input type="file" className="block min-h-12 w-full rounded-champ border border-trait bg-surface-1 px-3 py-2.5 text-[15px] text-texte file:mr-3 file:rounded-full file:border-0 file:bg-surface-2 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-texte" accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm" onChange={(e) => setFichier(e.target.files?.[0] ?? null)} />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold text-texte-doux">Titre</span>
        <input type="text" className="min-h-12 w-full rounded-champ border border-trait bg-surface-1 px-3.5 text-[15px] text-texte outline-none focus:border-orange" value={titre} maxLength={120} onChange={(e) => setTitre(e.target.value)} />
      </label>
      <SelecteurPastilles<string>
        multiple
        libelle="Réseaux visés"
        valeur={reseaux}
        onChange={setReseaux}
        options={RESEAUX.map((r) => ({ valeur: r.id, libelle: r.nom }))}
      />
      <label className="flex min-h-11 items-start gap-3 rounded-2xl border border-trait px-3 py-2.5 text-sm font-semibold text-texte">
        <input type="checkbox" className="mt-0.5 size-5 shrink-0" checked={valide} onChange={(e) => setValide(e.target.checked)} />
        Je valide cette vidéo
      </label>
      {message && <p role="alert" className="rounded-xl border border-brique/40 bg-brique-doux px-3 py-2 text-sm text-texte">{message}</p>}
      <div className="flex flex-wrap gap-2">
        <Bouton type="submit" variante="principal" disabled={enCours}>{enCours ? "Envoi en cours…" : "Ajouter à « À publier »"}</Bouton>
        <Bouton type="button" variante="discret" onClick={() => setOuvert(false)}>Annuler</Bouton>
      </div>
    </form>
  );
}
