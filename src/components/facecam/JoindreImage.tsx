"use client";

/**
 * D-25b : « Joindre une image » dans le fil. L'image est masquée et validée comme toute capture (D-13), puis choisie par
 * une phrase écrite dans la case : rien de nouveau pour le chat, et rien ne part avant « Envoyer au monteur ».
 */
import { useState } from "react";
import { CapturesFacecam } from "@/components/facecam/parcours/CapturesFacecam";
import type { CaptureFacecam } from "@/domaine/captures-facecam";

const BOUTON = "inline-flex min-h-11 items-center justify-center rounded-full border border-charte-noir/40 bg-charte-ivoire px-4 text-sm font-semibold text-charte-noir focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-charte-orange";
const INSTANT = /^\s*à \d{1,3}:\d{2}\s*,?\s*/i;

const horloge = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec) % 60).padStart(2, "0")}`;

/** La phrase que le studio comprend sans Claude (`ordresExpliquer`). */
export const phraseImage = (nom: string, sec: number) => `montre ma capture « ${nom.replace(/[«»"“”]/g, " ").replace(/\s+/g, " ").trim()} » en grand à ${horloge(sec)}`;

/** Un instant déjà en tête est remplacé, jamais empilé. */
export const avecInstant = (texte: string, sec: number) => `à ${horloge(sec)}, ${texte.replace(INSTANT, "")}`;

/** Ce qui était écrit est gardé après la phrase ; `seule` : le dire, car seul l'ordre de l'image serait lu. */
export function ajouterPhrase(ecrit: string, phrase: string): { texte: string; seule: boolean } {
  const reste = ecrit.replace(INSTANT, "").trim() ? ecrit.trim() : "";
  return reste ? { texte: `${phrase}\n${reste}`, seule: true } : { texte: phrase, seule: false };
}

export function JoindreImage({ varianteId, captures, onChoisie }: { varianteId: string; captures: CaptureFacecam[]; onChoisie: (nom: string) => void }) {
  const [ouvert, setOuvert] = useState(false);
  const [ajoutees, setAjoutees] = useState<CaptureFacecam[]>([]);
  const toutes = [...captures, ...ajoutees.filter((a) => !captures.some((c) => c.id === a.id))];
  const choisir = (nom: string) => {
    setOuvert(false);
    onChoisie(nom);
  };
  return (
    <div className="space-y-2">
      <button type="button" aria-expanded={ouvert} className={BOUTON} onClick={() => setOuvert((o) => !o)}>
        Joindre une image
      </button>
      {ouvert && (
        <>
          {toutes.length > 0 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Images déjà validées">
              {toutes.map((c) => (
                <button key={c.id} type="button" className={BOUTON} onClick={() => choisir(c.nom)}>
                  {c.nom}
                </button>
              ))}
            </div>
          )}
          <CapturesFacecam
            varianteId={varianteId}
            actif
            initiales={toutes}
            pourLeChat={{
              onAjoutee: (c) => {
                setAjoutees((a) => [...a, c]);
                choisir(c.nom);
              },
            }}
          />
        </>
      )}
    </div>
  );
}
