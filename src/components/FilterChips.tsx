import { cn } from "@/lib/utils";

type Props = { options: string[]; value: string; onChange: (value: string) => void; label: string };

// Fileira de filtros: arrasta para o lado no celular, quebra linha no desktop. "" = Todos.
const FilterChips = ({ options, value, onChange, label }: Props) => (
  <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:flex-wrap md:justify-center" role="group" aria-label={label}>
    {["", ...options].map((option) => (
      <button
        key={option || "todos"}
        type="button"
        aria-pressed={value === option}
        onClick={() => onChange(option)}
        className={cn(
          "shrink-0 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
          value === option ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-muted",
        )}
      >
        {option || "Todos"}
      </button>
    ))}
  </div>
);

export default FilterChips;
