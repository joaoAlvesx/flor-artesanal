import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reviewPhotoUrl } from "@/lib/reviews";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { StarDisplay } from "@/components/StarRating";

const pageSize = 20;

export default function ProductReviews({
  productId,
  moderate = false,
}: {
  productId?: string;
  moderate?: boolean;
}) {
  const [page, setPage] = useState(0);
  const [photo, setPhoto] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const query = useQuery({
    queryKey: ["reviews", moderate, productId, page],
    queryFn: async () => {
      const start = page * pageSize;
      if (moderate) {
        const { data, error } = await supabase
          .from("product_reviews")
          .select("id,display_name,rating,comment,photos,created_at,hidden,order_items(product_name)")
          .order("created_at", { ascending: false })
          .order("id")
          .range(start, start + pageSize);
        if (error) throw error;
        return data.map((r) => ({ ...r, product: r.order_items?.product_name }));
      }
      const { data, error } = await supabase
        .from("catalog_reviews")
        .select("*")
        .eq("product_id", productId!)
        .order("created_at", { ascending: false })
        .order("id")
        .range(start, start + pageSize);
      if (error) throw error;
      return data.map((r) => ({ ...r, hidden: false, product: "" }));
    },
  });

  async function changeVisibility(id: string, hide: boolean) {
    setBusy(true);
    try {
      const { error } = await supabase.rpc("set_review_hidden", { review_id: id, hide });
      if (error) throw error;
      await query.refetch();
      setMessage(hide ? "Avaliação ocultada." : "Avaliação visível na vitrine.");
    } catch {
      setMessage("Não foi possível alterar a visibilidade.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="my-8 space-y-4" aria-label="Avaliações de produtos">
      <h2 className="font-artisan text-2xl font-semibold">Avaliações</h2>
      {query.isPending && <p role="status">Carregando avaliações…</p>}
      {query.isError && (
        <p role="alert">
          Não foi possível carregar as avaliações.{" "}
          <Button variant="outline" className="min-h-11" onClick={() => query.refetch()}>
            Tentar novamente
          </Button>
        </p>
      )}
      {query.data?.length === 0 && (
        <p className="text-muted-foreground">
          {page > 0 ? "Nenhuma avaliação nesta página." : moderate ? "Nenhuma avaliação ainda." : "Este produto ainda não tem avaliações."}
        </p>
      )}
      {query.data?.slice(0, pageSize).map((r) => (
        <article key={r.id} className="space-y-2 rounded-lg border bg-card p-4">
          {moderate && (
            <h3 className="font-semibold">
              {r.product} · {r.hidden ? "Oculta" : "Visível"}
            </h3>
          )}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <StarDisplay rating={r.rating} />
            <strong>{r.display_name}</strong>
            <span className="text-sm text-muted-foreground">{new Date(r.created_at).toLocaleDateString("pt-BR")}</span>
          </div>
          {r.comment && <p className="whitespace-pre-line break-words">{r.comment}</p>}
          <div className="flex flex-wrap gap-2">
            {r.photos.map((path, index) => (
              <button type="button" key={path} onClick={() => setPhoto(path)}>
                <img
                  className="h-16 w-16 rounded object-cover"
                  loading="lazy"
                  src={reviewPhotoUrl(path)}
                  alt={`Ampliar foto ${index + 1} da avaliação de ${r.display_name}`}
                />
              </button>
            ))}
          </div>
          {moderate && (
            <Button
              variant="outline"
              className="min-h-11"
              disabled={busy}
              onClick={() => changeVisibility(r.id, !r.hidden)}
            >
              {r.hidden ? "Reexibir" : "Ocultar"}
            </Button>
          )}
        </article>
      ))}
      <p role="status">{message}</p>
      <div className="flex gap-2">
        {page > 0 && (
          <Button variant="outline" className="min-h-11" onClick={() => setPage(page - 1)}>
            Anterior
          </Button>
        )}
        {query.data?.length > pageSize && (
          <Button variant="outline" className="min-h-11" onClick={() => setPage(page + 1)}>
            Próxima
          </Button>
        )}
      </div>
      <Dialog
        open={Boolean(photo)}
        onOpenChange={(open) => {
          if (!open) setPhoto("");
        }}
      >
        <DialogContent
          aria-describedby={undefined}
          className="max-w-[94vw] sm:max-w-2xl [&>button]:h-11 [&>button]:w-11"
        >
          <DialogTitle>Foto da avaliação</DialogTitle>
          {photo && (
            <img
              className="mx-auto max-h-[75vh] object-contain"
              src={reviewPhotoUrl(photo)}
              alt="Foto ampliada da avaliação"
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
