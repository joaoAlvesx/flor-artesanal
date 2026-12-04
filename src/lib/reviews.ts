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

// Sobras de tentativas anteriores (falha ou janela fechada antes da limpeza) contam na cota de 6 arquivos
// por item: apaga o que a avaliação publicada não usa. Só arquivos com mais de 1 hora, para não apagar um
// envio em andamento em outra aba. Melhor esforço; não impede o salvamento.
const ORPHAN_AGE_MS = 60 * 60 * 1000;
async function removeOrphans(folder: string, keep: string[]) {
  try {
    const { data } = await bucket.list(folder, { limit: 100 });
    const cutoff = Date.now() - ORPHAN_AGE_MS;
    const orphans = (data ?? [])
      .filter((file) => file.created_at && Date.parse(file.created_at) < cutoff)
      .map((file) => folder + "/" + file.name)
      .filter((path) => !keep.includes(path));
    await removePhotos(folder, orphans);
  } catch {
    console.error("Não foi possível limpar fotos antigas da avaliação.");
  }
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
  if (files.length) await removeOrphans(folder, previous?.photos ?? []);
  try {
    for (const file of files) {
      const { blob, extension } = await optimizeImage(file, 3);
      const path = `${folder}/${crypto.randomUUID()}.${extension}`;
      const { error } = await bucket.upload(path, blob, { contentType: blob.type });
      if (error) {
        if (error.message.includes("REVIEW_PHOTO_LIMIT")) {
          throw new Error("O limite de fotos deste item foi atingido. Tente novamente mais tarde.");
        }
        throw new Error("Não foi possível enviar a foto. Verifique sua conexão e tente novamente.");
      }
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
