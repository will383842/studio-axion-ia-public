/** Aperçu commun du chat (S-14-c3, pièce A) : ce qui change, ce que ça coûte, « Voici ce que je vais faire ». Aucun montant, aucun appel. */

export interface ApercuCommunRecu {
  ceQuiChange: string;
  cout: { famille: string; phrases: string[] };
  resume: string[];
  instant: string | null;
  appliquable: boolean;
}

/** « À 0:12 : » pour 12,4 s ; chaîne vide si la valeur n'est pas une durée valide. */
export function prefixeInstant(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "";
  const s = Math.floor(sec);
  return `À ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} : `;
}

export function BlocApercuCommun({ commun }: { commun: ApercuCommunRecu }) {
  return (
    <div className="w-full space-y-2">
      <div aria-label="Ce qui change">
        <p className="text-sm">{commun.ceQuiChange}</p>
        {commun.instant !== null ? <p className="text-sm text-texte-doux">{commun.instant}</p> : null}
      </div>
      <div aria-label="Ce que ça coûte">
        {commun.cout.phrases.map((phrase, i) => (
          <p key={i} className="text-sm text-texte-doux">
            {phrase}
          </p>
        ))}
      </div>
      {commun.resume.length > 0 ? (
        <div aria-label="Voici ce que je vais faire">
          {commun.resume.map((phrase, i) => (
            <p key={i} className="text-sm">
              {phrase}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
