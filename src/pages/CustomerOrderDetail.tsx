import { useOrderReviews } from "@/hooks/useOrderReviews";
import OrderReview from "@/components/OrderReview";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, LoaderCircle, MapPin, PackageOpen, ReceiptText } from "lucide-react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import CustomerAccountNavigation from "@/components/CustomerAccountNavigation";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  deliverySummary,
  loadCustomerShipments,
  type CustomerShipment,
  formatCents,
  formatDateTime,
  jsonObject,
  loadCustomerOrder,
  ORDER_STATUS_LABELS,
  orderStatusVariant,
  type CustomerOrder,
  type CustomerOrderItem,
} from "@/lib/customer";
import type { Json } from "@/integrations/supabase/types";

function textValue(value: Json | undefined): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

function firstImage(value: Json | undefined): string | null {
  if (!Array.isArray(value)) return null;
  const image = value.find((entry) => typeof entry === "string");
  return typeof image === "string" ? image : null;
}

export default function CustomerOrderDetail() {
  const { id = "" } = useParams();
  const reviews = useOrderReviews(id);
  const [order, setOrder] = useState<CustomerOrder | null>(null);
  useDocumentTitle(order ? `Pedido #${order.order_number}` : "Pedido");
  const [items, setItems] = useState<CustomerOrderItem[]>([]);
  // Remessas ligadas ao pedido consultado: undefined = carregando (mostra "Pago"), null = falhou
  const [delivery, setDelivery] = useState<{ orderId: string; list: CustomerShipment[] | null } | null>(null);
  const shipments = delivery?.orderId === id ? delivery.list : undefined;
  const [shipmentsAttempt, setShipmentsAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMessage("");
    void loadCustomerOrder(id)
      .then((data) => {
        if (!active) return;
        setOrder(data.order);
        setItems(data.items);
      })
      // "Pedido não encontrado." só quando a consulta confirmou a ausência; erro do banco/rede é outra coisa
      .catch((error) => { if (active) setErrorMessage(error instanceof Error && error.message === "Pedido não encontrado." ? error.message : "Não foi possível carregar o pedido. Verifique sua conexão e tente novamente."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id]);

  // Andamento da entrega à parte: se só ele falhar, o pedido continua visível
  useEffect(() => {
    let active = true;
    void loadCustomerShipments(id)
      .then((list) => { if (active) setDelivery({ orderId: id, list }); })
      .catch(() => { if (active) setDelivery({ orderId: id, list: null }); });
    return () => { active = false; };
  }, [id, shipmentsAttempt]);

  const address = order ? jsonObject(order.shipping_address_snapshot) : {};

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto max-w-6xl px-4 py-6 md:py-10">
        <CustomerAccountNavigation active="orders" />
        <div className="max-w-4xl">
          <Button asChild variant="ghost" className="mb-4 -ml-4 min-h-11"><Link to="/minha-conta/pedidos"><ArrowLeft /> Voltar aos pedidos</Link></Button>
          {loading ? (
            <div role="status" className="flex justify-center py-24"><LoaderCircle aria-hidden className="h-8 w-8 animate-spin text-primary-text" /><span className="sr-only">Carregando pedido</span></div>
          ) : errorMessage || !order ? (
            <Alert variant="destructive"><PackageOpen className="h-4 w-4" /><AlertDescription>{errorMessage || "Pedido não encontrado."}</AlertDescription></Alert>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="font-artisan text-3xl font-semibold">Pedido #{order.order_number}</h2>
                  <p className="text-sm text-muted-foreground">Realizado em {formatDateTime(order.created_at)}</p>
                </div>
                <Badge variant={orderStatusVariant(order.status)} className="w-fit px-3 py-1">{order.status === "paid" && shipments ? deliverySummary(shipments) : ORDER_STATUS_LABELS[order.status]}</Badge>
              </div>

              {order.status === "paid" && shipments === null && (
                <Alert>
                  <AlertDescription className="flex flex-wrap items-center gap-2">
                    Não foi possível consultar o andamento da entrega.
                    <Button variant="outline" className="min-h-11" onClick={() => setShipmentsAttempt((n) => n + 1)}>Tentar novamente</Button>
                  </AlertDescription>
                </Alert>
              )}

              {order.status === "paid" && shipments && shipments.length > 0 && (
                <Card>
                  <CardHeader><CardTitle className="font-artisan">Entrega por produtor</CardTitle></CardHeader>
                  <CardContent>
                    <ul className="space-y-3">
                      {shipments.map((shipment, index) => (
                        <li key={index} className="break-words">
                          <h3 className="font-medium">{shipment.producer_name}</h3>
                          <p>{deliverySummary([shipment])}</p>
                          <p className="text-sm text-muted-foreground">{[shipment.carrier, shipment.service_name].filter(Boolean).join(" · ")}</p>
                          {shipment.tracking_code && <p className="break-all text-sm">Rastreio: {shipment.tracking_code}</p>}
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardHeader><CardTitle className="flex items-center gap-2 font-artisan"><ReceiptText className="text-primary-text" /> Produtos</CardTitle></CardHeader>
                <CardContent className="space-y-4">
                  {reviews.isError && <p role="alert">Não foi possível consultar as avaliações. <Button variant="outline" className="min-h-11" onClick={() => reviews.refetch()}>Tentar novamente</Button></p>}
                  <div className="space-y-4">{items.map((item) => {
                    const eligible = reviews.data?.find(r => r.item_id === item.id);
                    const snapshot = jsonObject(item.product_snapshot);
                    const image = firstImage(snapshot.image);
                    return (
                      <div key={item.id} className="flex items-center gap-4 border-b pb-4 last:border-0 last:pb-0">
                        {image ? <img src={image} alt="" className="h-16 w-16 rounded-md object-cover" /> : <div className="flex h-16 w-16 items-center justify-center rounded-md bg-muted"><PackageOpen className="text-muted-foreground" /></div>}
                        <div className="min-w-0 flex-1"><h3 className="font-medium leading-snug">{item.product_name}</h3><p className="text-sm text-muted-foreground">{item.quantity} × {formatCents(item.unit_price_cents)}</p>
                          {eligible && <OrderReview itemId={item.id} folder={eligible.folder} product={item.product_name} review={eligible.review} refresh={reviews.refetch} />}
                        </div>
                        <span className="font-medium">{formatCents(item.line_total_cents ?? item.unit_price_cents * item.quantity)}</span>
                      </div>
                    );
                  })}</div>
                  <div className="space-y-2 border-t pt-4 text-sm sm:ml-auto sm:max-w-sm">
                    <div className="flex justify-between gap-8"><span className="text-muted-foreground">Subtotal</span><span>{formatCents(order.subtotal_amount_cents)}</span></div>
                    <div className="flex justify-between gap-8"><span className="text-muted-foreground">Frete</span><span>{formatCents(order.shipping_amount_cents)}</span></div>
                    {order.discount_amount_cents > 0 && <div className="flex justify-between gap-8"><span className="text-muted-foreground">Desconto</span><span>− {formatCents(order.discount_amount_cents)}</span></div>}
                    <div className="flex justify-between gap-8 border-t pt-2 text-base font-semibold"><span>Total</span><span className="text-primary-text">{formatCents(order.total_amount_cents)}</span></div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle className="flex items-center gap-2 font-artisan"><MapPin className="text-primary-text" /> Endereço de entrega</CardTitle></CardHeader>
                <CardContent className="text-sm text-muted-foreground">
                  {address.street ? (
                    <>
                      <p className="font-medium text-foreground">{textValue(address.recipient_name)}</p>
                      <p>{textValue(address.street)}, {textValue(address.number)}{address.complement ? ` — ${textValue(address.complement)}` : ""}</p>
                      <p>{textValue(address.neighborhood)}, {textValue(address.city)}/{textValue(address.state)}</p>
                      <p>CEP {textValue(address.postal_code)}</p>
                    </>
                  ) : (
                    // Após o prazo de retenção (PC-14) o pedido guarda só cidade/UF.
                    <>
                      <p>{textValue(address.city)}/{textValue(address.state)}</p>
                      <p>Endereço completo removido após o prazo de retenção.</p>
                    </>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
