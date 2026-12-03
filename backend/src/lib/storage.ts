// Almacenamiento de objetos compatible con S3 (Cloudflare R2, Supabase Storage, Amazon S3...).
// En la base solo se guarda la URL pública que devuelve publicUrl().
import { DeleteObjectsCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

interface StorageConfig {
  bucket: string;
  publicUrl: string;
  client: S3Client;
}

let cached: StorageConfig | null | undefined;

function readConfig(): StorageConfig | null {
  if (cached !== undefined) return cached;
  const endpoint = process.env.STORAGE_ENDPOINT?.trim();
  const bucket = process.env.STORAGE_BUCKET?.trim();
  const accessKeyId = process.env.STORAGE_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.STORAGE_SECRET_ACCESS_KEY?.trim();
  const publicUrl = process.env.STORAGE_PUBLIC_URL?.trim().replace(/\/+$/, "");
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey || !publicUrl) {
    cached = null;
    return cached;
  }
  cached = {
    bucket,
    publicUrl,
    client: new S3Client({
      endpoint,
      region: process.env.STORAGE_REGION?.trim() || "auto",
      credentials: { accessKeyId, secretAccessKey },
      // R2 y Supabase usan rutas tipo endpoint/bucket/key.
      forcePathStyle: true,
    }),
  };
  return cached;
}

export function isStorageConfigured(): boolean {
  return readConfig() !== null;
}

export async function uploadObject(key: string, body: Buffer, contentType: string): Promise<string> {
  const config = readConfig();
  if (!config) throw new Error("El almacenamiento de imágenes no está configurado");
  await config.client.send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      // El nombre lleva el hash del contenido: nunca cambia, así que se cachea por un año.
      CacheControl: "public, max-age=31536000, immutable",
    }),
  );
  return `${config.publicUrl}/${key}`;
}

// Borra solo URLs de nuestro propio bucket. Un fallo no corta la operación principal.
export async function deleteObjects(urls: (string | null | undefined)[]): Promise<void> {
  const config = readConfig();
  if (!config) return;
  const prefix = `${config.publicUrl}/`;
  const keys = urls.filter((url): url is string => typeof url === "string" && url.startsWith(prefix)).map((url) => url.slice(prefix.length));
  if (keys.length === 0) return;
  try {
    await config.client.send(new DeleteObjectsCommand({ Bucket: config.bucket, Delete: { Objects: keys.map((Key) => ({ Key })) } }));
  } catch (error) {
    console.error("[storage] no se pudieron borrar las imágenes viejas:", error);
  }
}
