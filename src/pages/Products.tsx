import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ProductGrid from "@/components/ProductGrid";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";

const Products = () => {
  useDocumentTitle("Produtos");
  return (
    <div className="min-h-screen">
      <Header />
      <main>
        <ProductGrid />
      </main>
      <Footer />
    </div>
  );
};

export default Products;
