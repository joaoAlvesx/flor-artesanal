import { useEffect } from "react";
import { LEGAL } from "@/lib/legal";

export function useDocumentTitle(page?: string) {
  useEffect(() => {
    const previous = document.title;
    document.title = page ? `${page} · ${LEGAL.marca}` : `${LEGAL.marca} · Comida Artesanal do Pantanal`;
    return () => { document.title = previous; };
  }, [page]);
}
