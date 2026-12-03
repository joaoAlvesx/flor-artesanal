import { Link } from "react-router-dom";
import { Heart, ShoppingCart, Star, Store } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useCart } from "@/context/useCart";
import { useWishlist } from "@/context/useWishlist";
import { formatPrice, type CatalogProduct } from "@/lib/products";
import { isPurchasable } from "@/lib/productAvailability";
import type { Producer } from "@/lib/producers";

type Props = { product: CatalogProduct; producer?: Producer };

const ProductCard = ({ product, producer }: Props) => {
  const { toast } = useToast();
  const { addItem, openCart } = useCart();
  const { toggleWishlist, isInWishlist } = useWishlist();
  const isFav = isInWishlist(product.id);
  const href = `/produto/${encodeURIComponent(product.id)}`;

  const addToCart = () => {
    addItem(product);
    toast({ title: "Adicionado ao carrinho!", description: product.name });
    openCart();
  };

  const toggleFav = () => {
    toggleWishlist({ ...product, image: product.image[0] ?? "" });
    toast({ title: isFav ? "Removido dos favoritos" : "Salvo na lista de desejos!", description: product.name });
  };

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-lg border border-border bg-card transition-shadow hover:shadow-warm">
      <div className="relative overflow-hidden bg-muted">
        <img
          src={product.image[0] || "/placeholder.svg"}
          alt={product.name}
          loading="lazy"
          className="aspect-square w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        <div className="absolute left-2 top-2 flex flex-col items-start gap-1.5 md:left-3 md:top-3">
          {product.isNew && <Badge>Novo</Badge>}
          {product.category && <Badge variant="secondary" className="hidden sm:inline-flex">{product.category}</Badge>}
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="absolute right-2 top-2 z-20 h-9 w-9 rounded-full bg-background/80 hover:bg-background md:right-3 md:top-3"
          aria-label={isFav ? `Remover ${product.name} dos favoritos` : `Favoritar ${product.name}`}
          onClick={toggleFav}
        >
          <Heart className={`h-4 w-4 ${isFav ? "fill-destructive text-destructive" : "text-muted-foreground"}`} />
        </Button>
      </div>

      <div className="flex flex-1 flex-col gap-1.5 p-3 md:gap-2 md:p-5">
        {producer && (
          <Link
            to={`/produtor/${encodeURIComponent(producer.slug)}`}
            className="relative z-20 inline-flex max-w-full items-center gap-1 self-start rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary-text hover:underline md:px-2.5 md:py-1 md:text-xs"
          >
            <Store className="h-3 w-3 shrink-0" />
            <span className="truncate">{producer.name}</span>
          </Link>
        )}
        <div className="flex" aria-hidden>
          {[...Array(5)].map((_, i) => (
            <Star key={i} className="h-3 w-3 fill-primary text-primary md:h-4 md:w-4" />
          ))}
        </div>
        {/* O link cobre o card inteiro (after:inset-0); favoritos, produtor e carrinho ficam por cima com z-20 */}
        <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-foreground md:text-lg">
          <Link to={href} className="after:absolute after:inset-0 after:z-10">{product.name}</Link>
        </h3>
        <p className="hidden truncate text-sm text-muted-foreground md:block">{product.description}</p>

        <div className="mt-auto flex items-end justify-between gap-2 pt-1 md:pt-2">
          <div className="flex min-w-0 flex-col md:flex-row md:items-baseline md:gap-2">
            <span className="text-base font-bold text-primary-text md:text-2xl">{formatPrice(product.price)}</span>
            {product.originalPrice && (
              <span className="text-xs text-muted-foreground line-through md:text-sm">{formatPrice(product.originalPrice)}</span>
            )}
          </div>
          {isPurchasable(product) ? (
            <Button size="icon" variant="outline" className="relative z-20 h-9 w-9 shrink-0" aria-label={`Adicionar ${product.name} ao carrinho`} onClick={addToCart}>
              <ShoppingCart className="h-4 w-4" />
            </Button>
          ) : (
            <span className="shrink-0 text-[11px] text-muted-foreground md:text-xs">Indisponível</span>
          )}
        </div>
      </div>
    </article>
  );
};

export default ProductCard;
