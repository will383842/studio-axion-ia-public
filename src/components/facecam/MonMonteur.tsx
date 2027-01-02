"use client";

/**
 * RÉGLAGES › MON MONTEUR (plan facecam v4, B.11 et B.26 ; lot D). Aucun montant affiché. Pour le face
 * caméra : « Mes habitudes » (les demandes « Appliquer aux prochaines vidéos ») et le look gardé.
 */
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ajouterHabitudeAction, reglerSeuilAlerteAction, retirerHabitudeAction } from "@/app/(studio)/videos/actions-facecam";
import { Bouton } from "@/components/ui/Bouton";
import { Champ } from "@/components/ui/Champ";
import { Icone } from "@/components/ui/Icone";
import { notifier } from "@/components/ui/Toast";
import { ZoneTexte } from "@/components/ui/ZoneTexte";
import type { VueReglagesMonteur } from "@/services/monteur-facecam";

const CRANS: Record<string, string> = { moins: "Moins", juste: "Juste", plus: "Plus" };
const NOMS: Record<string, string> = { lumiere: "Lumière", couleurs: "Couleurs", mine: "Bonne mine", dents: "Dents" };

export function MonMonteur({ vue }: { vue: VueReglagesMonteur }) {
  const router = useRouter();
  const [envoi, demarrer] = useTransition();
  const [habitude, setHabitude] = useState("");

  function lancer(f: () => Promise<{ ok: true } | { ok: false; message: string }>, succes: string, apres?: () => void) {
    demarrer(async () => {
      const r = await f();
      if (!r.ok) {
        notifier.erreur(r.message);
        return;
      }
      notifier.succes(succes);
      apres?.();
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="mb-1 text-sm font-semibold text-texte-doux">Mes habitudes</p>
        <p className="mb-3 text-sm text-texte-faible">Ce que le monteur fait à chaque vidéo, sans que vous le redemandiez.</p>
        {vue.habitudes.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-trait px-4 py-4 text-[15px] text-texte-doux">
            Aucune pour l&apos;instant. Cochez « Appliquer aux prochaines vidéos » en parlant au monteur, ou ajoutez-en une ici.
          </p>
        ) : (
          <ul className="divide-y divide-trait">
            {vue.habitudes.map((h) => (
              <li key={h.id} className="flex items-center gap-3 py-2">
                <Icone nom="repeter" size={15} className="shrink-0 text-orange-vif" />
                <span className="min-w-0 flex-1 text-[15px] text-texte">{h.texte}</span>
                <Bouton variante="fantome" disabled={envoi} onClick={() => lancer(() => retirerHabitudeAction(h.id), "Habitude retirée")} className="shrink-0">
                  Retirer
                </Bouton>
              </li>
            ))}
          </ul>
        )}
        <form
          className="mt-3 flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (habitude.trim()) lancer(() => ajouterHabitudeAction(habitude), "Habitude ajoutée", () => setHabitude(""));
          }}
        >
          <ZoneTexte libelle="Nouvelle habitude" libelleMasque rows={1} value={habitude} onChange={(e) => setHabitude(e.target.value)} placeholder="Ex. : logo Certifexemple quand je dis Certifexemple" longueurMax={300} className="flex-1" />
          <Bouton type="submit" icone="plus" disabled={!habitude.trim()} chargement={envoi} className="shrink-0">
            Ajouter
          </Bouton>
        </form>
      </div>

      {vue.alerteDepense && (
        <>
          <div className="h-px bg-trait" />
          <AlerteDepense centimes={vue.alerteDepense.centimes} />
        </>
      )}

      {vue.look && (
        <>
          <div className="h-px bg-trait" />
          <div>
            <p className="mb-2 text-sm font-semibold text-texte-doux">Mon look gardé</p>
            <ul className="flex flex-wrap gap-2">
              {Object.entries(vue.look.image).map(([k, v]) => (
                <li key={k} className="rounded-full border border-trait bg-surface-2 px-3 py-1 text-sm text-texte-doux">
                  {NOMS[k] ?? k} · <span className="font-semibold text-texte">{CRANS[v] ?? v}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-texte-faible">Se change depuis « Retoucher l&apos;image » sur une vidéo.</p>
          </div>
        </>
      )}
    </div>
  );
}

/** X-03 : « Me prévenir au-delà de … » en centimes. Case vide : le seuil habituel. Refus : l'ancienne valeur revient. */
function AlerteDepense({ centimes }: { centimes: number }) {
  const router = useRouter();
  const [envoi, demarrer] = useTransition();
  const [saisie, setSaisie] = useState(String(centimes));

  function enregistrer() {
    demarrer(async () => {
      const r = await reglerSeuilAlerteAction(saisie.trim() ? Number(saisie) : null);
      if (!r.ok) {
        setSaisie(String(centimes));
        notifier.erreur(r.message);
        return;
      }
      setSaisie(String(r.donnees));
      notifier.succes("Seuil enregistré");
      router.refresh();
    });
  }

  return (
    <div>
      <p className="mb-1 text-sm font-semibold text-texte-doux">Alerte de dépense</p>
      <p className="mb-3 text-sm text-texte-faible">Une cloche quand une vidéo dépasse ce seuil. Rien n&apos;est arrêté.</p>
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          enregistrer();
        }}
      >
        <Champ libelle="Me prévenir au-delà de (centimes)" type="number" inputMode="numeric" min={1} max={10_000} step={1} value={saisie} onChange={(e) => setSaisie(e.target.value)} className="flex-1" />
        <Bouton type="submit" chargement={envoi} disabled={envoi} className="shrink-0">
          Enregistrer
        </Bouton>
      </form>
    </div>
  );
}
