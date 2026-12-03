// Sem imports com "@/" para rodar em scripts/check-image-path.mjs.
const BUCKET = "catalog-images";

function storagePathFromPublicUrl(url: string): string | null {
  const marker = `/storage/v1/object/public/${BUCKET}/`;
  const markerIndex = url.indexOf(marker);
  if (markerIndex < 0) return null;
  try {
    return decodeURIComponent(url.slice(markerIndex + marker.length).split("?")[0]);
  } catch {
    return null; // "%" malformado
  }
}

export type ImageOwner = { producerId: string } | { productId: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// O endereço da imagem vem do banco e pode apontar para a foto de outro cadastro; quem apaga pode ser o
// super admin, que tem permissão em todo o bucket. Só apaga arquivos da pasta do próprio dono.
export function ownedImagePath(url: string, owner: ImageOwner): string | null {
  const path = storagePathFromPublicUrl(url);
  if (!path) return null;
  const parts = path.split("/");
  if (parts.some((part) => part === "" || part === "." || part === "..")) return null;
  if ("producerId" in owner) {
    return UUID.test(owner.producerId) && parts.length === 3 && parts[0] === "producers" && parts[1] === owner.producerId ? path : null;
  }
  return UUID.test(owner.productId) && parts.length === 4 && parts[0] === "products" && parts[2] === owner.productId ? path : null;
}

