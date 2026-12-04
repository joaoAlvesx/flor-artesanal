import { ownedImagePath, type ImageOwner } from "./imagePath.ts";
export type { ImageOwner };
import { supabase } from "@/integrations/supabase/client";

const BUCKET = "catalog-images";
// A foto é reduzida para 1800 px antes do envio; o limite só barra arquivos absurdos (fotos de 48 MP do iPhone passam de 10 MB)
const MAX_SOURCE_BYTES = 25 * 1024 * 1024;
const MAX_DIMENSION = 1800;
const WEBP_QUALITY = 0.82;

export type PendingImage = { file: File; previewUrl: string };

export function validateImageFile(file: File): void {
  if (!file.type.startsWith("image/")) throw new Error("Formato não suportado. Envie uma imagem JPG ou PNG.");
  if (file.size > MAX_SOURCE_BYTES) throw new Error("Cada imagem deve ter no máximo 25 MB.");
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const source = URL.createObjectURL(file);
    image.onload = () => {
      URL.revokeObjectURL(source);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(source);
      reject(new Error("Formato não suportado. Envie uma imagem JPG ou PNG."));
    };
    image.src = source;
  });
}

export async function optimizeImage(file: File, limitMB: number) {
  validateImageFile(file);
  const image = await loadImage(file);
  const scale = Math.min(1, MAX_DIMENSION / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");
  if (!context) throw new Error("Seu navegador não conseguiu otimizar a imagem.");
  context.drawImage(image, 0, 0, width, height);

  const encode = (type: string, quality: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  let blob = await encode("image/webp", WEBP_QUALITY);
  let extension = "webp";
  if (blob?.type !== "image/webp") {
    // Alguns navegadores devolvem PNG quando o codificador solicitado não existe.
    blob = await encode("image/jpeg", 0.85);
    if (blob?.type !== "image/jpeg") throw new Error("Não foi possível converter a foto para JPEG.");
    extension = "jpg";
  }
  if (blob.size > limitMB * 1024 * 1024) {
    throw new Error(`A foto convertida ultrapassa ${limitMB} MB. Escolha uma imagem menor.`);
  }
  return { blob, extension };
}

async function uploadImage(file: File, folder: string): Promise<string> {
  const { blob, extension } = await optimizeImage(file, 5);
  const path = `${folder}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, {
    contentType: blob.type,
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw error;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

export async function uploadProductImages(
  files: File[],
  productId: string,
  producerId: string | null,
): Promise<string[]> {
  const ownerFolder = producerId ?? "admin";
  const uploaded: string[] = [];
  try {
    for (const file of files) {
      uploaded.push(
        await uploadImage(file, `products/${ownerFolder}/${productId}`),
      );
    }
    return uploaded;
  } catch (error) {
    try {
      await deleteCatalogImages(uploaded, { productId });
    } catch (cleanupError) {
      console.error("Não foi possível limpar uploads parciais.");
    }
    throw error;
  }
}

export function uploadProducerImage(file: File, producerId: string): Promise<string> {
  return uploadImage(file, `producers/${producerId}`);
}

export async function deleteCatalogImages(urls: string[], owner: ImageOwner): Promise<void> {
  const paths = urls.map((url) => ownedImagePath(url, owner)).filter((path): path is string => Boolean(path));
  if (!paths.length) return;
  const { error } = await supabase.storage.from(BUCKET).remove(paths);
  if (error) throw error;
}

// Limpeza de imagens que não podem bloquear a operação principal (ex.: foto antiga após trocar)
export async function cleanupCatalogImages(urls: string[], owner: ImageOwner): Promise<void> {
  try {
    await deleteCatalogImages(urls, owner);
  } catch {
    console.error("Não foi possível remover imagens antigas do Storage.");
  }
}
