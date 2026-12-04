"use client";

import { useState, useTransition } from "react";
import { EcranSourcesExtraits } from "@/components/bibliotheque/EcranSourcesExtraits";
import type { PolitiqueSources } from "@/briques/archive-extraits/inscription";
import type { FicheSourceExtraits } from "@/domaine/archive-extraits";
import {
  cocherVideoAction,
  ecarterPlageAction,
  rangerSourceAction,
  retablirPlageAction,
  validerPlageAction,
} from "@/app/(studio)/bibliotheque/source-extraits/actions";
import {
  changerSujetAction,
  garderQuandMemeAction,
  marquerChiffresReelsAction,
} from "@/app/(studio)/bibliotheque/source-extraits/actions-note";
import type { SeuilsNoteInteret } from "@/briques/note-extraits/reglage";

interface Proprietes {
  fiches: FicheSourceExtraits[];
  titres: Record<string, string>;
  inscriptionActive: boolean;
  politique: PolitiqueSources;
  cochees: string[];
  /** Adresse signée (durée courte) du fichier de chaque vidéo, par identifiant : calculée côté serveur par la page. */
  apercus?: Record<string, string>;
  note?: { seuils?: SeuilsNoteInteret; generateurs?: Record<string, string>; reseaux?: Record<string, string> };
}

type Resultat = { ok: boolean; message?: string };

/** Lien entre l'écran (affichage seul) et les actions serveur : un geste, un refus éventuel affiché tel quel (C3-UT-3.10b-d). */
export function EcranSourcesExtraitsBranche(p: Proprietes) {
  const [, demarrer] = useTransition();
  const [refus, setRefus] = useState<string | null>(null);
  const lancer = (geste: () => Promise<Resultat>) =>
    demarrer(async () => {
      const r = await geste();
      setRefus(r.ok ? null : (r.message ?? "Le geste n'a pas pu être fait."));
    });
  // Aperçu d'un passage : le fichier signé de la vidéo, positionné sur la plage (#t=début,fin). Sans adresse pour cette vidéo : pas d'aperçu.
  const adresseApercu = (videoId: string, plageId: string): string | null => {
    const url = p.apercus?.[videoId];
    const plage = p.fiches.find((f) => f.videoId === videoId)?.plages.find((x) => x.id === plageId);
    return url && plage ? `${url}#t=${Math.floor(plage.debutSec)},${Math.ceil(plage.finSec)}` : null;
  };
  return (
    <>
      <EcranSourcesExtraits
        fiches={p.fiches}
        titres={p.titres}
        inscriptionActive={p.inscriptionActive}
        politique={p.politique}
        cochees={p.cochees}
        adresseApercu={p.apercus && Object.keys(p.apercus).length > 0 ? adresseApercu : undefined}
        surEcarter={(v, id) => lancer(() => ecarterPlageAction(v, id))}
        surRetablir={(v, id) => lancer(() => retablirPlageAction(v, id))}
        surValider={(v, id) => lancer(() => validerPlageAction(v, id))}
        surRanger={(v) => lancer(() => rangerSourceAction(v, true))}
        surCocher={(v) => lancer(() => cocherVideoAction(v, !p.cochees.includes(v)))}
        note={
          p.note && {
            ...p.note,
            surGarderQuandMeme: (v, id) => lancer(() => garderQuandMemeAction(v, id)),
            surChangerSujet: (v, id, sujet) => lancer(() => changerSujetAction(v, id, sujet)),
            surChiffresReels: (v, oui) => lancer(() => marquerChiffresReelsAction(v, oui)),
          }
        }
      />
      {refus && (
        <p role="status" className="mt-3 rounded-carte border border-brique bg-brique-doux px-4 py-3 text-sm font-semibold text-brique">
          {refus}
        </p>
      )}
    </>
  );
}
