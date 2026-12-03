import ProductReviews from "@/components/ProductReviews";
import RatingSummary from "@/components/RatingSummary";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Heart, Share2, ShoppingCart, Store } from "lucide-react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ProductCard from "@/components/ProductCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useAddToCart } from "@/hooks/useAddToCart";
import { useWishlist } from "@/context/useWishlist";
import { useCart } from "@/context/useCart";
import { formatPrice, loadCatalogProducts, type CatalogProduct } from "@/lib/products";
import { loadCatalogProducers, type Producer } from "@/lib/producers";
import { isPurchasable } from "@/lib/productAvailability";

type State =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "ready"; product: CatalogProduct; producer?: Producer; related: CatalogProduct[] };

async function loadProductPage(id: string): Promise<State> {
  // id inválido (não-UUID) faz o Supabase devolver erro: tratamos como produto inexistente
  const [product] = await loadCatalogProducts(undefined, [id]).catch(() => []);
  if (!product) return { status: "missing" };
  const [producers, siblings] = await Promise.all([
    loadCatalogProducers(),
    product.producerId ? loadCatalogProducts(product.producerId) : Promise.resolve([]),
  ]);
  return {
    status: "ready",
    product,
    producer: producers.find((p) => p.id === product.producerId),
    related: siblings.filter((p) => p.id !== product.id).slice(0, 4),
  };
}

