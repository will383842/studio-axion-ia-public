"use client";

/** X-19c : sous le lecteur, le trait de lecture et une marque orange par groupe de remarques. Seule à suivre la lecture. */
import { useEffect, useRef, useState } from "react";
import { allerAuTemps, useDureeLecture, useTempsLecture } from "@/components/videos/tempsLecture";
import { marques } from "@/domaine/marques-remarques";
import type { VueRemarque } from "@/services/remarques-facecam";

export const instant = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec) % 60).padStart(2, "0")}`;

export function BarreRetours({ remarques, onToucher }: { remarques: VueRemarque[]; onToucher: (ids: string[]) => void }) {
  const duree = useDureeLecture();
  const temps = useTempsLecture();
  const piste = useRef<HTMLDivElement>(null);
  const [largeur, setLargeur] = useState(390);
  const groupes = marques(remarques, duree, largeur);
  const visible = groupes.length > 0;
  useEffect(() => {
    const el = piste.current;
    if (!visible || !el || typeof ResizeObserver === "undefined") return;
    const suivre = new ResizeObserver(([e]) => setLargeur(e.contentRect.width));
    suivre.observe(el);
    return () => suivre.disconnect();
  }, [visible]);
  if (!visible) return null;
  return (
    <div className="rounded-carte bg-charte-ivoire px-[22px]">
      <div ref={piste} className="relative h-11">
        <span aria-hidden className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-charte-noir/20" />
        <span aria-hidden className="absolute top-1/2 h-4 w-0.5 -translate-y-1/2 bg-charte-noir" style={{ left: `${Math.min(100, (temps / duree) * 100)}%` }} />
        {groupes.map((g) => (
          <button
            key={g.ids[0]}
            type="button"
            aria-label={`${g.ids.length} remarque${g.ids.length > 1 ? "s" : ""} à ${instant(g.sec)}`}
            onClick={() => {
              allerAuTemps(g.sec);
              onToucher(g.ids);
            }}
            className="absolute top-0 flex h-11 w-11 -translate-x-1/2 items-center justify-center rounded-full focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-charte-orange"
            style={{ left: `${g.pct}%` }}
          >
            <span aria-hidden className="flex h-6 min-w-6 items-center justify-center rounded-full bg-charte-orange px-1 text-sm font-semibold text-sur-orange">
              {g.ids.length > 1 ? g.ids.length : ""}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
