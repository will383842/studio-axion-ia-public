"use client";

/**
 * X-18b : « Effacer la prise ? » sur la page d'une vidéo finie. Rien ne part sans un oui, confirmé une seconde fois dans
 * la carte. La réponse est portée par `repondre` (action serveur) ; aucun effacement dans la requête de l'écran.
 */
import { useState, useTransition } from "react";
import { Bouton } from "@/components/ui/Bouton";
import type { EtatGardePrise, InventaireEffacement } from "@/domaine/garde-prise";
import { formateurDate, formateurNombre } from "@/lib/intl";

export interface ProprietesCartePrise {
  etat: EtatGardePrise;
  /** Poids des prises de la vidéo. */
  octets: number;
  secoursAbsent?: boolean;
  confirmationOuverte?: boolean;
  repondre: (reponse: "oui" | "non") => Promise<{ ok: boolean; message?: string }>;
}

const go = (octets: number) => `${formateurNombre("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(octets / 1_000_000_000)} Go`;
const s = (n: number) => (n > 1 ? "s" : "");

const RAISONS: Record<InventaireEffacement["gardees"][number]["raison"], string> = {
  partagee: "car une autre vidéo s'en sert",
  "par-parties": "car la vidéo a été filmée par parties, qui servent aux autres réseaux",
  "hors-convention": "car leur rangement n'est pas celui d'une prise",
};

/** Ce que l'essai à blanc aurait effacé. */
function phraseEssai({ aEffacer, gardees }: InventaireEffacement): string {
  const n = aEffacer.length;
  const partout = aEffacer.every((x) => x.principal === "present" && x.secours === "present");
  const copies = partout ? "présent" + s(n) + " dans les deux copies" : "dont une copie reste à vérifier";
  const parti = n ? `Essai : ${n} fichier${s(n)}, ${go(aEffacer.reduce((t, x) => t + x.octets, 0))}, ${copies}, serai${n > 1 ? "ent" : "t"} effacé${s(n)}.` : "Essai : aucun fichier ne serait effacé.";
  const restes = gardees.map((g) => `${g.nombre} fichier${s(g.nombre)} serai${g.nombre > 1 ? "ent" : "t"} gardé${s(g.nombre)}, ${RAISONS[g.raison]}.`);
  return [parti, ...restes, "Rien n'a été effacé."].join(" ");
}

export function CartePrise({ etat, octets, secoursAbsent, confirmationOuverte, repondre }: ProprietesCartePrise) {
  const [confirmer, setConfirmer] = useState(!!confirmationOuverte);
  const [envoi, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const dire = (reponse: "oui" | "non") =>
    demarrer(async () => {
      const r = await repondre(reponse);
      setErreur(r.ok ? null : (r.message ?? "Un souci est survenu."));
      setConfirmer(false);
    });

  if (etat.statut === "gardee") return null;
  const cadre = "space-y-3 rounded-2xl border border-charte-noir/15 bg-charte-ivoire p-4 text-[15px] text-charte-noir";
  // « Non, garder » reste possible tant qu'aucun fichier n'est parti ; après, le service le refuse et le dit.
  if (etat.statut === "a-effacer")
    return (
      <section className={cadre}>
        <p>Effacement en cours…</p>
        {erreur && <p className="text-brique">{erreur}</p>}
        <Bouton variante="secondaire" chargement={envoi} onClick={() => dire("non")}>
          Non, garder
        </Bouton>
      </section>
    );
  if (etat.statut === "effacee") return <p className={cadre}>Prise effacée le {formateurDate("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" }).format(new Date(etat.le))}.</p>;
  if (etat.statut === "echec")
    return (
      <section className={cadre}>
        <p>{etat.message}</p>
        <Bouton variante="secondaire" chargement={envoi} onClick={() => dire("oui")}>
          Réessayer
        </Bouton>
      </section>
    );

  return (
    <section className={cadre}>
      <h2 className="font-semibold">Effacer la prise ?</h2>
      {octets > 0 && <p className="text-charte-noir">{go(octets)}</p>}
      <p>La vidéo finie reste. Vous ne pourrez plus changer les coupes, le son, l&apos;image ni les formats sans renvoyer la prise. C&apos;est définitif, copie de secours comprise.</p>
      <p className="text-charte-noir">Le montage garde votre image.</p>
      {secoursAbsent && <p className="text-brique">La copie de secours n&apos;est pas configurée : rien ne peut être effacé.</p>}
      {etat.aBlanc && <p className="text-charte-noir">{phraseEssai(etat.aBlanc)}</p>}
      {erreur && <p className="text-brique">{erreur}</p>}
      <div className="flex flex-wrap gap-2">
        {confirmer ? (
          <Bouton variante="danger" chargement={envoi} onClick={() => dire("oui")}>
            Confirmer l&apos;effacement
          </Bouton>
        ) : (
          <Bouton variante="danger" disabled={envoi} onClick={() => setConfirmer(true)}>
            Oui, effacer
          </Bouton>
        )}
        <Bouton variante="secondaire" disabled={envoi} onClick={() => dire("non")}>
          Non, garder
        </Bouton>
      </div>
    </section>
  );
}
