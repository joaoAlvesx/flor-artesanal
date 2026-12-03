import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ProductCard from "@/components/ProductCard";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, MapPin, Store } from "lucide-react";
import { fetchProducerBySlug, type Producer } from "@/lib/producers";
import { fetchCatalogProducts, type CatalogProduct as Product } from "@/lib/products";

const ProducerDetail = () => {
  const { slug } = useParams<{ slug: string }>();

  const [producer, setProducer] = useState<Producer | null>(null);
  // Título só do produtor já carregado para este slug (ao trocar de A para B, não mostra A)
  useDocumentTitle(producer && producer.slug === slug ? producer.name : "Produtor");
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    setLoading(true);
    setFailed(false);
    (async () => {
      try {
        const producerData = await fetchProducerBySlug(slug);
        const producerProducts = producerData ? await fetchCatalogProducts(producerData.id) : [];
        if (!active) return;
        setProducer(producerData);
        setProducts(producerProducts);
      } catch {
        if (active) setFailed(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [slug, attempt]);

  if (failed) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-4 text-center">
        <h2 className="font-artisan text-2xl font-bold">Não foi possível carregar este produtor</h2>
        <p className="text-muted-foreground">Verifique sua conexão e tente de novo.</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button className="min-h-11" onClick={() => setAttempt((n) => n + 1)}>Tentar novamente</Button>
          <Button asChild variant="outline" className="min-h-11"><Link to="/produtores">Ver produtores</Link></Button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <p className="text-muted-foreground animate-pulse">Carregando história do produtor...</p>
      </div>
    );
  }

  if (!producer) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background p-4 text-center">
        <h2 className="text-2xl font-artisan font-bold mb-4">Produtor não encontrado</h2>
        <Link to="/">
          <Button><ArrowLeft className="h-4 w-4 mr-2" />Voltar ao início</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Header />

      <main className="pb-12">
        {/* Cabeçalho / Hero do Produtor */}
        <section className="bg-muted py-16 border-b border-border/50">
          <div className="container mx-auto px-4">
            <Link to="/" className="inline-flex items-center text-sm text-muted-foreground hover:text-primary-text mb-6 transition-colors">
              <ArrowLeft className="h-4 w-4 mr-2" /> Voltar para a página inicial
            </Link>

            <div className="flex flex-col md:flex-row gap-8 items-center md:items-start">
              {producer.image ? (
                <img 
                  src={producer.image} 
                  alt={producer.name} 
                  className="w-40 h-40 md:w-48 md:h-48 object-cover rounded-full border-4 border-primary/20 shadow-warm"
                />
              ) : (
                <div className="w-40 h-40 md:w-48 md:h-48 bg-muted rounded-full flex items-center justify-center text-muted-foreground border-4 border-border">
                  <Store className="h-16 w-16" />
                </div>
              )}

              <div className="flex-1 text-center md:text-left space-y-4">
                <Badge variant="secondary" className="mb-2">Produtor Local</Badge>
                <h1 className="text-4xl md:text-5xl font-artisan font-bold text-foreground">
                  {producer.name}
                </h1>
                
                {producer.location && (
                  <div className="flex items-center justify-center md:justify-start gap-2 text-foreground font-medium">
                    <MapPin className="h-4 w-4" />
                    <span>{producer.location}</span>
                  </div>
                )}

                <p className="text-muted-foreground text-lg leading-relaxed max-w-3xl pt-2">
                  {producer.bio || "Este produtor ainda não cadastrou sua história detalhada."}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Vitrine de Produtos deste Produtor */}
        <section className="container mx-auto px-4 py-16">
          <div className="mb-10">
            <h2 className="text-3xl font-artisan font-bold text-foreground">
              Produtos de <span className="text-primary-text">{producer.name}</span>
            </h2>
            <p className="text-muted-foreground">Confira tudo o que é produzido artesanalmente nesta propriedade.</p>
          </div>

          {products.length === 0 ? (
            <Card className="p-12 text-center bg-card/50">
              <p className="text-muted-foreground">Nenhum produto cadastrado para este produtor no momento.</p>
            </Card>
          ) : (
            <div className="grid grid-cols-2 gap-3 md:gap-6 lg:grid-cols-3 xl:grid-cols-4">
              {products.map((product) => (
                <ProductCard key={product.id} product={product} producer={producer} />
              ))}
            </div>
          )}
        </section>

      </main>

      <Footer />
    </div>
  );
};

export default ProducerDetail;