import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import ThemeToggle from "@/components/ThemeToggle";
import logo from "@/assets/logo.svg";

type AuthCardLayoutProps = {
  title: string;
  description: string;
  children: ReactNode;
};

// Celular: tela cheia sem moldura (mais espaço para o teclado). Desktop: cartão centralizado sobre fundo neutro.
export default function AuthCardLayout({ title, description, children }: AuthCardLayoutProps) {
  return (
    <main className="min-h-[100svh] bg-background md:bg-muted md:py-12">
      <div className="mx-auto w-full max-w-md">
        <div className="flex items-center justify-between px-2 pt-2 md:mb-4 md:px-0 md:pt-0">
          <Link to="/" className="inline-flex h-11 items-center gap-2 px-2 text-sm text-muted-foreground hover:text-primary-text md:px-0">
            <ArrowLeft className="h-4 w-4" /> Voltar à loja
          </Link>
          <ThemeToggle />
        </div>
        <div className="px-5 pb-10 pt-4 md:rounded-xl md:border md:border-border md:bg-card md:p-8 md:shadow-warm">
          <div className="mb-6 text-center">
            <img src={logo} alt="Gostodumatu" className="mx-auto mb-4 h-16 w-auto" />
            <h1 className="font-artisan text-3xl font-bold text-foreground">{title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          </div>
          {children}
        </div>
      </div>
    </main>
  );
}
