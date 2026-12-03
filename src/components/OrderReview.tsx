import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTrigger, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { removePhotos, reviewPhotoUrl, saveReview, type Review } from "@/lib/reviews";
import { validateImageFile } from "@/lib/storage";
import { StarInput } from "@/components/StarRating";

type Props = {
  itemId: string;
  folder: string;
  product: string;
  review: Review | null;
  refresh: () => Promise<unknown>;
};

export default function OrderReview(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="mt-1 min-h-11" variant="outline">
          {props.review ? "Editar avaliação" : "Avaliar"}
        </Button>
      </DialogTrigger>
      {open && <ReviewEditor {...props} close={() => setOpen(false)} />}
    </Dialog>
  );
}

function ReviewEditor({ itemId, folder, product, review, refresh, close }: Props & { close: () => void }) {
  // Conserva a versão que o cliente abriu, mesmo se a lista atualizar em segundo plano.
  const [original] = useState(review);
  const [rating, setRating] = useState(original?.rating ?? 0);
  const [comment, setComment] = useState(original?.comment ?? "");
  const [photos, setPhotos] = useState(original?.photos ?? []);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pendingCleanup, setPendingCleanup] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function finish(removed: string[]) {
    try {
      await removePhotos(folder, removed);
    } catch {
      setPendingCleanup(removed);
      throw new Error("A alteração foi salva, mas ainda há fotos para apagar do armazenamento.");
    }
    await refresh();
    close();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (pendingCleanup.length) {
        await finish(pendingCleanup);
      } else if (confirmDelete && original) {
        const result = await supabase
          .from("product_reviews")
          .delete()
          .eq("id", original.id)
          .eq("revision", original.revision)
          .select("id")
          .single();
        if (result.error)
          throw new Error("Não foi possível apagar. Reabra a avaliação para conferir a versão atual.");
        await finish(original.photos);
      } else {
        await saveReview(itemId, folder, original, rating, comment.trim(), photos, files);
        await finish(original?.photos.filter((p) => !photos.includes(p)) ?? []);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível concluir a operação.");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent
      closeButtonClassName={busy ? "hidden" : undefined}
      aria-describedby={undefined}
      className="max-h-[90dvh] w-[94vw] overflow-y-auto [&>button]:h-11 [&>button]:w-11"
      onEscapeKeyDown={(e) => {
        if (busy) e.preventDefault();
      }}
      onInteractOutside={(e) => {
        if (busy) e.preventDefault();
      }}
    >
      <DialogTitle className="pr-9">Avaliação de {product}</DialogTitle>
      <form onSubmit={submit}>
        {pendingCleanup.length > 0 && (
          <div className="space-y-3">
            <p role="alert">{error}</p>
            <Button type="submit" disabled={busy} className="min-h-11">
              Tentar apagar as fotos novamente
            </Button>
          </div>
        )}
        <fieldset
          hidden={pendingCleanup.length > 0}
          disabled={busy || pendingCleanup.length > 0}
          className="min-w-0 space-y-4"
        >
          <StarInput name={`rating-${itemId}`} value={rating} onChange={setRating} />
          <label className="block">
            Comentário (opcional)
            <textarea
              className="block w-full rounded-md border bg-background p-2"
              maxLength={1000}
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </label>
          {photos.map((path, i) => (
            <div key={path} className="flex items-center gap-2">
              <img src={reviewPhotoUrl(path)} className="h-12 w-12 object-cover" alt={`Foto ${i + 1}`} />
              <Button
                variant="outline"
                type="button"
                className="min-h-11"
                onClick={() => setPhotos(photos.filter((p) => p !== path))}
              >
                Remover foto {i + 1}
              </Button>
            </div>
          ))}
          <label className="block">
            Adicionar fotos (até 3 no total)
            <Input
              type="file"
              accept="image/*"
              multiple
              className="mt-1 min-h-11 cursor-pointer"
              onChange={(e) => {
                const chosen = Array.from(e.target.files ?? []);
                e.target.value = "";
                try {
                  if (chosen.length + photos.length + files.length > 3)
                    throw new Error("Escolha até três fotos no total.");
                  chosen.forEach(validateImageFile);
                  setFiles([...files, ...chosen]);
                  setError("");
                } catch (err) {
                  setError((err as Error).message);
                }
              }}
            />
          </label>
          {files.map((file, i) => (
            <Button
              key={i}
              type="button"
              variant="outline"
              className="min-h-11 max-w-full"
              onClick={() => setFiles(files.filter((_, j) => i !== j))}
            >
              <span className="truncate">Remover {file.name}</span>
            </Button>
          ))}
          <p className="text-sm text-muted-foreground">
            Sua nota, comentário e fotos aparecerão com seu primeiro nome e a inicial do sobrenome.
          </p>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          {confirmDelete && <p>Apagar a avaliação e suas fotos?</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="min-h-11">
              {busy ? "Aguarde…" : confirmDelete ? "Confirmar exclusão" : "Salvar avaliação"}
            </Button>
            {original && (
              <Button
                variant="outline"
                className="min-h-11"
                type="button"
                onClick={() => setConfirmDelete(!confirmDelete)}
              >
                {confirmDelete ? "Cancelar exclusão" : "Apagar avaliação"}
              </Button>
            )}
          </div>
        </fieldset>
      </form>
    </DialogContent>
  );
}
