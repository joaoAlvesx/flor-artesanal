import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetFooter } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Minus, Plus, Trash2, CreditCard, ShoppingCart } from "lucide-react";
import { useCart } from "@/context/useCart";
import { formatPrice } from "@/lib/products";
import { Link, useNavigate } from "react-router-dom";

const CartDrawer = () => {
  const { items, isOpen, closeCart, updateQuantity, removeItem, total, clear, catalogState, refreshCart } = useCart();
  const navigate = useNavigate();

  const goToCheckout = () => {
    if (items.length === 0) return;
    closeCart();
    navigate("/checkout");
  };

  return (
    <Sheet open={isOpen} onOpenChange={(o) => !o && closeCart()}>
      <SheetContent className="flex flex-col w-full sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="font-artisan text-2xl">Seu carrinho</SheetTitle>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto py-6 space-y-4">
          {catalogState === "loading" ? (
            <p role="status" className="py-12 text-center text-muted-foreground">Atualizando seu carrinho…</p>
          ) : catalogState === "error" ? (
            <div role="alert" className="flex flex-col items-center gap-3 py-12 text-center"><p>Não foi possível atualizar o carrinho.</p><Button variant="outline" onClick={refreshCart}>Tentar novamente</Button></div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-4 py-12 text-center">
              <ShoppingCart className="h-10 w-10 text-muted-foreground" />
              <p className="text-muted-foreground">Seu carrinho está vazio.</p>
              <Button asChild variant="outline" onClick={closeCart}>
                <Link to="/produtos">Ver produtos</Link>
              </Button>
            </div>
          ) : (
            items.map((item) => (
              <div key={item.product.id} className="flex gap-3 pb-4 border-b border-border">
                <img
                  src={item.product.image[0] || "/placeholder.svg"}
                  alt={item.product.name}
                  className="h-20 w-20 rounded-md bg-muted object-cover"
                />
                <div className="flex-1 min-w-0">
                  <h4 className="font-medium text-sm truncate">{item.product.name}</h4>
                  <p className="text-primary-text font-semibold">{formatPrice(item.product.price)}</p>
                  <div className="flex items-center gap-2 mt-2">
                    <Button
                      size="icon"
                      variant="outline"
                      aria-label={item.quantity === 1 ? `Remover ${item.product.name}` : `Diminuir quantidade de ${item.product.name}`}
                      onClick={() => updateQuantity(item.product.id, item.quantity - 1)}
                    >
                      <Minus className="h-4 w-4" />
                    </Button>
                    <span className="w-8 text-center text-sm font-medium" aria-live="polite">{item.quantity}</span>
                    <Button
                      size="icon"
                      variant="outline"
                      aria-label={`Aumentar quantidade de ${item.product.name}`}
                      onClick={() => updateQuantity(item.product.id, item.quantity + 1)}
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="ml-auto text-destructive"
                      aria-label={`Remover ${item.product.name} do carrinho`}
                      onClick={() => removeItem(item.product.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {catalogState === "ready" && items.length > 0 && (
          <SheetFooter className="flex-col gap-3 sm:flex-col">
            <div className="flex justify-between w-full text-lg font-semibold">
              <span>Total</span>
              <span className="text-primary-text">{formatPrice(total)}</span>
            </div>
            <Button
              onClick={goToCheckout}
              className="w-full bg-primary hover:bg-primary/90 text-primary-foreground"
              size="lg"
            >
              <CreditCard className="h-5 w-5 mr-2" />
              Ir para o checkout
            </Button>
            <Button variant="ghost" size="sm" onClick={clear} className="w-full">
              Limpar carrinho
            </Button>
            <p className="text-xs text-muted-foreground text-center">
              Frete e pagamento serão confirmados com segurança no checkout.
            </p>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  );
};

export default CartDrawer;
