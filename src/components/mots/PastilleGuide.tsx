import type { PastilleGuide as Pastille } from "@/domaine/guides-pdf/pastille-guide";

/** Pastille d'état d'un guide : le texte dit l'état (jamais la couleur seule). Vert = prêt, orange = à revoir, neutre = en préparation. */
export function PastilleGuide({ pastille }: { pastille: Pastille }) {
  const base = "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold";
  if (pastille.etat === "pret")
    return (
      <span className="flex flex-col items-end gap-1" data-pastille="pret">
        <span className={`${base} border-sauge text-texte`}>
          <span aria-hidden="true" className="size-2 rounded-full bg-sauge" />
          {pastille.libelle}
        </span>
        {pastille.lien && (
          <a href={pastille.lien} target="_blank" rel="noopener noreferrer" className="text-xs underline text-texte-doux">
            Ouvrir le PDF
          </a>
        )}
      </span>
    );
  if (pastille.etat === "a_revoir")
    return (
      <span className="flex max-w-prose flex-col items-end gap-1" data-pastille="a_revoir">
        <span className={`${base} border-ambre text-texte`}>
          <span aria-hidden="true" className="size-2 rounded-full bg-ambre" />
          {pastille.libelle}
        </span>
        <ul className="list-disc pl-5 text-left text-xs text-texte-doux">
          {pastille.raisons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </span>
    );
  return (
    <span className={`${base} border-trait text-texte-doux`} data-pastille="preparation">
      <span aria-hidden="true" className="size-2 rounded-full bg-texte-faible" />
      {pastille.libelle}
    </span>
  );
}
