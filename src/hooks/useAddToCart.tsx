import { ToastAction } from "@/components/ui/toast";
import { useToast } from "@/hooks/use-toast";
import { useCart } from "@/context/useCart";
import type { CatalogProduct } from "@/lib/products";

// Não abre a gaveta a cada item: quem está montando o pedido continua navegando e abre o carrinho quando quiser
export function useAddToCart() {
  const { addItem, openCart } = useCart();
  const { toast } = useToast();
  return (product: CatalogProduct) => {
    addItem(product);
    toast({
      title: "Adicionado ao carrinho",
      description: product.name,
      action: <ToastAction altText="Ver carrinho" onClick={openCart}>Ver carrinho</ToastAction>,
    });
  };
}
