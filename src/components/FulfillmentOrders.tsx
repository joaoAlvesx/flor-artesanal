import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, LoaderCircle, PackageCheck, Truck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";

type Shipment = Database["public"]["Functions"]["list_fulfillment_shipments"]["Returns"][number];
type Item = { name: string; quantity: number };

const date = (value: string | null) => (value ? new Date(value).toLocaleDateString("pt-BR") : "");

function statusLabel(shipment: Shipment) {
  if (shipment.status === "delivered") return { text: `Entregue em ${date(shipment.delivered_at)}`, variant: "default" as const };
  if (shipment.status === "shipped") return { text: `Enviado em ${date(shipment.shipped_at)}`, variant: "secondary" as const };
  if (shipment.status === "cancelled") return { text: "Cancelado", variant: "destructive" as const };
  return { text: "A enviar", variant: "outline" as const };
}

// userId na chave: ao trocar de conta na mesma aba, a lista de outra pessoa não aparece nem por um instante
export default function FulfillmentOrders({ userId, showProducer }: { userId: string; showProducer: boolean }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ["fulfillment-shipments", userId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("list_fulfillment_shipments");
      if (error) throw error;
      return data;
    },
  });

  async function mark(shipment: Shipment, next: "shipped" | "delivered") {
    setBusy(shipment.shipment_id);
    try {
      const { error } = await supabase.rpc("set_shipment_status", { target_shipment: shipment.shipment_id, next_status: next });
      if (error) throw error;
      toast({
        title: next === "delivered" ? "Pedido marcado como entregue" : "Pedido marcado como enviado",
        description: `Pedido #${shipment.order_number}${showProducer ? ` · ${shipment.producer_name}` : ""}${next === "delivered" ? ": o cliente já pode avaliar os produtos." : ""}`,
      });
    } catch {
      toast({ title: "Não foi possível atualizar o pedido", description: "Ele pode ter sido alterado por outra pessoa. A lista foi atualizada.", variant: "destructive" });
    } finally {
      await query.refetch();
      setBusy(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-artisan">Pedidos pagos</CardTitle>
        <CardDescription>Marque quando despachar e quando o cliente receber. Após a entrega, o cliente pode avaliar os produtos.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {query.isPending && <p role="status" className="text-sm text-muted-foreground">Carregando pedidos...</p>}
        {query.isError && (
          <div role="alert" className="space-y-2">
            <p>Não foi possível carregar os pedidos.</p>
            <Button variant="outline" className="min-h-11" onClick={() => query.refetch()}>Tentar novamente</Button>
          </div>
        )}
        {!query.isError && query.data?.length === 0 && <p className="text-sm text-muted-foreground">Nenhum pedido pago ainda.</p>}
        {!query.isError && query.data?.map((shipment) => {
          const status = statusLabel(shipment);
          const items = (Array.isArray(shipment.items) ? shipment.items : []) as Item[];
          const working = busy === shipment.shipment_id;
          const open = shipment.status !== "delivered" && shipment.status !== "cancelled";
          return (
            <article key={shipment.shipment_id} className="space-y-3 rounded-lg border border-border p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-semibold">Pedido #{shipment.order_number}</h3>
                  <p className="text-sm text-muted-foreground">
                    {shipment.paid_at ? `Pago em ${date(shipment.paid_at)}` : "Pago"}{showProducer ? ` · ${shipment.producer_name}` : ""}
                  </p>
                </div>
                <Badge variant={status.variant}>{status.text}</Badge>
              </div>
              <ul className="text-sm">
                {items.map((item, index) => <li key={index}>{item.quantity} × {item.name}</li>)}
              </ul>
              <p className="text-sm text-muted-foreground">Para: {shipment.recipient_name || "Cliente"} · {shipment.destination}</p>
              {open && (
                <div className="flex flex-wrap gap-2">
                  {shipment.status !== "shipped" && (
                    <Button variant="outline" className="min-h-11" disabled={busy !== null} onClick={() => mark(shipment, "shipped")}>
                      {working ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Truck className="h-4 w-4" />} Marcar como enviado
                    </Button>
                  )}
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button className="min-h-11" disabled={busy !== null}>
                        {working ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <PackageCheck className="h-4 w-4" />} Marcar como entregue
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>
                          Confirmar entrega do pedido #{shipment.order_number}{showProducer ? ` (${shipment.producer_name})` : ""}?
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                          Marque só depois que o cliente recebeu. Isso não pode ser desfeito pelo painel e libera a avaliação dos produtos.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel className="min-h-11">Cancelar</AlertDialogCancel>
                        <AlertDialogAction className={`${buttonVariants()} min-h-11`} onClick={() => mark(shipment, "delivered")}>
                          <CheckCircle2 className="h-4 w-4" /> Confirmar entrega
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              )}
            </article>
          );
        })}
      </CardContent>
    </Card>
  );
}
