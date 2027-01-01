/** X-18b : la ligne des réglages sur la garde des prises. Aucun geste ici : elle dit ce qui est réglé. */
export function GardePrises({ jours, reel }: { jours: number | null; reel: boolean }) {
  if (jours === null) return <p className="text-[15px] text-texte">Prises gardées sans limite</p>;
  return (
    <p className="text-[15px] text-texte">
      Question posée après {jours} jours. Rien n&apos;est effacé sans votre oui.
      {!reel && <span className="block text-sm text-texte-doux">Essai à blanc</span>}
    </p>
  );
}
