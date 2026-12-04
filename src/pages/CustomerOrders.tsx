import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, ChevronRight, LoaderCircle, PackageOpen } from "lucide-react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import CustomerAccountNavigation from "@/components/CustomerAccountNavigation";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  deliverySummary,
  formatCents,
  formatDateTime,
  loadCustomerOrders,
  ORDER_STATUS_LABELS,
  orderStatusVariant,
  type OrderWithShipments,
} from "@/lib/customer";

export default function CustomerOrders() {
  useDocumentTitle("Meus pedidos");
  const [orders, setOrders] = useState<OrderWithShipments[]>([]);
  const [loading, setLoading] = useState(true);
  // Falha de rede não pode virar "você não possui pedidos": quem acabou de pagar acharia que a compra sumiu
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);
    void loadCustomerOrders()
      .then((data) => { if (active) setOrders(data); })
      .catch(() => { if (active) setFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt]);

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto max-w-6xl px-4 py-6 md:py-10">
        <CustomerAccountNavigation active="orders" />
        <div className="max-w-4xl">
          <div className="mb-6">
            <h2 className="font-artisan text-2xl font-semibold md:text-3xl">Meus pedidos</h2>
            <p className="text-muted-foreground">Acompanhe compras realizadas com esta conta.</p>
          </div>

          {loading ? (
            <div role="status" aria-label="Carregando pedidos" className="flex justify-center py-24"><LoaderCircle className="h-8 w-8 animate-spin text-primary-text" /></div>
          ) : failed ? (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Não foi possível carregar seus pedidos</AlertTitle>
              <AlertDescription className="space-y-3">
                <p>Não conseguimos consultar seus pedidos agora. Verifique sua conexão e tente de novo.</p>
                <Button variant="outline" onClick={() => setAttempt((n) => n + 1)}>Tentar novamente</Button>
              </AlertDescription>
            </Alert>
          ) : orders.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center px-6 py-16 text-center">
                <PackageOpen className="mb-4 h-12 w-12 text-muted-foreground" />
                <h3 className="text-lg font-medium">Você ainda não possui pedidos</h3>
                <p className="mt-1 max-w-md text-sm text-muted-foreground">Suas compras aparecerão aqui para você acompanhar o pagamento e o envio.</p>
                <Button asChild className="mt-6"><Link to="/produtos">Conhecer os produtos</Link></Button>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {orders.map((order) => (
                <Link key={order.id} to={`/minha-conta/pedidos/${order.id}`} className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <Card className="transition-organic hover:border-primary/40 hover:shadow-soft">
                    <CardContent className="flex items-center gap-3 p-4 sm:gap-4 sm:p-5">
                      <div className="min-w-0 flex-1">
                        <div className="mb-2 flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold">Pedido #{order.order_number}</h3>
                          <Badge variant={orderStatusVariant(order.status)}>{order.status === "paid" && order.shipments ? deliverySummary(order.shipments) : ORDER_STATUS_LABELS[order.status]}</Badge>
                        </div>
                        {order.status === "paid" && order.shipments?.length === 1 && order.shipments[0].tracking_code && (
                          <p className="break-all text-sm">Rastreio: {order.shipments[0].tracking_code}</p>
                        )}
                        <p className="text-sm text-muted-foreground">Realizado em {formatDateTime(order.created_at)}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2 sm:gap-4">
                        <span className="font-semibold text-primary-text">{formatCents(order.total_amount_cents)}</span>
                        <ChevronRight className="h-5 w-5 text-muted-foreground" />
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
