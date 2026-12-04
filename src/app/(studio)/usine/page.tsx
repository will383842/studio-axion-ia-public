import type { Metadata } from "next";
import Link from "next/link";
import { AutonomieUsine } from "@/components/reglages/AutonomieUsine";
import { Carte } from "@/components/ui/Carte";
import { EnTetePage } from "@/components/ui/EnTetePage";
import { depots } from "@/services/_commun";
import { vueAutonomieUsine } from "@/services/autonomie-usine";
import { exigerSession } from "@/services/auth";
import { usineActive } from "@/services/usine-porte";

export const metadata: Metadata = { title: "Usine à contenu" };
export const dynamic = "force-dynamic";

const NB_COMMANDES = 20;
const RESEAUX: Record<string, string> = { linkedin: "LinkedIn", instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", youtube: "YouTube", "youtube-shorts": "YouTube Shorts", pinterest: "Pinterest" };
const STATUTS: Record<string, string> = { propose: "Proposé", a_valider: "À valider", valide: "Validé", programme: "Programmé", publie: "Publié", echec: "Échec", archive: "Rangé" };

/** Adresse de l'Usine : lue sur le serveur, montrée seulement si elle est en https. Jamais écrite dans le dépôt. */
function adresseUsine(): string | null {
  const url = process.env.USINE_URL?.trim() ?? "";
  return url.startsWith("https://") ? url : null;
}

/** USINE À CONTENU : l'état de la porte, le réglage « en automatique » et les dernières commandes reçues. */
export default async function PageUsine() {
  await exigerSession();
  const active = usineActive();
  const adresse = active ? adresseUsine() : null;
  const autonomie = await vueAutonomieUsine();
  const plan = await depots().creneauxEditoriaux.lister();
  const commandes = plan
    .filter((c) => c.id.startsWith("usine:"))
    .sort((a, b) => (a.jourVise < b.jourVise ? 1 : a.jourVise > b.jourVise ? -1 : 0))
    .slice(0, NB_COMMANDES);

  return (
    <div>
      <EnTetePage
        titre="Usine à contenu"
        sousTitre="Ce que l'Usine prépare pour vous, et ses dernières commandes."
        actions={
          adresse ? (
            <a href={adresse} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-orange px-5 text-sm font-semibold text-sur-orange hover:bg-orange-vif">
              Ouvrir l&apos;Usine ↗
            </a>
          ) : undefined
        }
      />
      <div className="space-y-6">
        <Carte>
          <h2 className="text-lg text-texte">État de la porte</h2>
          <p className="mt-1 text-[15px] text-texte-doux">{active ? "Usine allumée : le Studio et l'Usine se parlent." : "Usine éteinte : le Studio ne l'interroge pas."}</p>
        </Carte>
        <Carte>
          <AutonomieUsine vue={autonomie} />
        </Carte>
        <Carte>
          <h2 className="text-lg text-texte">Dernières commandes reçues de l&apos;Usine</h2>
          {commandes.length === 0 ? (
            <p className="mt-2 text-[15px] text-texte-doux">Aucune commande reçue pour le moment.</p>
          ) : (
            <ul className="mt-3 divide-y divide-trait">
              {commandes.map((c) => {
                const reseaux = Object.keys(c.heuresParReseau ?? {}).map((r) => RESEAUX[r] ?? r).join(", ") || "Réseau à choisir";
                const format = c.story ? "Story" : c.videoId ? "Vidéo" : c.visuelId ? "Visuel" : "Texte";
                return (
                  <li key={c.id} data-commande={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[15px]">
                    <span className="text-texte">
                      {c.jourVise} · {reseaux} · {format} · {STATUTS[c.statut] ?? c.statut}
                    </span>
                    <Link href={`/calendrier?vue=jour&date=${c.jourVise}&ouvrir=${encodeURIComponent(c.id)}`} className="text-sm font-semibold text-orange-vif hover:underline">
                      Voir au calendrier
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Carte>
      </div>
    </div>
  );
}
