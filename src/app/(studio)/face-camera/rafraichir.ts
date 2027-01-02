/** Écrans à rafraîchir quand une vidéo face caméra change : « Vidéos » et le parcours « Face caméra ». */
import { revalidatePath } from "next/cache";

export function rafraichirFaceCamera(videoId?: string): void {
  for (const liste of ["/videos", "/face-camera"]) {
    revalidatePath(liste);
    if (videoId) revalidatePath(`${liste}/${videoId}`);
  }
}
