import { Button } from "@/components/ui/button";
import { ArrowRight, Heart } from "lucide-react";
import heroImage from "@/assets/hero-pantanal.jpg";

const features = ["100% Artesanal", "Ingredientes Naturais", "Direto do Produtor"];

const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });

// Texto fica sobre a foto: usa branco/preto fixos para não inverter no tema escuro.
const Hero = () => (
  <section id="home" className="relative flex min-h-[70svh] items-center overflow-hidden md:min-h-[85vh]">
    <img src={heroImage} alt="" className="absolute inset-0 h-full w-full object-cover" />
    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/50 to-black/30 md:bg-gradient-to-r" />

    <div className="relative z-10 mx-auto w-full max-w-4xl px-5 py-12 text-center">
      <div className="mb-6 inline-flex items-center gap-2 rounded-full bg-black/30 px-4 py-2 text-primary backdrop-blur-sm">
        <Heart className="h-4 w-4" />
        <span className="text-xs font-medium sm:text-sm">Feito com amor no coração do Pantanal</span>
      </div>

      <h1 className="mb-5 font-artisan text-4xl font-bold leading-tight text-white sm:text-5xl md:text-7xl">
        Sabor que
        <span className="block text-primary">Vem da Roça</span>
      </h1>

      <p className="mx-auto mb-8 max-w-2xl text-base leading-relaxed text-white/90 sm:text-xl md:mb-12 md:text-2xl">
        Mel, queijos, doces e outras delícias artesanais do Mato Grosso do Sul. Do produtor direto pra sua mesa.
      </p>

      <div className="flex flex-col gap-3 sm:flex-row sm:justify-center sm:gap-4">
        <Button size="lg" className="h-12 text-base shadow-warm sm:px-8" onClick={() => scrollTo("produtos")}>
          Explorar Produtos
          <ArrowRight className="ml-2 h-5 w-5" />
        </Button>
        <Button
          size="lg"
          variant="outline"
          className="h-12 border-white/70 bg-transparent text-base text-white hover:bg-white/10 hover:text-white sm:px-8"
          onClick={() => scrollTo("produtores")}
        >
          Conhecer Produtores
        </Button>
      </div>

      <ul className="mt-10 flex flex-wrap justify-center gap-x-6 gap-y-2 text-xs text-white/80 sm:text-sm md:mt-16">
        {features.map((f) => (
          <li key={f} className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-primary" />
            {f}
          </li>
        ))}
      </ul>
    </div>
  </section>
);

export default Hero;
