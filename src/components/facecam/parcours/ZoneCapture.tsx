"use client";

/**
 * X-23d : « Ce qu'il faut regarder ». UN cadre, dessiné au doigt ou au clavier sur la copie DÉJÀ masquée. Il est
 * facultatif : sans cadre, toute la capture est montrée. Le cadre est orange et vide (ce qu'on cache est noir et plein).
 */
import { useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Bouton } from "@/components/ui/Bouton";
import type { Cadre01 } from "@/domaine/captures-facecam";
import { zoneAuClavier } from "./CapturesFacecam";

/** Un dixième de la largeur et de la hauteur de l'image. */
export const ZONE_MIN = 0.1;
/** En dessous, dans les deux sens : un simple toucher. */
const TOUCHER = 0.01;
const AU_MILIEU: Cadre01 = { x: 0.3, y: 0.35, l: 0.4, h: 0.3 };

const borne = (v: number) => Math.min(1, Math.max(0, v));

/** Agrandi jusqu'au minimum, sans sortir de l'image. */
function auMinimum(z: Cadre01): Cadre01 {
  const l = Math.max(ZONE_MIN, z.l);
  const h = Math.max(ZONE_MIN, z.h);
  return { x: Math.min(z.x, 1 - l), y: Math.min(z.y, 1 - h), l, h };
}

export function ZoneCapture({ adresse, zone, onZone }: { adresse: string; zone: Cadre01 | null; onZone: (z: Cadre01 | null) => void }): ReactNode {
  const depart = useRef<{ x: number; y: number } | null>(null);
  const point = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: borne((e.clientX - r.left) / r.width), y: borne((e.clientY - r.top) / r.height) };
  };
  const lacher = (e: PointerEvent<HTMLDivElement>) => {
    const d = depart.current;
    depart.current = null;
    if (!d) return;
    const f = point(e);
    const z = { x: Math.min(d.x, f.x), y: Math.min(d.y, f.y), l: Math.abs(f.x - d.x), h: Math.abs(f.y - d.y) };
    if (z.l >= TOUCHER || z.h >= TOUCHER) onZone(auMinimum(z));
  };
  const clavier = (e: KeyboardEvent) => {
    if (!zone || !e.key.startsWith("Arrow")) return;
    e.preventDefault();
    onZone(auMinimum(zoneAuClavier(zone, e.key, e.shiftKey)));
  };
  const pourcent = (v: number) => `${(v * 100).toFixed(2)}%`;

  return (
    <div className="space-y-3">
      <p className="text-sm text-charte-noir">Ce qu&apos;il faut regarder (facultatif) : glissez le doigt autour.</p>
      <div className="relative w-full touch-none select-none overflow-hidden" onPointerDown={(e: PointerEvent<HTMLDivElement>) => { depart.current = point(e); e.currentTarget.setPointerCapture(e.pointerId); }} onPointerUp={lacher} onPointerCancel={() => { depart.current = null; }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={adresse} alt="La copie masquée, telle qu'elle sera envoyée" draggable={false} className="block w-full" />
        {zone ? (
          <div tabIndex={0} role="group" aria-label="Cadre de ce qu'il faut regarder : flèches pour déplacer, Majuscule et flèches pour agrandir" onKeyDown={clavier}
            className="absolute border-4 border-charte-orange shadow-[0_0_0_9999px_color-mix(in_srgb,var(--charte-noir)_35%,transparent)]" style={{ left: pourcent(zone.x), top: pourcent(zone.y), width: pourcent(zone.l), height: pourcent(zone.h) }} />
        ) : null}
      </div>
      <div className="flex flex-wrap gap-3">
        <Bouton variante="contour" onClick={() => onZone(AU_MILIEU)}>Cadre au milieu</Bouton>
        {zone ? <Bouton variante="discret" onClick={() => onZone(null)}>Montrer toute la capture</Bouton> : null}
      </div>
    </div>
  );
}
