import "@/components/calendrier/racine-terracotta.css";

/** Racine du calendrier : tout ce qui s'y affiche (fenêtres et tiroirs natifs compris) lit l'accent terracotta. */
export default function LayoutCalendrier({ children }: { children: React.ReactNode }) {
  return <div className="calendrier-accent">{children}</div>;
}