const ProductDetail = () => {
  const { id = "" } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const addProduct = useAddToCart();
  const { count: cartCount, openCart } = useCart();
  const { toggleWishlist, isInWishlist } = useWishlist();
  const [state, setState] = useState<State>({ status: "loading" });
  const [imgIdx, setImgIdx] = useState(0);

  useEffect(() => {
    let alive = true;
    setState({ status: "loading" });
    setImgIdx(0);
    loadProductPage(id).then((s) => alive && setState(s));
    return () => {
      alive = false;
    };
  }, [id]);

  useDocumentTitle(state.status === "ready" ? state.product.name : "Produto");

  if (state.status !== "ready") {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="flex min-h-[60svh] flex-col items-center justify-center gap-4 px-6 text-center">
          {state.status === "loading" ? (
            <p role="status" className="animate-pulse text-muted-foreground">Carregando produto…</p>
          ) : (
            <>
              <h1 className="font-artisan text-2xl font-bold">Produto não encontrado</h1>
              <Button asChild><Link to="/produtos">Ver todos os produtos</Link></Button>
            </>
          )}
        </main>
      </div>
    );
  }

  const { product, producer, related } = state;
  const images = product.image.length ? product.image : ["/placeholder.svg"];
  const purchasable = isPurchasable(product);
  const isFav = isInWishlist(product.id);

  const addToCart = () => addProduct(product);

  const toggleFav = () => {
    toggleWishlist({ ...product, image: product.image[0] ?? "" });
    toast({ title: isFav ? "Removido dos favoritos" : "Salvo nos favoritos", description: product.name });
  };

  const share = async () => {
    const url = window.location.href;
    if (navigator.share) {
      // Usuário cancelar o compartilhamento rejeita a promise; não é erro
      await navigator.share({ title: product.name, url }).catch(() => {});
      return;
    }
    await navigator.clipboard.writeText(url);
    toast({ title: "Link copiado!" });
  };

  const price = (
    <div className="flex items-baseline gap-2">
      <span className="text-2xl font-bold text-primary-text md:text-3xl">{formatPrice(product.price)}</span>
      {product.originalPrice && (
        <span className="text-sm text-muted-foreground line-through">{formatPrice(product.originalPrice)}</span>
      )}
    </div>
  );

  const addButton = (
    <Button size="lg" className="h-12 flex-1 text-base md:flex-none md:px-10" disabled={!purchasable} onClick={addToCart}>
      <ShoppingCart className="mr-2 h-5 w-5" />
      {purchasable ? "Adicionar ao carrinho" : "Indisponível"}
    </Button>
  );

  return (
    <div className="min-h-screen bg-background">
      <Header />

      <main className="container mx-auto px-4 pb-28 pt-4 md:pb-16 md:pt-8">
        <button
          type="button"
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/produtos"))}
          className="mb-4 inline-flex items-center text-sm text-muted-foreground transition-colors hover:text-primary-text"
        >
          <ArrowLeft className="mr-2 h-4 w-4" /> Voltar
        </button>

        <div className="grid gap-6 md:grid-cols-2 md:gap-12">
          {/* Galeria: no celular, a foto ocupa a largura toda */}
          <div className="-mx-4 md:mx-0">
            <img
              src={images[imgIdx]}
              alt={product.name}
              className="aspect-square w-full bg-muted object-cover md:rounded-lg"
            />
            {images.length > 1 && (
              <div className="mt-3 flex gap-2 overflow-x-auto px-4 md:px-0">
                {images.map((img, idx) => (
                  <button
                    key={img}
                    type="button"
                    aria-label={`Ver foto ${idx + 1} de ${images.length}`}
                    aria-pressed={imgIdx === idx}
                    onClick={() => setImgIdx(idx)}
                    className={`h-16 w-16 shrink-0 overflow-hidden rounded-md border-2 ${imgIdx === idx ? "border-primary" : "border-transparent opacity-70"}`}
                  >
                    <img src={img} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              {product.isNew && <Badge>Novo</Badge>}
              {product.category && <Badge variant="secondary">{product.category}</Badge>}
            </div>

            <h1 className="font-artisan text-3xl font-bold text-foreground md:text-4xl">{product.name}</h1>

            {producer && (
              <Link
                to={`/produtor/${encodeURIComponent(producer.slug)}`}
                className="inline-flex w-fit items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-sm font-medium text-primary-text hover:underline"
              >
                <Store className="h-4 w-4" />
                {producer.name}
              </Link>
            )}

            <RatingSummary product={product} />

            {price}

            <p className="whitespace-pre-line leading-relaxed text-muted-foreground">
              {product.description || "Sem descrição disponível para este produto da roça."}
            </p>

            <div className="flex gap-2">
              <Button variant="outline" onClick={toggleFav} aria-pressed={isFav}>
                <Heart className={`mr-2 h-4 w-4 ${isFav ? "fill-destructive text-destructive" : ""}`} />
                {isFav ? "Favoritado" : "Favoritar"}
              </Button>
              <Button variant="outline" onClick={share}>
                <Share2 className="mr-2 h-4 w-4" />
                Compartilhar
              </Button>
            </div>

            <div className="hidden md:block">{addButton}</div>
          </div>
        </div>

        <ProductReviews key={product.id} productId={product.id} />
        {related.length > 0 && producer && (
          <section className="mt-12 md:mt-20">
            <h2 className="mb-6 font-artisan text-2xl font-bold text-foreground md:text-3xl">
              Mais de <span className="text-primary-text">{producer.name}</span>
            </h2>
            <div className="grid grid-cols-2 gap-3 md:gap-6 lg:grid-cols-4">
              {related.map((p) => (
                <ProductCard key={p.id} product={p} producer={producer} />
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Barra de compra fixa no celular (a BottomNav some nesta rota) */}
      <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-4 border-t border-border bg-background/95 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur md:hidden">
        {price}
        {addButton}
        {/* A BottomNav some nesta rota: o carrinho precisa continuar alcançável depois que o aviso fecha */}
        {cartCount > 0 && (
          <Button variant="outline" size="icon" className="relative h-12 w-12 shrink-0" onClick={openCart} aria-label={`Abrir carrinho (${cartCount} ${cartCount === 1 ? "item" : "itens"})`}>
            <ShoppingCart className="h-5 w-5" />
            <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-primary-foreground">{cartCount}</span>
          </Button>
        )}
      </div>

      <div className="hidden md:block"><Footer /></div>
    </div>
  );
};

export default ProductDetail;
