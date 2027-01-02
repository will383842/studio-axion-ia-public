"use client";

/** « Je lis » de la page unique (D-19, étape 7) : lire ici, lire sur la tablette, ou envoyer ce qui est filmé. */
import Link from "next/link";
import { useState } from "react";
import { CodeAScanner } from "@/components/tournage/CodeAScanner";
import { LecturePrompteur } from "@/components/tournage/LecturePrompteur";

const FOCUS = "focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-charte-orange";
const BOUTON = `flex min-h-14 w-full items-center justify-center rounded-full px-5 text-base font-semibold ${FOCUS}`;

export function EtapeJeLis({ texte, titre, envoi, adresseTablette }: { texte: string; titre: string; envoi: string; adresseTablette: string }) {
  const [ici, setIci] = useState(false);
  if (ici) return <LecturePrompteur texte={texte} titre={titre} retour={envoi} />;
  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <button type="button" onClick={() => setIci(true)} className={`${BOUTON} bg-charte-orange text-sur-orange`}>
        Je lis ici
      </button>
      {/* Pas sur le téléphone qui filme : il ne sert pas à lire. */}
      <div className="hidden min-[701px]:block">
        <CodeAScanner chemin={adresseTablette} libelle="Lire sur ma tablette" />
      </div>
      <Link href={envoi} className={`${BOUTON} border border-charte-noir bg-charte-ivoire text-charte-noir`}>
        J&apos;ai filmé, j&apos;envoie
      </Link>
    </div>
  );
}
