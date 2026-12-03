import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

// Nota em estrelas, só para leitura; o texto "4 de 5" fica para leitores de tela
export function StarDisplay({ rating, className }: { rating: number; className?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={`Nota ${rating} de 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} aria-hidden className={cn("h-4 w-4", n <= rating ? "fill-primary text-primary-text" : "text-muted-foreground", className)} />
      ))}
    </span>
  );
}

// Escolha da nota: radios nativos (teclado e leitor de tela funcionam) desenhados como estrelas de 44 px
export function StarInput({ name, value, onChange }: { name: string; value: number; onChange: (rating: number) => void }) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium">Nota</legend>
      <div className="flex">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-md has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
            <input type="radio" name={name} value={n} checked={value === n} onChange={() => onChange(n)} required className="sr-only" />
            <span className="sr-only">{n} de 5</span>
            <Star aria-hidden className={cn("h-7 w-7", n <= value ? "fill-primary text-primary-text" : "text-muted-foreground")} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}
