import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";

const NotFound = () => {
  useDocumentTitle("Página não encontrada");

  return (
    <div className="flex min-h-[80svh] items-center justify-center px-6">
      <div className="text-center">
        <h1 className="mb-2 font-artisan text-5xl font-bold text-primary-text">404</h1>
        <p className="mb-6 text-lg text-muted-foreground">Página não encontrada.</p>
        <Button asChild>
          <Link to="/">Voltar para o início</Link>
        </Button>
      </div>
    </div>
  );
};

export default NotFound;
