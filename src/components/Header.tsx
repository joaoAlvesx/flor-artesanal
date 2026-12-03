import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ShoppingCart, Heart, LogIn, UserRound } from "lucide-react";
import { useCart } from "@/context/useCart";
import { useWishlist } from "@/context/useWishlist";
import { useAuth } from "@/context/useAuth";
import ThemeToggle from "@/components/ThemeToggle";
import logoHeader from "@/assets/logo.svg";

const navLinks = [
  { href: "/#produtores", label: "Produtores" },
  { href: "/produtos", label: "Produtos" },
  { href: "/#sobre", label: "Sobre Nós" },
];

const CountBadge = ({ count }: { count: number }) =>
  count > 0 ? (
    <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-primary-foreground animate-in zoom-in-50">
      {count}
    </span>
  ) : null;

// Celular: logo + tema (navegação fica na BottomNav). Desktop (md+): navegação e ações completas.
const Header = () => {
  const { count, openCart } = useCart();
  const { wishlist, openWishlist } = useWishlist();
  const { user } = useAuth();

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="relative mx-auto flex h-14 max-w-7xl items-center gap-2 px-4 md:h-16 lg:px-8">
        {/* No celular a marca fica centralizada; o botão de tema fica à direita */}
        <Link to="/" className="group absolute left-1/2 flex shrink-0 -translate-x-1/2 items-center gap-2 md:static md:translate-x-0">
          <img
            src={logoHeader}
            alt="Emblema Gostodumatu"
            className="h-9 w-auto object-contain transition-transform group-hover:scale-105 md:h-11"
          />
          <span className="whitespace-nowrap font-artisan text-xl font-bold text-foreground md:text-2xl">
            Gosto<span className="text-primary-text">dumatu</span>
          </span>
        </Link>

        <nav className="mx-auto hidden items-center gap-8 text-sm font-medium md:flex">
          {navLinks.map((link) => (
            <Link key={link.href} to={link.href} className="text-foreground/80 transition-colors hover:text-primary-text">
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-2 md:ml-0">
          <ThemeToggle />
          <div className="hidden items-center gap-2 md:flex">
            <Button asChild variant="outline" size="icon" aria-label={user ? "Abrir minha conta" : "Entrar"}>
              <Link to={user ? "/minha-conta" : "/entrar"}>
                {user ? <UserRound className="h-5 w-5" /> : <LogIn className="h-5 w-5" />}
              </Link>
            </Button>
            <Button variant="outline" size="icon" className="relative" onClick={openWishlist} aria-label="Abrir favoritos">
              <Heart className={`h-5 w-5 ${wishlist.length > 0 ? "fill-destructive text-destructive" : ""}`} />
              <CountBadge count={wishlist.length} />
            </Button>
            <Button variant="outline" size="icon" className="relative" onClick={openCart} aria-label="Abrir carrinho">
              <ShoppingCart className="h-5 w-5" />
              <CountBadge count={count} />
            </Button>
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;
