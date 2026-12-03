import { supabase } from "@/integrations/supabase/client";
import type { Tables, TablesInsert } from "@/integrations/supabase/types";
import { deleteCatalogImages } from "@/lib/storage";

export { supabase };

export type ProductCheckoutStatus = "draft" | "available" | "paused";

export type Product = {
  id: string;
  name: string;
  price: number;
  originalPrice?: number;
  image: string[];
  category: string;
  description: string;
  isNew?: boolean;
  producerId?: string;
  stockQuantity: number;
  weightGrams?: number;
  heightCm?: number;
  widthCm?: number;
  lengthCm?: number;
  checkoutStatus: ProductCheckoutStatus;
};

export type CatalogProduct = Omit<Product, "stockQuantity" | "weightGrams" | "heightCm" | "widthCm" | "lengthCm"> & { inStock: boolean; averageRating?: number | null; reviewCount?: number };

function catalogQuery(producerId?: string, productIds?: string[]) {
  let query = supabase.from("catalog_products").select("*");
  if (producerId) query = query.eq("producer_id", producerId);
  if (productIds) query = query.in("id", productIds);
  return query;
}

type CatalogRow = Tables<"catalog_products">;

function toCatalogProduct(product: CatalogRow): CatalogProduct {
  return {
    id: product.id, name: product.name, price: Number(product.price),
    originalPrice: product.original_price == null ? undefined : Number(product.original_price),
    description: product.description ?? "", image: normalizeImages(product.image), category: product.category,
    producerId: product.producer_id ?? undefined, checkoutStatus: product.checkout_status,
    isNew: product.is_new, inStock: product.in_stock,
    averageRating: product.average_rating, reviewCount: product.review_count ?? 0,
  };
}

export async function loadCatalogProducts(producerId?: string, productIds?: string[]): Promise<CatalogProduct[]> {
  const { data, error } = await catalogQuery(producerId, productIds);
  if (error) {
    if (productIds) throw error;
    console.error("Erro ao carregar a vitrine.");
    return [];
  }
  return data.map(toCatalogProduct);
}

// Igual a loadCatalogProducts, mas sempre lança o erro: a vitrine usa para não mostrar "nenhum produto" quando a consulta falhou
export async function fetchCatalogProducts(producerId?: string, productIds?: string[]): Promise<CatalogProduct[]> {
  const { data, error } = await catalogQuery(producerId, productIds);
  if (error) throw error;
  return data.map(toCatalogProduct);
}

function normalizeImages(value: string[]): string[] {
  return value.filter((item) => typeof item === "string");
}

export async function loadProducts(producerId?: string, productIds?: string[]): Promise<Product[]> {
  try {
    let query = supabase.from("products").select("*").order("created_at", { ascending: false });
    if (productIds) query = query.in("id", productIds);
    if (producerId) query = query.eq("producer_id", producerId);

    const { data, error } = await query;
    if (error) throw error;

    return (data ?? []).map((product) => ({
      id: product.id,
      name: product.name,
      price: Number(product.price),
      originalPrice: product.original_price == null ? undefined : Number(product.original_price),
      image: normalizeImages(product.image),
      category: product.category,
      description: product.description ?? "",
      isNew: product.is_new,
      producerId: product.producer_id ?? undefined,
      stockQuantity: product.stock_quantity,
      weightGrams: product.weight_grams ?? undefined,
      heightCm: product.height_cm == null ? undefined : Number(product.height_cm),
      widthCm: product.width_cm == null ? undefined : Number(product.width_cm),
      lengthCm: product.length_cm == null ? undefined : Number(product.length_cm),
      checkoutStatus: product.checkout_status,
    }));
  } catch (error) {
    if (productIds) throw error;
    console.error("Erro ao carregar produtos do Supabase.");
    return [];
  }
}

export async function saveProducts(product: Product): Promise<boolean | "invalid-image"> {
  try {
    const databaseData = {
      id: product.id,
      name: product.name,
      price: product.price,
      original_price: product.originalPrice ?? null,
      image: product.image,
      category: product.category,
      description: product.description,
      is_new: product.isNew ?? false,
      producer_id: product.producerId ?? null,
      stock_quantity: product.stockQuantity,
      weight_grams: product.weightGrams ?? null,
      height_cm: product.heightCm ?? null,
      width_cm: product.widthCm ?? null,
      length_cm: product.lengthCm ?? null,
      checkout_status: product.checkoutStatus,
    } satisfies TablesInsert<"products">;

    const { error } = await supabase.from("products").upsert(databaseData, { onConflict: "id" });
    if (error?.message === "EXTERNAL_IMAGE_NOT_ALLOWED") return "invalid-image";
    if (error) throw error;

    window.dispatchEvent(new Event("products:updated"));
    return true;
  } catch (error) {
    console.error("Erro ao salvar produto no Supabase.");
    return false;
  }
}

export async function deleteProductFromDatabase(id: string): Promise<boolean> {
  try {
    const { data: product, error: readError } = await supabase
      .from("products")
      .select("image")
      .eq("id", id)
      .single();
    if (readError) throw readError;

    const { error } = await supabase.from("products").delete().eq("id", id);
    if (error) throw error;

    try {
      await deleteCatalogImages(normalizeImages(product.image), { productId: id });
    } catch (storageError) {
      console.error("Produto removido, mas houve falha ao limpar suas imagens.");
    }

    window.dispatchEvent(new Event("products:updated"));
    return true;
  } catch (error) {
    console.error("Erro ao deletar produto do Supabase.");
    return false;
  }
}

export function formatPrice(value: number) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
