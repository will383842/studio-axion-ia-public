import { Squelette } from "@/components/ui/Squelette";

/** Chargement de la page Usine à contenu : le mot est visible, les blocs se dessinent en gris. */
export default function ChargementUsine() {
  return (
    <div role="status" data-etat="chargement" className="space-y-4">
      <p className="text-[13px] font-bold text-texte-doux">Chargement de l&apos;Usine à contenu…</p>
      <Squelette className="h-16 w-full rounded-carte" />
      <Squelette className="h-40 w-full rounded-carte" />
      <Squelette className="h-56 w-full rounded-carte" />
    </div>
  );
}
