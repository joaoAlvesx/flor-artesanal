import { useSearchParams } from "react-router-dom";

// Estado guardado na URL (?chave=valor): link compartilhável e "voltar" preservam busca e filtro
export function useUrlParam(key: string): [string, (value: string) => void] {
  const [params, setParams] = useSearchParams();
  const set = (value: string) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set(key, value);
      else next.delete(key);
      return next;
    }, { replace: true });
  return [params.get(key) ?? "", set];
}
