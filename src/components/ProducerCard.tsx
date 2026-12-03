import { Link } from "react-router-dom";
import { MapPin, Store } from "lucide-react";
import type { Producer } from "@/lib/producers";
import { cn } from "@/lib/utils";

type Props = { producer: Producer; productCount?: number; className?: string };

const ProducerCard = ({ producer, productCount, className }: Props) => (
  <Link
    to={`/produtor/${encodeURIComponent(producer.slug)}`}
    className={cn(
      "group flex flex-col items-center rounded-lg border border-border bg-card p-4 text-center transition-shadow hover:shadow-warm md:p-6",
      className,
    )}
  >
    {producer.image ? (
      <img
        src={producer.image}
        alt=""
        loading="lazy"
        className="mb-3 h-20 w-20 rounded-full border-2 border-primary/30 object-cover transition-transform group-hover:scale-105 md:h-24 md:w-24"
      />
    ) : (
      <div className="mb-3 flex h-20 w-20 items-center justify-center rounded-full bg-muted text-muted-foreground md:h-24 md:w-24">
        <Store className="h-8 w-8" />
      </div>
    )}
    <h3 className="line-clamp-2 font-artisan text-base font-bold leading-snug text-foreground md:text-xl">{producer.name}</h3>
    {producer.location && (
      <p className="mt-1 flex items-center gap-1 text-xs text-primary-text">
        <MapPin className="h-3 w-3 shrink-0" />
        <span className="truncate">{producer.location}</span>
      </p>
    )}
    {productCount !== undefined && (
      <p className="mt-1 text-xs text-muted-foreground">
        {productCount === 1 ? "1 produto" : `${productCount} produtos`}
      </p>
    )}
    <p className="mt-3 hidden text-sm text-muted-foreground md:line-clamp-3">{producer.bio || "Sem biografia cadastrada."}</p>
  </Link>
);

export default ProducerCard;
