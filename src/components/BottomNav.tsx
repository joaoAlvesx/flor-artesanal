import { Link, useLocation } from "react-router-dom";
import { Heart, Home, ShoppingBag, ShoppingCart, UserRound } from "lucide-react";
import { useCart } from "@/context/useCart";
import { useWishlist } from "@/context/useWishlist";
import { useAuth } from "@/context/useAuth";
import { cn } from "@/lib/utils";

// Telas com ação própria no rodapé ou fora da loja
const HIDDEN_ON = ["/admin", "/checkout", "/produto/"];

const itemClass = "relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium";

const Badge = ({ count }: { count: number }) =>
  count > 0 ? (
    <span className="absolute top-1 left-1/2 ml-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
      {count}
    </span>
  ) : null;

const BottomNav = () => {
  const { pathname } = useLocation();
  const { count, openCart } = useCart();
  const { wishlist, openWishlist } = useWishlist();
  const { user } = useAuth();

  if (HIDDEN_ON.some((p) => pathname.startsWith(p))) return null;

  const active = (on: boolean) => (on ? "text-primary-text" : "text-muted-foreground");
  const accountPath = user ? "/minha-conta" : "/entrar";

  return (
    <>
      <div className="h-16 md:hidden" aria-hidden />
      <nav
        aria-label="Navegação principal"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <div className="flex h-16">
          <Link to="/" onClick={() => window.scrollTo({ top: 0 })} className={cn(itemClass, active(pathname === "/"))}>
            <Home className="h-5 w-5" />
            Início
          </Link>
          <Link to="/produtos" className={cn(itemClass, active(pathname === "/produtos"))}>
            <ShoppingBag className="h-5 w-5" />
            Produtos
          </Link>
          <button type="button" onClick={openWishlist} className={cn(itemClass, "text-muted-foreground")}>
            <Heart className="h-5 w-5" />
            Favoritos
            <Badge count={wishlist.length} />
          </button>
          <button type="button" onClick={openCart} className={cn(itemClass, "text-muted-foreground")}>
            <ShoppingCart className="h-5 w-5" />
            Carrinho
            <Badge count={count} />
          </button>
          <Link to={accountPath} className={cn(itemClass, active(pathname.startsWith("/minha-conta") || pathname === "/entrar"))}>
            <UserRound className="h-5 w-5" />
            Conta
          </Link>
        </div>
      </nav>
    </>
  );
};

export default BottomNav;
