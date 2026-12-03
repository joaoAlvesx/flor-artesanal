import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";

type Props = { value: string; onChange: (value: string) => void; placeholder: string; label: string };

const SearchField = ({ value, onChange, placeholder, label }: Props) => (
  <div className="relative mx-auto max-w-xl">
    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
    <Input
      type="search"
      inputMode="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={label}
      className="h-11 pl-9 text-base"
    />
  </div>
);

export default SearchField;
