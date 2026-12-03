import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { optimizeImage } from "./storage";
import { ownsReviewPhoto } from "./reviewPhotos";

export type Review = Tables<"product_reviews">;
const bucket = supabase.storage.from("review-images");
export const reviewPhotoUrl = (path: string) => bucket.getPublicUrl(path).data.publicUrl;

export async function removePhotos(folder: string, photos: string[]) {
  const paths = photos.filter((path) => ownsReviewPhoto(folder, path));
  if (!paths.length) return;
  const { error } = await bucket.remove(paths);
  if (error) throw new Error("Não foi possível remover as fotos do armazenamento.");
}

export async function saveReview(
  itemId: string,
  folder: string,
  previous: Review | null,
  rating: number,
  comment: string,
  retained: string[],
  files: File[],
) {
  const uploaded: string[] = [];
  try {
    for (const file of files) {
      const path = folder + "/" + crypto.randomUUID() + ".webp";
      const { error } = await bucket.upload(path, await optimizeImage(file), { contentType: "image/webp" });
      if (error) throw new Error("Não foi possível enviar a foto.");
      uploaded.push(path);
    }
    const photos = [...retained, ...uploaded];
    const result = previous
      ? await supabase
          .from("product_reviews")
          .update({ rating, comment, photos })
          .eq("id", previous.id)
          .eq("revision", previous.revision)
          .select()
          .single()
      : await supabase
          .rpc("create_product_review", { target_item: itemId, stars: rating, body: comment, images: photos })
          .single();
    if (result.error) throw new Error("Não foi possível salvar. Reabra a avaliação para conferir a versão atual.");
    return result.data;
  } catch (error) {
    await removePhotos(folder, uploaded);
    throw error;
  }
}
