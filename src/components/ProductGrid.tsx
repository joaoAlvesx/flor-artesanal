import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, X } from "lucide-react";
import FilterChips from "@/components/FilterChips";
import SearchField from "@/components/SearchField";
import { useUrlParam } from "@/hooks/useUrlParam";
import { matches } from "@/lib/search";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import ProductCard from "@/components/ProductCard";
import { fetchCatalogProducts, type CatalogProduct } from "@/lib/products";
import { loadCatalogProducers, type Producer } from "@/lib/producers";

// limit: na página inicial mostra só uma vitrine (novidades primeiro) e um link para /produtos.
// Sem limit (página /produtos) mostra busca e filtro, guardados na URL (?q= e ?categoria=) para links e "voltar".
const ProductGrid = ({ limit }: { limit?: number }) => {
  const [, setParams] = useSearchParams();
  const [query, setQuery] = useUrlParam("q");
  const [category, setCategory] = useUrlParam("categoria");
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [producers, setProducers] = useState<Producer[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const fetchData = async () => {
      try {
        const [dataProducts, dataProducers] = await Promise.all([fetchCatalogProducts(), loadCatalogProducers()]);
        if (!active) return;
        setProducts(dataProducts);
        setProducers(dataProducers);
        setFailed(false);
      } catch {
        if (active) setFailed(true);
      } finally {
        if (active) setLoaded(true);
      }
    };
    fetchData();

    window.addEventListener("products:updated", fetchData);
    window.addEventListener("producers:updated", fetchData);
    window.addEventListener("storage", fetchData);
    return () => {
      active = false;
      window.removeEventListener("products:updated", fetchData);
      window.removeEventListener("producers:updated", fetchData);
      window.removeEventListener("storage", fetchData);
    };
  }, [attempt]);

  const categories = [...new Set(products.map((p) => p.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const shown = limit
    ? [...products].sort((a, b) => Number(!!b.isNew) - Number(!!a.isNew)).slice(0, limit)
    : products.filter((p) => {
        if (category && p.category !== category) return false;
        const producer = producers.find((pr) => pr.id === p.producerId)?.name ?? "";
        return matches(`${p.name} ${p.category} ${p.description} ${producer}`, query);
      });

  return (
    <section id="produtos" className="py-12 sm:py-20">
      <div className="container mx-auto px-4">
        <div className="mb-8 text-center sm:mb-12">
          <Badge variant="secondary" className="mb-4">Nossos Produtos</Badge>
          <h2 className="mb-4 font-artisan text-3xl font-bold text-foreground sm:text-4xl md:text-5xl">
            Sabores do<span className="text-primary-text"> Nosso Chão</span>
          </h2>
          <p className="mx-auto max-w-2xl text-base text-muted-foreground sm:text-lg">
            Produtos artesanais feitos com receitas de família por produtores locais de Jardim/MS.
          </p>
        </div>

        {!limit && products.length > 0 && (
          <div className="mb-6 space-y-3 md:mb-10">
            <SearchField value={query} onChange={setQuery} placeholder="Buscar mel, queijo, produtor…" label="Buscar produtos" />
            {categories.length > 1 && <FilterChips options={categories} value={category} onChange={setCategory} label="Filtrar por categoria" />}
          </div>
        )}

        {!loaded ? (
          // Esqueleto no lugar do aviso de "nenhum produto", que piscava antes dos dados chegarem
          <div role="status" aria-label="Carregando produtos" className="grid grid-cols-2 gap-3 md:gap-6 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: limit ?? 8 }, (_, i) => (
              <div key={i} className="overflow-hidden rounded-lg border border-border bg-card">
                <div className="aspect-square animate-pulse bg-muted" />
                <div className="space-y-2 p-3 md:p-5">
                  <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
                  <div className="h-4 w-1/3 animate-pulse rounded bg-muted" />
                </div>
              </div>
            ))}
          </div>
        ) : failed && products.length === 0 ? (
          <div role="alert" className="mx-auto max-w-lg space-y-3 rounded-xl border border-border bg-card/40 py-10 text-center">
            <p className="text-base text-muted-foreground">Não conseguimos carregar os produtos agora.</p>
            <Button variant="outline" onClick={() => { setLoaded(false); setAttempt((n) => n + 1); }}>Tentar novamente</Button>
          </div>
        ) : products.length === 0 ? (
          <div className="mx-auto max-w-lg rounded-xl border border-border bg-card/40 py-12 text-center">
            <p className="text-base text-muted-foreground">Nenhum produto disponível no momento. Volte em breve!</p>
          </div>
        ) : (
          shown.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground">
              <p className="mb-4">Nenhum produto encontrado.</p>
              <Button variant="outline" onClick={() => setParams({}, { replace: true })}>
                <X className="mr-2 h-4 w-4" /> Limpar filtros
              </Button>
            </div>
          ) : (
          <div className="grid grid-cols-2 gap-3 md:gap-6 lg:grid-cols-3 xl:grid-cols-4">
            {shown.map((product) => (
              <ProductCard key={product.id} product={product} producer={producers.find((p) => p.id === product.producerId)} />
            ))}
          </div>
          )
        )}

        {limit && products.length > limit && (
          <div className="mt-8 text-center">
            <Button asChild size="lg" variant="outline" className="w-full sm:w-auto">
              <Link to="/produtos">
                Ver todos os produtos ({products.length})
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>
        )}
      </div>
    </section>
  );
};

export default ProductGrid;
