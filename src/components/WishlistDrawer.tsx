import { useEffect, useState } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import { Heart, ShoppingCart, Trash2 } from "lucide-react";
import { useWishlist } from "@/context/useWishlist";
import { useCart } from "@/context/useCart";
import { fetchCatalogProducts, formatPrice } from "@/lib/products";
import { isPurchasable } from "@/lib/productAvailability";
import { useToast } from "@/hooks/use-toast";
import type { Product as WishlistProduct } from "@/context/useWishlist";
import type { CatalogProduct } from "@/lib/products";

const WishlistDrawer = () => {
  const { wishlist, isOpen, closeWishlist, removeItem } = useWishlist();
  const { addItem, openCart } = useCart();
  const { toast } = useToast();
  // Disponibilidade atual vinda do catálogo (a cópia salva no favorito pode estar velha nos dois sentidos).
  // "failed": consulta falhou, volta ao comportamento antigo (permite adicionar; o carrinho revalida ao abrir).
  const [live, setLive] = useState<Map<string, CatalogProduct> | "loading" | "failed">("loading");
  const ids = wishlist.map((p) => p.id).join(",");

  useEffect(() => {
    if (!isOpen || !ids) return;
    let active = true;
    setLive("loading");
    fetchCatalogProducts(undefined, ids.split(","))
      .then((products) => { if (active) setLive(new Map(products.map((p) => [p.id, p]))); })
      .catch(() => { if (active) setLive("failed"); });
    return () => { active = false; };
  }, [isOpen, ids]);

  const toCatalogProduct = (product: WishlistProduct): CatalogProduct => ({
      ...product,
      image: Array.isArray(product.image) ? product.image : product.image ? [product.image] : [],
      category: product.category ?? "",
      description: product.description ?? "",
      inStock: product.inStock ?? false,
      checkoutStatus: product.checkoutStatus ?? "draft",
  });

  const current = (product: WishlistProduct) => (live instanceof Map ? live.get(product.id) : undefined);
  const availability = (product: WishlistProduct): "loading" | "available" | "unavailable" => {
    if (live === "loading") return "loading";
    if (live === "failed") return "available";
    const fresh = current(product);
    return fresh && isPurchasable(fresh) ? "available" : "unavailable";
  };

  const handleAddToCart = (product: WishlistProduct) => {
    addItem(current(product) ?? toCatalogProduct(product));
    toast({ title: "Adicionado ao carrinho", description: product.name });
    // Troca de gaveta em vez de empilhar duas
    closeWishlist();
    openCart();
  };

  return (
    <Sheet open={isOpen} onOpenChange={(o) => !o && closeWishlist()}>
      <SheetContent className="flex w-full flex-col sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="font-artisan text-2xl">Seus favoritos</SheetTitle>
        </SheetHeader>

        <div className="flex-1 space-y-4 overflow-y-auto py-6">
          {wishlist.length === 0 ? (
            <div className="flex flex-col items-center gap-4 py-12 text-center">
              <Heart className="h-10 w-10 text-muted-foreground" />
              <p className="text-muted-foreground">Você ainda não favoritou nenhum produto.</p>
              <Button asChild variant="outline" onClick={closeWishlist}>
                <Link to="/produtos">Ver produtos</Link>
              </Button>
            </div>
          ) : (
            wishlist.map((product) => (
              <div key={product.id} className="flex items-center gap-3 border-b border-border pb-4">
                <img
                  src={(Array.isArray(product.image) ? product.image[0] : product.image) || "/placeholder.svg"}
                  alt={product.name}
                  className="h-20 w-20 rounded-md bg-muted object-cover"
                />
                <div className="min-w-0 flex-1">
                  <h4 className="truncate text-sm font-medium">{product.name}</h4>
                  <p className="font-semibold text-primary-text">{formatPrice(product.price)}</p>
                  <div className="mt-2 flex items-center gap-2">
                                        {availability(product) !== "unavailable" ? (
                      <Button size="sm" variant="outline" className="h-10" disabled={availability(product) === "loading"} onClick={() => handleAddToCart(product)}>
                        <ShoppingCart className="h-4 w-4" />
                        {availability(product) === "loading" ? "Verificando…" : "Adicionar ao carrinho"}
                      </Button>
                    ) : (
                      <span className="text-sm text-muted-foreground">Indisponível no momento</span>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      className="ml-auto text-destructive"
                      aria-label={`Remover ${product.name} dos favoritos`}
                      onClick={() => removeItem(product.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default WishlistDrawer;
