// Comprime la tapa de un libro antes de subirla: se recorta a 2:3, se pasa a WebP
// sin metadatos (EXIF, GPS) y se generan dos tamaños.
// - full: 600×900, para el detalle del libro.
// - thumb: 160×240, para las tarjetas del catálogo (2× la medida en pantalla, nítida en celulares).
import { createHash } from "node:crypto";
import sharp from "sharp";

export const COVER_MAX_BYTES = 5 * 1024 * 1024;
export const COVER_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];

const FORMATS = new Set(["jpeg", "png", "webp", "avif", "heif"]);

export class CoverError extends Error {}

export interface ProcessedCover {
  full: Buffer;
  thumb: Buffer;
  hash: string;
}

async function render(input: Buffer, width: number, height: number, quality: number): Promise<Buffer> {
  return sharp(input, { limitInputPixels: 40_000_000 })
    .rotate() // respeta la orientación de la cámara antes de descartar el EXIF
    .resize(width, height, { fit: "cover", position: "attention", withoutEnlargement: false })
    .webp({ quality, effort: 5, smartSubsample: true })
    .toBuffer();
}

export async function processCover(input: Buffer): Promise<ProcessedCover> {
  let format: string | undefined;
  try {
    ({ format } = await sharp(input).metadata());
  } catch {
    throw new CoverError("El archivo no es una imagen válida");
  }
  if (!format || !FORMATS.has(format)) throw new CoverError("La tapa tiene que ser JPG, PNG, WebP o AVIF");

  const [full, thumb] = await Promise.all([render(input, 600, 900, 80), render(input, 160, 240, 72)]);
  const hash = createHash("sha256").update(full).digest("hex").slice(0, 16);
  return { full, thumb, hash };
}
