import { supabase } from "@/integrations/supabase/client";
import type { Tables, TablesUpdate } from "@/integrations/supabase/types";
import { deleteCatalogImages } from "@/lib/storage";

export type Producer = {
  id: string;
  name: string;
  slug: string;
  bio?: string;
  image?: string;
  location?: string;
  userId?: string;
};

export type CreateProducerInput = {
  name: string;
  email: string;
  password: string;
  location?: string;
  bio?: string;
};

function toProducer(producer: Tables<"catalog_producers"> & { user_id?: string | null }): Producer {
  return {
    id: producer.id,
    name: producer.name,
    slug: producer.slug,
    bio: producer.bio ?? "",
    image: producer.image ?? "",
    location: producer.location ?? "",
    userId: producer.user_id ?? undefined,
  };
}

export async function loadProducers(): Promise<Producer[]> {
  try {
    const { data, error } = await supabase.from("producers").select("*").order("name");
    if (error) throw error;
    return (data ?? []).map(toProducer);
  } catch (error) {
    console.error("Erro ao carregar produtores.");
    return [];
  }
}

export async function loadCatalogProducers(): Promise<Producer[]> {
  const { data, error } = await supabase.from("catalog_producers").select("*").order("name");
  if (error) {
    console.error("Erro ao carregar produtores da vitrine.");
    return [];
  }
  return data.map(toProducer);
}

// null = não existe (ou não está publicado); erro de rede/banco lança, para a página não dizer "não encontrado"
export async function fetchProducerBySlug(slug: string): Promise<Producer | null> {
  const { data, error } = await supabase.from("catalog_producers").select("*").eq("slug", slug).maybeSingle();
  if (error) throw error;
  return data ? toProducer(data) : null;
}

export async function loadProducerByUserId(userId: string): Promise<Producer | null> {
  try {
    const { data, error } = await supabase.from("producers").select("*").eq("user_id", userId).single();
    if (error) throw error;
    return toProducer(data);
  } catch (error) {
    console.error("Erro ao buscar loja do usuário logado.");
    return null;
  }
}

export async function createProducerWithAccount(
  input: CreateProducerInput,
): Promise<{ success: boolean; producer?: Producer; message?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke<{ producer: Tables<"producers"> }>(
      "create-producer",
      { body: input },
    );
    if (error) throw error;
    if (!data?.producer) throw new Error("A função não retornou o produtor criado.");

    window.dispatchEvent(new Event("producers:updated"));
    return { success: true, producer: toProducer(data.producer) };
  } catch (error) {
    console.error("Erro ao criar conta de produtor.");
    return {
      success: false,
      message: error instanceof Error ? error.message : "Falha ao cadastrar produtor",
    };
  }
}

export async function saveProducer(
  producer: Omit<Producer, "id"> & { id?: string },
): Promise<boolean | "invalid-image"> {
  try {
    const payload = {
      name: producer.name,
      slug: producer.slug || slugify(producer.name),
      bio: producer.bio ?? null,
      image: producer.image || null,
      location: producer.location ?? null,
    } satisfies TablesUpdate<"producers">;

    const query = producer.id
      ? supabase.from("producers").update(payload).eq("id", producer.id)
      : supabase.from("producers").insert(payload);
    const { error } = await query;
    if (error?.message === "EXTERNAL_IMAGE_NOT_ALLOWED") return "invalid-image";
    if (error) throw error;

    window.dispatchEvent(new Event("producers:updated"));
    return true;
  } catch (error) {
    console.error("Erro ao salvar produtor.");
    return false;
  }
}

export async function deleteProducer(id: string): Promise<boolean> {
  try {
    const { data: producer, error: readError } = await supabase
      .from("producers")
      .select("image")
      .eq("id", id)
      .single();
    if (readError) throw readError;

    const { error } = await supabase.from("producers").delete().eq("id", id);
    if (error) throw error;

    if (producer.image) {
      try {
        await deleteCatalogImages([producer.image]);
      } catch (storageError) {
        console.error("Produtor removido, mas houve falha ao limpar sua imagem.");
      }
    }

    window.dispatchEvent(new Event("producers:updated"));
    return true;
  } catch (error) {
    console.error("Erro ao deletar produtor.");
    return false;
  }
}

function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}
