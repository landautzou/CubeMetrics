import { OWN_FONT } from "../settings/look";
import { createGlass, type Glass } from "./glass";

export interface LookPlatform {
  dark: () => boolean;
  watchDark: (changed: () => void) => () => void;
  picture: (file: Blob) => Promise<Blob>;
  font: (file: Blob) => Promise<() => void>;
  show: (picture: Blob) => { url: string; release: () => void };
  glass: (canvas: HTMLCanvasElement, onReady: (ready: boolean) => void) => Glass | null;
}

const WIDEST = 2560;
const UNREADABLE_PICTURE = "this browser can't read it as a picture.";
const UNREADABLE_FONT = "this browser can't read it as a font.";

async function smallerPicture(file: Blob): Promise<Blob> {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error(UNREADABLE_PICTURE);
  });
  const scale = Math.min(1, WIDEST / Math.max(image.width, image.height));
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(image.width * scale)),
    Math.max(1, Math.round(image.height * scale)),
  );
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error(UNREADABLE_PICTURE);
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas.convertToBlob({ type: "image/jpeg", quality: 0.88 });
}

async function addFont(file: Blob): Promise<() => void> {
  const face = new FontFace(OWN_FONT, await file.arrayBuffer(), { weight: "100 900" });
  await face.load().catch(() => {
    throw new Error(UNREADABLE_FONT);
  });
  document.fonts.add(face);
  return () => void document.fonts.delete(face);
}

export function browserLook(): LookPlatform {
  const dark = window.matchMedia("(prefers-color-scheme: dark)");
  return {
    dark: () => dark.matches,
    watchDark: (changed) => {
      dark.addEventListener("change", changed);
      return () => dark.removeEventListener("change", changed);
    },
    picture: smallerPicture,
    font: addFont,
    glass: createGlass,
    show: (picture) => {
      const url = URL.createObjectURL(picture);
      return { url, release: () => URL.revokeObjectURL(url) };
    },
  };
}
