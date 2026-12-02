import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, ReactNode } from "react";
import { toast } from "@/hooks/use-toast";
import { loadCatalogProducts, type CatalogProduct as Product } from "@/lib/products";
import { readMigratedItem } from "@/lib/storageMigration";

export type CartItem = { product: Product; quantity: number };

type CartContextValue = {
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

const CartContext = createContext<CartContextValue | undefined>(undefined);
const STORAGE_KEY = "gostodumatu:cart";
const LEGACY_KEY = "gostodomato:cart"; // chave antiga, mantida só para migrar os dados

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(() => {
    try {
      const raw = readMigratedItem(STORAGE_KEY, LEGACY_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [isOpen, setIsOpen] = useState(false);

  const [catalogState, setCatalogState] = useState<CartContextValue["catalogState"]>("loading");
  const latestItems = useRef(items);
  const revision = useRef(0);
  useLayoutEffect(() => { latestItems.current = items; }, [items]);

  const refreshCart = useCallback(async () => {
    const request = ++revision.current;
    const ids = new Set(latestItems.current.map(item => item.product.id));
    setCatalogState("loading");
    try {
      const products = ids.size ? await loadCatalogProducts(undefined, [...ids]) : [];
      if (request !== revision.current) return;
      const available = new Map(products.filter(p => p.checkoutStatus === "available" && p.inStock).map(p => [p.id, p]));
      const removed = latestItems.current.filter(item => ids.has(item.product.id) && !available.has(item.product.id));
      setItems(current => current.flatMap(item => {
        if (!ids.has(item.product.id)) return [item];
        const product = available.get(item.product.id);
        return product ? [{ product, quantity: item.quantity }] : [];
      }));
      setCatalogState("ready");
      if (removed.length) toast({ title: "Produtos indisponíveis removidos do carrinho", description: removed.map(item => item.product.name).join(", ") });
    } catch {
      if (request === revision.current) setCatalogState("error");
    }
  }, []);

  useEffect(() => {
    if (isOpen) void refreshCart();
  }, [isOpen, refreshCart]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  }, [items]);

  const addItem = (product: Product) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const removeItem = (id: string) =>
    setItems((prev) => prev.filter((i) => i.product.id !== id));

  const updateQuantity = (id: string, qty: number) => {
    if (qty <= 0) return removeItem(id);
    setItems((prev) =>
      prev.map((i) => (i.product.id === id ? { ...i, quantity: qty } : i))
    );
  };

  const clear = () => setItems([]);

  const total = items.reduce((s, i) => s + i.product.price * i.quantity, 0);
  const count = items.reduce((s, i) => s + i.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        items,
        isOpen,
        openCart: () => {
          if (!isOpen) setCatalogState("loading");
          setIsOpen(true);
        },
        catalogState,
        refreshCart,
        closeCart: () => setIsOpen(false),
        addItem,
        removeItem,
        updateQuantity,
        clear,
        total,
        count,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
}
