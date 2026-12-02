import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import CartDrawer from "@/components/CartDrawer";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { ArrowLeft, MapPin, Store, ShoppingCart, Star } from "lucide-react";
import { loadProducerBySlug, type Producer } from "@/lib/producers";
import { loadCatalogProducts, formatPrice, type CatalogProduct as Product } from "@/lib/products";
import { useCart } from "@/context/CartContext";
import { useToast } from "@/hooks/use-toast";

const ProducerDetail = () => {
  const { slug } = useParams<{ slug: string }>();
  const { toast } = useToast();
  const { addItem, openCart } = useCart();

  const [producer, setProducer] = useState<Producer | null>(null);
  useDocumentTitle(producer?.name ?? "Produtor");
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  // Estados do Pop-up de detalhes
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [currentImgIdx, setCurrentImgIdx] = useState<number>(0);

  useEffect(() => {
    const fetchData = async () => {
      if (!slug) return;
      setLoading(true);
      const producerData = await loadProducerBySlug(slug);
      
      if (producerData) {
        setProducer(producerData);
        const producerProducts = await loadCatalogProducts(producerData.id);
        setProducts(producerProducts);
      }
      setLoading(false);
    };

    fetchData();
  }, [slug]);

  const handleAddToCart = (product: Product, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    addItem(product);
    toast({ title: "Adicionado ao carrinho!", description: product.name });
    openCart();
  };

  // Garante tratamento seguro para fotos (mesmo helper do ProductGrid)
  const getImagesArray = (img: string | string[]): string[] => {
    if (Array.isArray(img)) return img;
    return img ? [img] : [];
  };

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
      <CartDrawer />

      <main className="pb-24">
        {/* Cabeçalho / Hero do Produtor */}
        <section className="bg-gradient-earth py-16 border-b border-border/50">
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
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {products.map((product) => {
                const imagesArray = getImagesArray(product.image);

                return (
                  <Card 
                    key={product.id} 
                    onClick={() => {
                      setSelectedProduct(product);
                      setCurrentImgIdx(0);
                    }}
                    className="group hover:shadow-warm transition-organic bg-card/90 backdrop-blur-sm border border-border/50 cursor-pointer flex flex-col justify-between overflow-hidden"
                  >
                    <div>
                      {/* CONTAINER DA IMAGEM COM PROPORÇÃO 1:1 (QUADRADA) */}
                      <div className="relative overflow-hidden rounded-t-lg bg-muted">
                        <img
                          src={imagesArray[0] || ""} 
                          alt={product.name}
                          className="w-full aspect-square object-cover group-hover:scale-105 transition-organic"
                        />
                        <div className="absolute top-3 left-3 space-y-1.5 flex flex-col items-start">
                          {product.isNew && <Badge className="bg-primary text-primary-foreground">Novo</Badge>}
                          <Badge variant="secondary">{product.category}</Badge>
                        </div>

                        <div className="absolute inset-0 bg-foreground/20 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-organic flex items-center justify-center">
                          <Button
                            className="bg-primary hover:bg-primary/90 text-primary-foreground"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedProduct(product);
                              setCurrentImgIdx(0);
                            }}
                          >
                            <ShoppingCart className="h-4 w-4 mr-2" />
                            Visualizar Detalhes
                          </Button>
                        </div>
                      </div>

                      <CardContent className="p-6">
                        <div className="flex items-center space-x-1 mb-2">
                          <div className="flex items-center">
                            {[...Array(5)].map((_, i) => (
                              <Star key={i} className="h-4 w-4 text-primary fill-primary" />
                            ))}
                          </div>
                        </div>

                        <h3 className="font-semibold text-lg text-foreground mb-2">{product.name}</h3>
                        <p className="text-muted-foreground text-sm mb-4 truncate">{product.description}</p>
                      </CardContent>
                    </div>

                    <CardContent className="p-6 pt-0">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <span className="text-2xl font-bold text-primary-text">{formatPrice(product.price)}</span>
                          {product.originalPrice && (
                            <span className="text-sm text-muted-foreground line-through">
                              {formatPrice(product.originalPrice)}
                            </span>
                          )}
                        </div>
                        <Button size="sm" variant="outline" aria-label={`Adicionar ${product.name} ao carrinho`} onClick={(e) => handleAddToCart(product, e)}>
                          <ShoppingCart className="h-4 w-4" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </section>

        {/* Modal de Detalhes do Produto (Proporção 4:3) */}
        <Dialog open={!!selectedProduct} onOpenChange={(open) => !open && setSelectedProduct(null)}>
          {selectedProduct && (() => {
            const imagesArray = getImagesArray(selectedProduct.image);

            return (
              <DialogContent
                closeButtonClassName="z-50 grid h-8 w-8 place-items-center rounded-full bg-background/80 text-foreground opacity-100 hover:bg-background"
                className="max-w-xl bg-card/95 border border-border/80 text-foreground rounded-lg p-0 overflow-hidden shadow-2xl">
                <div className="relative bg-muted">
                  <img 
                    src={imagesArray[currentImgIdx] || ""} 
                    alt={selectedProduct.name} 
                    className="w-full aspect-[4/3] object-cover"
                  />

                  {imagesArray.length > 1 && (
                    <div className="absolute bottom-3 left-1/2 transform -translate-x-1/2 flex gap-2 bg-background/60 backdrop-blur-sm p-1.5 rounded-md z-40">
                      {imagesArray.map((img, idx) => (
                        <button
                          key={idx}
                          type="button"
                          aria-label={`Ver foto ${idx + 1} de ${imagesArray.length}`}
                          aria-pressed={currentImgIdx === idx}
                          onClick={() => setCurrentImgIdx(idx)}
                          className={`w-10 h-10 overflow-hidden rounded border-2 transition-all ${currentImgIdx === idx ? 'border-primary scale-105' : 'border-transparent opacity-80 hover:opacity-100'}`}
                        >
                          <img src={img} alt={`${selectedProduct.name}, foto ${idx + 1}`} className="h-full w-full object-cover" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-8 space-y-4">
                  <div className="flex items-center gap-2 flex-wrap">
                    {selectedProduct.isNew && <Badge className="bg-primary text-primary-foreground">Novo</Badge>}
                    <Badge variant="secondary">{selectedProduct.category}</Badge>
                  </div>

                  <DialogTitle className="font-artisan text-3xl font-bold">{selectedProduct.name}</DialogTitle>
                  <DialogDescription className="text-muted-foreground text-base leading-relaxed">
                    {selectedProduct.description || "Sem descrição disponível para este produto da roça."}
                  </DialogDescription>

                  <div className="flex items-center justify-between pt-6 border-t border-border/50">
                    <div className="flex items-baseline gap-2">
                      <span className="text-3xl font-bold text-primary-text">{formatPrice(selectedProduct.price)}</span>
                      {selectedProduct.originalPrice && (
                        <span className="text-base text-muted-foreground line-through">
                          {formatPrice(selectedProduct.originalPrice)}
                        </span>
                      )}
                    </div>

                    <Button 
                      size="lg"
                      className="bg-primary hover:bg-primary/90 text-primary-foreground"
                      onClick={() => {
                        handleAddToCart(selectedProduct);
                        setSelectedProduct(null); 
                      }}
                    >
                      <ShoppingCart className="h-5 w-5 mr-2" />
                      Adicionar à Sacola
                    </Button>
                  </div>
                </div>
              </DialogContent>
            );
          })()}
        </Dialog>
      </main>

      <Footer />
    </div>
  );
};

export default ProducerDetail;