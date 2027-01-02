"use client";

/**
 * D-12b : chaque logo comme il sera dans la vidéo, la page officielle de la marque, et un Oui ou un Non. N'importe aucune
 * action : l'appelant donne `decider`. Les couleurs d'un logo viennent de sa donnée, jamais de ce fichier.
 */
import { useState } from "react";
import { MENTION_MARQUES } from "@/briques/motion/logos-outils/manifeste";
import type { Resultat } from "@/services/_commun";
import type { EtatLogo, VueLogo } from "@/services/logos-outils";

type Decision = "oui" | "non";
type Decider = (outil: string, empreinte: string, decision: Decision) => Promise<Resultat<VueLogo[]>>;

const BOUTONS: Record<EtatLogo, readonly Decision[]> = {
  "deja-accepte": ["non"],
  accepte: ["non"],
  refuse: ["oui"],
  "a-valider": ["oui", "non"],
  "conditions-inconnues": ["non"],
  interdit: [],
  "dessin-change": ["oui", "non"],
};

const jour = (le: string) => new Date(le).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" });

function phrase({ etat, le }: VueLogo): string {
  if (etat === "deja-accepte") return "Déjà accepté";
  if (etat === "accepte") return le ? `Accepté le ${jour(le)}` : "Accepté";
  if (etat === "refuse") return "Refusé";
  if (etat === "a-valider") return "À valider";
  if (etat === "conditions-inconnues") return le ? `Conditions pas encore vérifiées · refusé le ${jour(le)}` : "Conditions pas encore vérifiées";
  if (etat === "interdit") return "La marque ne le permet pas";
  return "Le dessin a changé depuis votre accord";
}

function libelle(decision: Decision, logo: VueLogo): string {
  if (decision === "oui") return `Accepter le logo de ${logo.nom}`;
  return `${logo.etat === "accepte" || logo.etat === "deja-accepte" ? "Retirer" : "Refuser"} le logo de ${logo.nom}`;
}

const BOUTON = "min-h-11 rounded-2xl border border-[#2A2520]/20 bg-[#FAF8F3] px-3.5 text-[15px] font-semibold text-[#14100E] hover:border-[#2A2520] disabled:opacity-50";

export function ValidationLogos({ logos: recus, decider }: { logos: VueLogo[]; decider: Decider }) {
  const [logos, setLogos] = useState(recus);
  const [enCours, setEnCours] = useState<string | null>(null);
  const [echec, setEchec] = useState<{ logo: VueLogo; decision: Decision; message: string } | null>(null);

  async function choisir(logo: VueLogo, decision: Decision) {
    setEnCours(logo.outil);
    setEchec(null);
    const r = await decider(logo.outil, logo.empreinte, decision).catch(() => null);
    if (r?.ok) setLogos(r.donnees);
    else setEchec({ logo, decision, message: r ? r.message : "La réponse n'est pas arrivée." });
    setEnCours(null);
  }

  return (
    <section className="space-y-3 rounded-2xl bg-[#FAF8F3] p-3 text-[#14100E]">
      {logos.length === 0 && <p className="text-sm">Aucun logo à valider</p>}
      <ul className="space-y-3">
        {logos.map((logo) => {
          // Un « non » déjà donné sans conditions relevées : le redire n'apporte rien.
          const boutons = logo.etat === "conditions-inconnues" && logo.le ? [] : BOUTONS[logo.etat];
          return (
            <li key={logo.outil} className="flex flex-wrap items-center gap-3 border-b border-[#2A2520]/20 pb-3">
              <svg width={56} height={56} viewBox={logo.dessin.vue.join(" ")} role="img" aria-label={`Logo de ${logo.nom}`}>
                {logo.dessin.noeuds.map(([, a], i) => (
                  <path key={i} d={a.d} fill={a.fill} />
                ))}
              </svg>
              <div className="min-w-0 flex-1">
                <p className="text-base font-semibold">{logo.nom}</p>
                <p className="text-sm">{phrase(logo)}</p>
                {logo.conditions && <p className="break-words text-sm text-[#2A2520]">{logo.conditions}</p>}
                {logo.page && (
                  <a href={logo.page} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm underline">
                    Page officielle de {logo.nom}
                  </a>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {boutons.map((d) => (
                  <button key={d} type="button" className={BOUTON} disabled={enCours !== null} onClick={() => void choisir(logo, d)}>
                    {libelle(d, logo)}
                  </button>
                ))}
              </div>
              {echec?.logo.outil === logo.outil && (
                <p role="alert" className="flex w-full flex-wrap items-center gap-2 text-sm">
                  {echec.message}
                  <button type="button" className={BOUTON} onClick={() => void choisir(echec.logo, echec.decision)}>
                    Réessayer
                  </button>
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-[#2A2520]">Un logo retiré reste dans les vidéos déjà faites, et dans un format ajouté ensuite à une version d’avant.</p>
      <p className="text-sm text-[#2A2520]">{MENTION_MARQUES}</p>
    </section>
  );
}
