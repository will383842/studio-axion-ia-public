"use client";

/** X-25b : `CarteImageInternet` branchée sur ses actions. Le moment demandé est l'instant du lecteur. */
import { useEffect, useState } from "react";
import { imagesDeLaVideoAction, poserImageAction, repondreImageAction } from "@/app/(studio)/face-camera/actions-images";
import { lireTemps } from "@/components/videos/tempsLecture";
import type { VueImageInternet } from "@/services/images-internet";
import { CarteImageInternet, type ProprietesCarteImageInternet } from "./CarteImageInternet";

const RELECTURE_MS = 5000;

/** 0 = lecteur jamais avancé : aucun instant n'est envoyé, la réponse demande « Où ? ». */
function instantDuLecteur(): number | undefined {
  const t = lireTemps();
  return t > 0 ? t : undefined;
}

export function CarteImageInternetLie({ videoId, initiales, dans }: { videoId: string; initiales: VueImageInternet[]; dans: string[] }) {
  const [images, setImages] = useState(initiales);
  const [erreur, setErreur] = useState<ProprietesCarteImageInternet["erreur"]>();
  const [phrase, setPhrase] = useState<string>();
  const enControle = images.some((i) => i.etat === "controle");

  useEffect(() => {
    if (!enControle) return;
    const minuterie = setInterval(() => {
      void imagesDeLaVideoAction(videoId)
        .then((r) => r.ok && setImages(r.donnees))
        .catch(() => undefined);
    }, RELECTURE_MS);
    return () => clearInterval(minuterie);
  }, [videoId, enControle]);

  async function repondre(imageId: string, reponse: "oui" | "non") {
    setErreur(undefined);
    setPhrase(undefined);
    const r = await repondreImageAction(videoId, imageId, reponse, instantDuLecteur()).catch(() => null);
    if (!r?.ok) return setErreur({ imageId, message: r?.message ?? "La connexion a coupé.", reponse });
    setImages(r.donnees);
    setPhrase(r.phrase);
  }

  async function poser(imageId: string) {
    setErreur(undefined);
    const r = await poserImageAction(videoId, imageId, instantDuLecteur()).catch(() => null);
    setPhrase(r?.ok ? r.donnees : (r?.message ?? "La connexion a coupé."));
  }

  return (
    <>
      <CarteImageInternet images={images} erreur={erreur} dans={dans} onRepondre={(id, reponse) => void repondre(id, reponse)} onPoser={(id) => void poser(id)} />
      {phrase && (
        <p role="status" className="text-sm font-semibold text-(--charte-noir)">
          {phrase}
        </p>
      )}
    </>
  );
}
