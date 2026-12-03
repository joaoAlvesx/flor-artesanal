import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ProducerGrid from "@/components/ProducerGrid";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";

const Producers = () => {
  useDocumentTitle("Produtores");
  return (
    <div className="min-h-screen">
      <Header />
      <main>
        <ProducerGrid />
      </main>
      <Footer />
    </div>
  );
};

export default Producers;
