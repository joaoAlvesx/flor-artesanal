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

// Versão atual direto da tabela (o painel pode estar com a lista desatualizada); null = excluído ou sem acesso
export async function fetchProducerById(id: string): Promise<Producer | null> {
  const { data, error } = await supabase.from("producers").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? toProducer(data) : null;
}

export type ProfileChanges = Partial<Pick<Producer, "name" | "bio" | "location" | "image">>;

/**
 * Grava só os campos alterados. Se a foto mudou, só grava se a foto no banco ainda for `expectedImage`
 * (a que o formulário leu): outra pessoa pode ter trocado a foto no meio tempo e a antiga já foi apagada.
 */
export async function updateProducerProfile(
  id: string,
  changes: ProfileChanges,
  expectedImage?: string,
): Promise<"ok" | "conflict" | "invalid-image" | "error"> {
  try {
    const payload: TablesUpdate<"producers"> = {};
    if (changes.name !== undefined) payload.name = changes.name;
    if (changes.bio !== undefined) payload.bio = changes.bio || null;
    if (changes.location !== undefined) payload.location = changes.location || null;
    if (changes.image !== undefined) payload.image = changes.image || null;
    if (!Object.keys(payload).length) return "ok";

    let query = supabase.from("producers").update(payload).eq("id", id);
    if (changes.image !== undefined) query = expectedImage ? query.eq("image", expectedImage) : query.is("image", null);
    const { data, error } = await query.select("id");
    if (error?.message === "EXTERNAL_IMAGE_NOT_ALLOWED") return "invalid-image";
    if (error) throw error;
    if (!data?.length) return "conflict";

    window.dispatchEvent(new Event("producers:updated"));
    return "ok";
  } catch {
    console.error("Erro ao salvar produtor.");
    return "error";
  }
}

// "in-use": o banco recusou por vínculo (produtos, pedidos, remessas — on delete restrict)
export async function deleteProducer(id: string): Promise<"ok" | "in-use" | "not-found" | "error"> {
  try {
    // A foto vem da própria linha excluída (não de uma leitura anterior, que pode estar desatualizada)
    const { data, error } = await supabase.from("producers").delete().eq("id", id).select("image");
    if (error?.code === "23503") return "in-use";
    if (error) throw error;
    if (!data?.length) return "not-found";

    const image = data[0].image;
    if (image) {
      try {
        await deleteCatalogImages([image], { producerId: id });
      } catch {
        console.error("Produtor removido, mas houve falha ao limpar sua imagem.");
      }
    }

    window.dispatchEvent(new Event("producers:updated"));
    return "ok";
  } catch {
    console.error("Erro ao deletar produtor.");
    return "error";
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
