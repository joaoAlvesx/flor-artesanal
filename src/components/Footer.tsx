import { Link } from "react-router-dom";
import { LEGAL } from "@/lib/legal";
import { Separator } from "@/components/ui/separator";
import { Mail, MapPin, Phone } from "lucide-react";

const Footer = () => {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="bg-muted border-t border-border">
      <div className="container mx-auto px-4 py-10 sm:py-16">
        <div className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
          {/* Brand */}
          <div className="col-span-2 space-y-4 lg:col-span-1">
            <h3 className="text-2xl font-artisan font-bold text-foreground">
              {LEGAL.marca}
            </h3>
            <p className="text-muted-foreground leading-relaxed">
              Comida artesanal feita por produtores locais de Jardim/MS. Do produtor
              direto pra sua mesa, com o sabor de verdade da roça.
            </p>
            {/* Recolocar aqui os perfis reais como <a href="…" target="_blank" rel="noopener noreferrer" aria-label="…">. */}
          </div>

          {/* Quick Links */}
          <div className="space-y-4">
            <h4 className="font-semibold text-foreground">Navegação</h4>
            <div className="space-y-2">
              <Link to="/#home" className="block text-muted-foreground hover:text-primary-text transition-organic">
                Início
              </Link>
              <Link to="/produtos" className="block text-muted-foreground hover:text-primary-text transition-organic">
                Produtos
              </Link>
              <Link to="/produtores" className="block text-muted-foreground hover:text-primary-text transition-organic">
                Produtores
              </Link>
              <Link to="/#sobre" className="block text-muted-foreground hover:text-primary-text transition-organic">
                Nossa História
              </Link>
              <Link to="/#contato" className="block text-muted-foreground hover:text-primary-text transition-organic">
                Contato
              </Link>
            </div>
          </div>

          {/* Categorias são texto livre no admin: o link busca pelo termo em vez de filtrar por categoria exata. */}
          <div className="space-y-4">
            <h4 className="font-semibold text-foreground">Categorias</h4>
            <div className="space-y-2">
              <Link to="/produtos?q=Mel" className="block text-muted-foreground hover:text-primary-text transition-organic">Mel</Link>
              <Link to="/produtos?q=Doce de Leite" className="block text-muted-foreground hover:text-primary-text transition-organic">Doce de Leite</Link>
              <Link to="/produtos?q=Queijo" className="block text-muted-foreground hover:text-primary-text transition-organic">Queijos</Link>
              <Link to="/produtos?q=Geleia" className="block text-muted-foreground hover:text-primary-text transition-organic">Geleias e Compotas</Link>
              <Link to="/produtos?q=Rapadura" className="block text-muted-foreground hover:text-primary-text transition-organic">Rapadura e Melado</Link>
              <Link to="/produtos?q=Licor" className="block text-muted-foreground hover:text-primary-text transition-organic">Bebidas Artesanais</Link>
            </div>
          </div>

          {/* Contact */}
          <div id="contato" className="col-span-2 space-y-4 lg:col-span-1">
            <h4 className="font-semibold text-foreground">Contato</h4>
            <div className="space-y-3">
              <div className="flex items-center space-x-3 text-muted-foreground">
                <MapPin className="h-4 w-4 shrink-0 text-primary-text" />
                <span className="text-sm">{LEGAL.localidade}</span>
              </div>
              <div className="flex items-center space-x-3 text-muted-foreground">
                <Phone className="h-4 w-4 shrink-0 text-primary-text" />
                <span className="text-sm">{LEGAL.telefone}</span>
              </div>
              <div className="flex items-center space-x-3 text-muted-foreground">
                <Mail className="h-4 w-4 shrink-0 text-primary-text" />
                <span className="text-sm">{LEGAL.emailContato}</span>
              </div>
            </div>
            
          </div>
        </div>

        <Separator className="my-8" />

        {/* Bottom */}
        <div className="flex flex-col md:flex-row items-center justify-between space-y-4 md:space-y-0 gap-2 text-center md:text-left">
          <div className="text-sm text-muted-foreground">
            © {currentYear} {LEGAL.marca}. Todos os direitos reservados.
            <p className="text-xs text-muted-foreground">{LEGAL.razaoSocial} · {LEGAL.documento} · {LEGAL.endereco}</p>
            <p className="text-xs text-muted-foreground">Privacidade: <a href={`mailto:${LEGAL.emailPrivacidade}`}>{LEGAL.emailPrivacidade}</a></p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
            <Link to="/privacidade" className="hover:text-primary-text transition-organic">
              Política de Privacidade
            </Link>
            <Link to="/termos" className="hover:text-primary-text transition-organic">
              Termos de Uso
            </Link>
            <Link to="/trocas-e-devolucoes" className="hover:text-primary-text transition-organic">
              Trocas e Devoluções
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;