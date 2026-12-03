// Achica la tapa en el navegador antes de subirla: una foto de celular de 4 MB
// queda en ~100-200 KB, así la subida es rápida. El servidor la vuelve a procesar
// (recorte 2:3, WebP y miniatura), así que esto solo acelera la carga.
export const COVER_ACCEPT = "image/jpeg,image/png,image/webp,image/avif";
const ALLOWED = COVER_ACCEPT.split(",");
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_SIDE = 1200;

export class CoverFileError extends Error {}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

export async function compressCover(file: File): Promise<File> {
  if (!ALLOWED.includes(file.type)) throw new CoverFileError("La tapa tiene que ser JPG, PNG, WebP o AVIF");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new CoverFileError("No se pudo leer la imagen");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    return checkSize(file);
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  // Safari viejo no exporta WebP: en ese caso usa JPEG.
  const blob = (await toBlob(canvas, "image/webp", 0.85)) ?? (await toBlob(canvas, "image/jpeg", 0.85));
  if (!blob || blob.size >= file.size) return checkSize(file);
  const name = file.name.replace(/\.[^.]+$/, "") + (blob.type === "image/webp" ? ".webp" : ".jpg");
  return new File([blob], name, { type: blob.type });
}

function checkSize(file: File): File {
  if (file.size > MAX_BYTES) throw new CoverFileError("La imagen no puede superar 5 MB");
  return file;
}
