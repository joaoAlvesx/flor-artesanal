import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import Header from "@/components/Header";
import Hero from "@/components/Hero";
import ProducerGrid from "@/components/ProducerGrid";
import ProductGrid from "@/components/ProductGrid";
import About from "@/components/About";
import Footer from "@/components/Footer";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";

const Index = () => {
  useDocumentTitle();
  const location = useLocation();
  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [location]);
  return (
    <div className="min-h-screen">
      <Header />
      <main>
        <Hero />
        <ProducerGrid limit={6} />
        <ProductGrid limit={6} />
        <About />
      </main>
      <Footer />
    </div>
  );
};

export default Index;