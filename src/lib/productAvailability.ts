import type { CatalogProduct } from "@/lib/products";

// Mesma regra que o carrinho usa ao revalidar itens (CartContext.refreshCart)
export const isPurchasable = (p: CatalogProduct) => p.inStock && p.checkoutStatus === "available";
