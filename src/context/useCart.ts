import { createContext, useContext } from "react";
import type { CatalogProduct as Product } from "@/lib/products";

export type CartItem = { product: Product; quantity: number };

export type CartContextValue = {
  items: CartItem[];
  isOpen: boolean;
  openCart: () => void;
  catalogState: "loading" | "ready" | "error";
  refreshCart: () => Promise<void>;
  closeCart: () => void;
  addItem: (product: Product) => void;
  removeItem: (id: string) => void;
  updateQuantity: (id: string, qty: number) => void;
  clear: () => void;
  total: number;
  count: number;
};

export const CartContext = createContext<CartContextValue | undefined>(undefined);

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
}
