import { Star } from "lucide-react";
import type { CatalogProduct } from "@/lib/products";

export default function RatingSummary({ product }: { product: CatalogProduct }) {
  if (!product.reviewCount || product.averageRating == null) return null;
  return (
    <p className="flex items-center gap-1 text-sm">
      <Star aria-hidden className="h-4 w-4 fill-primary text-primary-text" />
      <span className="sr-only">Nota média </span>
      {product.averageRating.toLocaleString("pt-BR", { minimumFractionDigits: 1 })}/5
      <span>
        ({product.reviewCount} {product.reviewCount === 1 ? "avaliação" : "avaliações"})
      </span>
    </p>
  );
}
