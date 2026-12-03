import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import FilterChips from "@/components/FilterChips";
import ProducerCard from "@/components/ProducerCard";
import SearchField from "@/components/SearchField";
import { useUrlParam } from "@/hooks/useUrlParam";
import { loadCatalogProducers, type Producer } from "@/lib/producers";
import { loadCatalogProducts } from "@/lib/products";
import { matches } from "@/lib/search";

// limit: na inicial mostra uma fileira arrastável (celular) e um link para /produtores.
// Sem limit (/produtores) mostra busca e filtro por cidade, guardados na URL (?q= e ?cidade=).
const ProducerGrid = ({ limit }: { limit?: number }) => {
  const [, setParams] = useSearchParams();
  const [query, setQuery] = useUrlParam("q");
  const [city, setCity] = useUrlParam("cidade");
  const [producers, setProducers] = useState<Producer[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    const fetchData = async () => {
      const [dataProducers, dataProducts] = await Promise.all([loadCatalogProducers(), loadCatalogProducts()]);
      setProducers(dataProducers);
      const next: Record<string, number> = {};
      for (const p of dataProducts) if (p.producerId) next[p.producerId] = (next[p.producerId] ?? 0) + 1;
      setCounts(next);
    };
    fetchData();

    window.addEventListener("producers:updated", fetchData);
    window.addEventListener("products:updated", fetchData);
    return () => {
      window.removeEventListener("producers:updated", fetchData);
      window.removeEventListener("products:updated", fetchData);
    };
  }, []);

  if (producers.length === 0) return null;

  const cities = [...new Set(producers.map((p) => p.location?.trim() ?? "").filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const shown = limit
    ? producers.slice(0, limit)
    : producers.filter((p) => (!city || p.location?.trim() === city) && matches(`${p.name} ${p.location} ${p.bio}`, query));

  return (
    <section id="produtores" className="border-t border-border/50 bg-background py-12 sm:py-20">
      <div className="container mx-auto px-4">
        <div className="mb-8 text-center sm:mb-12">
          <Badge variant="secondary" className="mb-4">Quem Faz Nossos Sabores</Badge>
          <h2 className="mb-4 font-artisan text-3xl font-bold text-foreground sm:text-4xl md:text-5xl">
            Nossos <span className="text-primary-text">Produtores Locais</span>
          </h2>
          <p className="mx-auto max-w-2xl text-base text-muted-foreground sm:text-lg">
            Conheça as famílias e propriedades rurais que produzem com carinho as delícias da nossa terra.
          </p>
        </div>

        {!limit && (
          <div className="mb-6 space-y-3 md:mb-10">
            <SearchField value={query} onChange={setQuery} placeholder="Buscar produtor ou cidade…" label="Buscar produtores" />
            {cities.length > 1 && <FilterChips options={cities} value={city} onChange={setCity} label="Filtrar por cidade" />}
          </div>
        )}

        {shown.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground">
            <p className="mb-4">Nenhum produtor encontrado.</p>
            <Button variant="outline" onClick={() => setParams({}, { replace: true })}>
              <X className="mr-2 h-4 w-4" /> Limpar filtros
            </Button>
          </div>
        ) : limit ? (
          // Celular: fileira arrastável com "encaixe" em cada card; desktop: grade
          <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-3 md:gap-6 md:overflow-visible md:px-0 lg:grid-cols-3">
            {shown.map((producer) => (
              <ProducerCard key={producer.id} producer={producer} productCount={counts[producer.id] ?? 0} className="w-36 shrink-0 snap-start md:w-auto" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 md:gap-6 lg:grid-cols-3 xl:grid-cols-4">
            {shown.map((producer) => (
              <ProducerCard key={producer.id} producer={producer} productCount={counts[producer.id] ?? 0} />
            ))}
          </div>
        )}

        {limit && producers.length > limit && (
          <div className="mt-8 text-center">
            <Button asChild size="lg" variant="outline" className="w-full sm:w-auto">
              <Link to="/produtores">
                Ver todos os produtores ({producers.length})
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>
        )}
      </div>
    </section>
  );
};

export default ProducerGrid;
