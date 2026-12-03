import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import ProductCard from "@/components/ProductCard";
import { loadCatalogProducts, type CatalogProduct } from "@/lib/products";
import { loadCatalogProducers, type Producer } from "@/lib/producers";

const normalize = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

// limit: na página inicial mostra só uma vitrine (novidades primeiro) e um link para /produtos.
// Sem limit (página /produtos) mostra busca e filtro, guardados na URL (?q= e ?categoria=) para links e "voltar".
const ProductGrid = ({ limit }: { limit?: number }) => {
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";
  const category = params.get("categoria") ?? "";
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [producers, setProducers] = useState<Producer[]>([]);

  useEffect(() => {
    const fetchData = async () => {
      const [dataProducts, dataProducers] = await Promise.all([loadCatalogProducts(), loadCatalogProducers()]);
      setProducts(dataProducts);
      setProducers(dataProducers);
    };
    fetchData();

    window.addEventListener("products:updated", fetchData);
    window.addEventListener("producers:updated", fetchData);
    window.addEventListener("storage", fetchData);
    return () => {
      window.removeEventListener("products:updated", fetchData);
      window.removeEventListener("producers:updated", fetchData);
      window.removeEventListener("storage", fetchData);
    };
  }, []);

  const setParam = (key: string, value: string) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    }, { replace: true });

  const categories = [...new Set(products.map((p) => p.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const terms = normalize(query.trim());
  const shown = limit
    ? [...products].sort((a, b) => Number(!!b.isNew) - Number(!!a.isNew)).slice(0, limit)
    : products.filter((p) => {
        if (category && p.category !== category) return false;
        if (!terms) return true;
        const producer = producers.find((pr) => pr.id === p.producerId)?.name ?? "";
        return normalize(`${p.name} ${p.category} ${p.description} ${producer}`).includes(terms);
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
            <div className="relative mx-auto max-w-xl">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                inputMode="search"
                value={query}
                onChange={(e) => setParam("q", e.target.value)}
                placeholder="Buscar mel, queijo, produtor…"
                aria-label="Buscar produtos"
                className="h-11 pl-9 text-base"
              />
            </div>
            {categories.length > 1 && (
              <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:flex-wrap md:justify-center" role="group" aria-label="Filtrar por categoria">
                {["", ...categories].map((c) => (
                  <button
                    key={c || "todas"}
                    type="button"
                    aria-pressed={category === c}
                    onClick={() => setParam("categoria", c)}
                    className={cn(
                      "shrink-0 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
                      category === c ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-muted",
                    )}
                  >
                    {c || "Todos"}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {products.length === 0 ? (
          <div className="mx-auto max-w-lg rounded-xl border border-border bg-card/40 py-12 text-center">
            <p className="mb-2 text-base text-muted-foreground">Nenhum produto cadastrado no momento.</p>
            <p className="text-xs text-muted-foreground">
              Acesse a área <Link to="/admin" className="text-primary-text underline">/admin</Link> para cadastrar produtos e vinculá-los aos produtores.
            </p>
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
